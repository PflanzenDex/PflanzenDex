-- module: swap
-- US-SOZ-10 (issue 3001): `answer_swap()` refuses an accept of a request the giver cannot see yet (`visible_from` after
-- the database clock) with `not_visible_yet`, and writes nothing. The 8 s undo window of US-TAU-02 (issue 2993) stays as
-- it is: the requester can still take the Yes back until then. Forward-only (US-DEV-07): the function is replaced as a
-- whole; its signature and grants are those of migration 0020, and only the one rule is new.
set lock_timeout = '5s';
set statement_timeout = '10min';

-- The answer of migration 0020 with one rule added (issue 3001): an accept of a request the giver cannot see yet is
-- refused, so the giver never accepts a Yes that was not shown to them (US-TAU-03). Nothing is written on that refusal.
create or replace function public.answer_swap(p_swap_id uuid, p_action text, p_reason text, p_proposal text) RETURNS TABLE(outcome text, status text)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
#variable_conflict use_column
declare
  me uuid := current_account();
  mine text := nullif(current_setting('app.account_id', true), '');
  s public.swap;
  target text;
  o record;
begin
  if me is null then
    raise exception 'Answering a swap needs an account' using errcode = '42501';
  end if;
  select * into s from public.swap where swap_id = p_swap_id and account_id = me;
  if not found then
    return query select 'not_found'::text, null::text;
    return;
  end if;
  if s.status in ('requested', 'accepted') and not public.friendship_holds(s.other_id) then
    perform public.set_swap_state(s.swap_id, s.other_id, 'canceled', null, 'friendship_ended', null);
    if s.status = 'accepted' then
      perform public.reopen_offer(case when s.role = 'giver' then me else s.other_id end, s.offer_id);
    end if;
    return query select 'friendship_ended'::text, 'canceled'::text;
    return;
  end if;
  if p_action in ('accept', 'decline', 'propose', 'cancel') and s.role <> 'giver'
     or p_action = 'withdraw' and s.role <> 'recipient'
     or p_action not in ('accept', 'decline', 'propose', 'cancel', 'withdraw') then
    return query select 'not_allowed'::text, null::text;
    return;
  end if;
  -- issue 3001: the giver accepts a request only after `visible_from`; before it the request is refused and nothing is written.
  if p_action = 'accept' and s.role = 'giver' and s.status = 'requested' and s.visible_from > clock_timestamp() then
    return query select 'not_visible_yet'::text, s.status;
    return;
  end if;
  -- m1: a withdraw of a request the giver cannot see yet leaves no trace on either side, as undo_swap_request() does.
  if p_action = 'withdraw' and s.status = 'requested' and s.visible_from > clock_timestamp() then
    perform set_config('app.account_id', s.other_id::text, true);
    delete from public.swap where swap_id = s.swap_id and account_id = s.other_id and role = 'giver';
    perform set_config('app.account_id', coalesce(mine, ''), true);
    delete from public.swap where swap_id = s.swap_id and account_id = me and role = 'recipient';
    return query select 'ok'::text, 'withdrawn'::text;
    return;
  end if;
  target := case p_action when 'accept' then 'accepted' when 'decline' then 'declined'
                          when 'cancel' then 'canceled' when 'withdraw' then 'withdrawn' else 'requested' end;
  if s.status = target and p_action <> 'propose' then
    return query select 'ok'::text, s.status;
    return;
  end if;
  if p_action in ('accept', 'decline', 'propose') and s.status <> 'requested'
     or p_action = 'cancel' and s.status <> 'accepted'
     or p_action = 'withdraw' and s.status not in ('requested', 'accepted') then
    return query select 'wrong_state'::text, s.status;
    return;
  end if;
  if p_action = 'accept' then
    update public.offer set status = 'reserved', updated_at = now() where id = s.offer_id and status = 'open';
    if not found then
      return query select 'offer_not_open'::text, s.status;
      return;
    end if;
    for o in select swap_id, other_id from public.swap
              where account_id = me and role = 'giver' and offer_id = s.offer_id and status = 'requested'
                and swap_id <> s.swap_id loop
      perform public.set_swap_state(o.swap_id, o.other_id, 'declined', null, 'already_given', null);
    end loop;
  end if;
  perform public.set_swap_state(s.swap_id, s.other_id, target, p_reason, null, case when p_action = 'propose' then p_proposal end);
  if p_action in ('cancel', 'withdraw') and s.status = 'accepted' then
    perform public.reopen_offer(case when s.role = 'giver' then me else s.other_id end, s.offer_id);
  end if;
  return query select 'ok'::text, target;
end
$$;
revoke all on function public.answer_swap(p_swap_id uuid, p_action text, p_reason text, p_proposal text) from public;
grant all on function public.answer_swap(p_swap_id uuid, p_action text, p_reason text, p_proposal text) to pflanzendex_app;
