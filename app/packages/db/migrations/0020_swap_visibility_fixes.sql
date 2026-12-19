-- module: swap
-- US-TAU-02, US-TAU-03, FR-TAU-03 (issue 2768): corrections of migration 0019 after review. Migration 0019 is already
-- pushed, and an applied file never changes (US-DEV-07), so the corrections are a forward migration.
-- 1. The rows that 0019 filled with its default (the migration time) get their request time back. The default was evaluated
--    once, at the instant of migration 0019; the runner records that instant in the same transaction (`applied_at`), so a
--    row whose `visible_from` is exactly that instant existed then, and the giver saw it from its `requested_at` (P-08).
-- 2. `request_swap_visible()` refuses an instant more than a minute ahead of the database clock (N3).
-- 3. `undo_swap_request()` locks the request and decides with the later of core's instant and the database clock; a NULL
--    instant counts as the database clock (m2, N2).
-- 4. `answer_swap()` takes back a withdraw of a request the giver cannot see yet, on both sides, as undo does (m1). Its other
--    rules are those of migration 0001.
set lock_timeout = '5s';
set statement_timeout = '10min';

-- The owner role sees no row of the table under forced row security unless the account is set (PF-023), so each account
-- is set in turn, as migrations 0002 and 0003 do; a statement without it would match nothing and succeed silently.
do $$
declare
  holder uuid;
begin
  for holder in select id from public.account loop
    perform set_config('app.account_id', holder::text, true);
    update public.swap s
       set visible_from = s.requested_at
     where s.account_id = holder
       and s.visible_from = (select m.applied_at from schema_migrations m where m.name = '0019_swap_visible_from.sql');
  end loop;
  perform set_config('app.account_id', '', true);
end
$$;

-- The request of 0019 with the refusal of an instant more than a minute ahead (N3). Nothing else changes.
create or replace function public.request_swap_visible(p_offer_id uuid, p_counter_specimen uuid, p_counter_text text, p_visible_from timestamptz)
    returns table(outcome text, swap_id uuid)
    language plpgsql security definer
    set search_path to 'public', 'pg_temp'
    as $$
#variable_conflict use_column
declare
  me uuid := current_account();
  mine text := nullif(current_setting('app.account_id', true), '');
  f record;
  o public.offer;
  giver uuid;
  giver_name text;
  my_name text;
  found_offer boolean := false;
  visible boolean := false;
  latin text;
  german text;
  offer_approved boolean;
  counter_species uuid;
  counter_approved boolean;
  counter_own text;
  counter_label text;
  shown_from timestamptz := coalesce(p_visible_from, now());
  new_id uuid := gen_random_uuid();
