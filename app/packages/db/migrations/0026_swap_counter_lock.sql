-- module: swap
-- US-SOZ-10 (issue 2999): the status of a request is checked under lock. Migration 0025 read the request without a lock:
-- an answer of the giver could commit between the status check and the two updates, and the counter-offer of an accepted
-- request was rewritten (review M1). This migration replaces `change_swap_counter()`; 0025 stays as it was (US-DEV-07).
-- The giver's row is locked first, then the caller's own row. An answer of the giver locks its own row first as well
-- (`set_swap_state()`), so the two wait for each other in the same order and the status read below is final for the
-- rest of the transaction. Both updates also require `status = 'requested'`. A request that is no longer requested is
-- refused with `counter_closed`, and nothing is written.
set lock_timeout = '5s';
set statement_timeout = '10min';

-- The requester's change of the counter-offer, as the caller's own request (`role = 'recipient'`). The rules of
-- `request_swap_visible()` (migration 0020) apply to the new counter-offer: a gift takes none, the specimen is the
-- requester's own and shared, and the giver's row shows the species name only when the species is approved (P-05, d-201).
-- A refusal writes nothing. A counter-offer that is stored already changes nothing and is reported as not changed.
create or replace function public.change_swap_counter(p_swap_id uuid, p_counter_specimen uuid, p_counter_text text)
    returns table(outcome text, changed boolean)
    language plpgsql security definer
    set search_path to 'public', 'pg_temp'
    as $$
#variable_conflict use_column
declare
  me uuid := current_account();
  mine text := nullif(current_setting('app.account_id', true), '');
  s public.swap;
  giver_id uuid;
  counter_species uuid;
  counter_approved boolean := false;
  counter_own text;
  counter_label text;
  stamp timestamptz;
begin
  if me is null then
    raise exception 'Changing a counter-offer needs an account' using errcode = '42501';
  end if;
  select * into s from public.swap where swap_id = p_swap_id and account_id = me;
  if not found then
    return query select 'not_found'::text, false;
    return;
  end if;
  -- Locks before the status is read (review M1): the giver's row first, then the caller's own row.
  giver_id := case when s.role = 'giver' then me else s.other_id end;
  perform set_config('app.account_id', giver_id::text, true);
  perform 1 from public.swap where swap_id = s.swap_id and account_id = giver_id and role = 'giver' for update;
  perform set_config('app.account_id', coalesce(mine, ''), true);
  select * into s from public.swap where swap_id = p_swap_id and account_id = me for update;
  if not found then
    return query select 'not_found'::text, false;
    return;
  end if;
  -- An ended friendship cancels the request first, as `answer_swap()` does (migration 0023).
  if s.status in ('requested', 'accepted') and not public.friendship_holds(s.other_id) then
    perform public.set_swap_state(s.swap_id, s.other_id, 'canceled', null, 'friendship_ended', null);
    if s.status = 'accepted' then
      perform public.reopen_offer(case when s.role = 'giver' then me else s.other_id end, s.offer_id);
    end if;
    return query select 'friendship_ended'::text, false;
    return;
  end if;
  if s.role <> 'recipient' then
    return query select 'not_allowed'::text, false;
    return;
  end if;
  if s.status <> 'requested' then
    return query select 'counter_closed'::text, false;
    return;
  end if;
  if (p_counter_specimen is not null or p_counter_text is not null) and s.mode <> 'swap' then
    return query select 'counter_not_allowed'::text, false;
    return;
  end if;
  if p_counter_specimen is not null then
    select e.species_id into counter_species from public.specimen e
     where e.account_id = me and e.id = p_counter_specimen and e.status <> 'archived';
    if not found then
      return query select 'counter_unknown'::text, false;
      return;
    end if;
    if not exists (select from public.sharing where account_id = me and specimen_id = p_counter_specimen) then
      return query select 'counter_not_shared'::text, false;
      return;
    end if;
    -- The counter-offer is the display name of the specimen's species, no marker (d-201, d-200).
    select coalesce(sp.german_name, sp.latin_name), coalesce(sp.review_status in ('curated', 'reviewed'), false)
      into counter_own, counter_approved
      from public.species sp where sp.id = counter_species;
    counter_own := coalesce(counter_own, public.unknown_species_name());
    counter_label := case when counter_approved then counter_own else public.unknown_species_name() end;
  end if;
  -- The stored counter-offer is kept: the same specimen and the same text, and no proposal of the giver to replace.
  if not s.proposal and s.counter_specimen_id is not distinct from p_counter_specimen
     and s.counter_text is not distinct from p_counter_text then
    return query select 'ok'::text, false;
    return;
  end if;
  -- A change the giver cannot see yet (`visible_from` after the database clock) is silent: no instant, no notice.
  stamp := case when s.visible_from <= clock_timestamp() then date_trunc('milliseconds', clock_timestamp()) end;
  update public.swap
     set counter_specimen_id = p_counter_specimen,
         counter_name = counter_own,
         counter_text = p_counter_text,
         proposal = false,
         counter_changed_at = coalesce(stamp, counter_changed_at)
   where swap_id = s.swap_id and account_id = me and role = 'recipient' and status = 'requested';
  -- The giver's side, written as the giver (migration 0019 writes it the same way).
  perform set_config('app.account_id', s.other_id::text, true);
  update public.swap
     set counter_name = counter_label,
         counter_text = p_counter_text,
         proposal = false,
         counter_changed_at = coalesce(stamp, counter_changed_at),
         counter_notice = case when stamp is not null then null else counter_notice end
   where swap_id = s.swap_id and account_id = s.other_id and role = 'giver' and status = 'requested';
  perform set_config('app.account_id', coalesce(mine, ''), true);
  return query select 'ok'::text, true;
end
$$;
revoke all on function public.change_swap_counter(p_swap_id uuid, p_counter_specimen uuid, p_counter_text text) from public;
grant all on function public.change_swap_counter(p_swap_id uuid, p_counter_specimen uuid, p_counter_text text) to pflanzendex_app;
