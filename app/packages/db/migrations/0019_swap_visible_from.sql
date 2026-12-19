-- module: swap
-- US-TAU-02, US-TAU-03, US-SOZ-12, FR-TAU-03 (issue 2768): a Yes on a match card is a request that the giver sees only from
-- `visible_from` on (8 s after the Yes), and the keeper can take it back until then.
--
-- Expand only (US-DEV-07): the column is added with a default, so an old app version that inserts rows without it keeps
-- working; its rows are visible at once. `request_swap()` keeps its signature and its result and calls the new
-- `request_swap_visible()` with the database clock, so the previous app version keeps working. The new app passes the
-- instant itself (core decides it, `swap.match_yes` and `swap.request`).
-- `undo_swap_request()` deletes the caller's own open request on both sides, only while the giver cannot see it yet.
set lock_timeout = '5s';
set statement_timeout = '10min';

alter table public.swap add column if not exists visible_from timestamptz not null default now();

-- The request of 0003 with the instant the giver sees it on both sides. Nothing else changes in its rules: the friend
-- check, the states, the counter-offer and its names are those of request_swap() in migration 0003.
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

-- The request of the previous app version: the same function with the database clock as the instant it is seen from.
create or replace function public.request_swap(p_offer_id uuid, p_counter_specimen uuid, p_counter_text text)
    returns table(outcome text, swap_id uuid)
    language plpgsql security definer
    set search_path to 'public', 'pg_temp'
    as $$
begin
  return query select r.outcome, r.swap_id from public.request_swap_visible(p_offer_id, p_counter_specimen, p_counter_text, null) r;
end
$$;
revoke all on function public.request_swap(p_offer_id uuid, p_counter_specimen uuid, p_counter_text text) from public;
grant all on function public.request_swap(p_offer_id uuid, p_counter_specimen uuid, p_counter_text text) to pflanzendex_app;

-- Takes back the caller's own open request (the recipient's row, status requested) on both sides, but only while the giver
-- cannot see it: `visible_from` after `p_now`. Returns `undone`, `window_closed` (nothing is deleted) or `not_found` (no open
-- request of the caller for this offer: a missing one, another keeper's, or one that is not requested any more). The
-- instant `p_now` comes from core, so the rule and the clock are the ones of the operation (NFR-08).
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
   where s.account_id = me and s.offer_id = p_offer_id and s.role = 'recipient' and s.status = 'requested';
  if not found then
    return 'not_found';
  end if;
  if r.visible_from <= p_now then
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