begin
  if me is null then
    raise exception 'Requesting an offer needs an account' using errcode = '42501';
  end if;
  -- N3: a request is held at most a minute ahead of the database clock; a later instant is a bug of the caller, refused.
  if p_visible_from > now() + interval '1 minute' then
    raise exception 'A request cannot be held more than a minute ahead' using errcode = '22023';
  end if;
  if exists (select from public.offer where id = p_offer_id and account_id = me) then
    return query select 'own_offer'::text, null::uuid;
    return;
  end if;
  -- Find the offer among the friends' offers, as each friend in turn.
  for f in select fr.other_id, fr.other_name from public.friendship fr
            where fr.account_id = me and fr.status = 'confirmed' order by fr.other_id loop
    perform set_config('app.account_id', f.other_id::text, true);
    select * into o from public.offer where id = p_offer_id and account_id = f.other_id;
    if found then
      found_offer := true;
      giver := f.other_id;
      giver_name := f.other_name;
      visible := exists (select from public.friendship where account_id = giver and other_id = me and status = 'confirmed')
        and not exists (select from public.account_data where account_id = giver and everything_private)
        and exists (select from public.sharing where account_id = giver and specimen_id = o.specimen_id);
      -- The giver's row keeps the real names of the offered species (d-201); the names leave the giver's account, into
      -- the recipient's row, only for an approved species (P-05). The status is read from the species row.
      select sp.latin_name, sp.german_name, coalesce(sp.review_status in ('curated', 'reviewed'), false)
        into latin, german, offer_approved
        from public.species sp
       where sp.id = (select e.species_id from public.specimen e where e.account_id = giver and e.id = o.specimen_id);
      select fr.other_name into my_name from public.friendship fr where fr.account_id = giver and fr.other_id = me;
      exit;
    end if;
  end loop;
  perform set_config('app.account_id', coalesce(mine, ''), true);
  if not found_offer or not visible then
    return query select 'offer_unknown'::text, null::uuid;
    return;
  end if;
  if o.status <> 'open' then
    return query select 'not_open'::text, null::uuid;
    return;
  end if;
  if exists (select from public.swap s where s.account_id = me and s.offer_id = o.id and s.role = 'recipient'
                and s.status in ('requested', 'accepted')) then
    return query select 'already_requested'::text, null::uuid;
    return;
  end if;
  if p_counter_specimen is not null then
    if o.mode <> 'swap' then
      return query select 'counter_not_allowed'::text, null::uuid;
      return;
    end if;
    -- Not the stored name of the specimen: it holds the marker and, for a private proposal, the proposal's name.
    select e.species_id into counter_species from public.specimen e
     where e.account_id = me and e.id = p_counter_specimen and e.status <> 'archived';
    if not found then
      return query select 'counter_unknown'::text, null::uuid;
      return;
    end if;
    if not exists (select from public.sharing where account_id = me and specimen_id = p_counter_specimen) then
      return query select 'counter_not_shared'::text, null::uuid;
      return;
    end if;
    -- The counter-offer is the display name of the specimen's species, no marker (d-201, d-200).
    select coalesce(sp.german_name, sp.latin_name), coalesce(sp.review_status in ('curated', 'reviewed'), false)
      into counter_own, counter_approved
      from public.species sp where sp.id = counter_species;
    counter_own := coalesce(counter_own, public.unknown_species_name());
    counter_label := case when counter_approved then counter_own else public.unknown_species_name() end;
  elsif p_counter_text is not null and o.mode <> 'swap' then
    return query select 'counter_not_allowed'::text, null::uuid;
    return;
  end if;
  -- The giver's side, written as the giver.
  perform set_config('app.account_id', giver::text, true);
  insert into public.swap (account_id, swap_id, role, other_id, other_name, offer_id, species_latin, species_german,
                           type, mode, counter_name, counter_text, visible_from)
  values (giver, new_id, 'giver', me, my_name, o.id, latin, german, o.type, o.mode, counter_label, p_counter_text, shown_from);
  perform set_config('app.account_id', coalesce(mine, ''), true);
  -- The requester's side.
  insert into public.swap (account_id, swap_id, role, other_id, other_name, offer_id, species_latin, species_german,
                           type, mode, counter_specimen_id, counter_name, counter_text, visible_from)
  values (me, new_id, 'recipient', giver, giver_name, o.id, case when offer_approved then latin end,
          case when offer_approved then german end, o.type, o.mode, p_counter_specimen, counter_own, p_counter_text, shown_from);
  return query select 'requested'::text, new_id;
end
$$;
revoke all on function public.request_swap_visible(p_offer_id uuid, p_counter_specimen uuid, p_counter_text text, p_visible_from timestamptz) from public;
grant all on function public.request_swap_visible(p_offer_id uuid, p_counter_specimen uuid, p_counter_text text, p_visible_from timestamptz) to pflanzendex_app;

-- Takes back the caller's own open request (the recipient's row, status requested) on both sides, but only while the giver
-- cannot see it. The row is locked; the later of core's instant `p_now` and the database clock decides, and a NULL instant
-- counts as the database clock (m2, N2). Returns `undone`, `window_closed` (nothing is deleted) or `not_found`.
create or replace function public.undo_swap_request(p_offer_id uuid, p_now timestamptz)
    returns text
    language plpgsql security definer
    set search_path to 'public', 'pg_temp'
    as $$
declare
  me uuid := current_account();
  mine text := nullif(current_setting('app.account_id', true), '');
  r public.swap;
begin
  if me is null then
    raise exception 'Undoing a request needs an account' using errcode = '42501';
  end if;
  select * into r from public.swap s
   where s.account_id = me and s.offer_id = p_offer_id and s.role = 'recipient' and s.status = 'requested'
   for update;
  if not found then
    return 'not_found';
  end if;
  if r.visible_from <= greatest(coalesce(p_now, clock_timestamp()), clock_timestamp()) then
    return 'window_closed';
  end if;
  -- The giver's side, written as the giver; the same request on both sides goes in one transaction.
  perform set_config('app.account_id', r.other_id::text, true);
  delete from public.swap where swap_id = r.swap_id and account_id = r.other_id and role = 'giver';
  perform set_config('app.account_id', coalesce(mine, ''), true);
  delete from public.swap where swap_id = r.swap_id and account_id = me and role = 'recipient';
  return 'undone';
end
$$;
revoke all on function public.undo_swap_request(p_offer_id uuid, p_now timestamptz) from public;
grant all on function public.undo_swap_request(p_offer_id uuid, p_now timestamptz) to pflanzendex_app;

-- The answer of migration 0001 with one rule added (m1): a withdraw of a request the giver cannot see yet is taken back on
-- both sides, as `undo_swap_request()` does, so the giver's list shows nothing. A withdraw after `visible_from` is the
-- ordinary one and keeps its row.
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
