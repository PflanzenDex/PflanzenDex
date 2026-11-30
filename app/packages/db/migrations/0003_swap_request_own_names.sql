-- module: swap
-- US-SOZ-04, US-SOZ-09, owner decisions d-200 and d-201 (issue 2717): a keeper's own row keeps the keeper's own species.
-- Migration 0002 made `request_swap()` share only the species name with the other keeper, and it took the names from both
-- rows of a swap whose species is not approved. The owner then decided (d-201) that what a keeper brought into the swap stays
-- visible to that keeper: the giver's own row keeps the real names of the offered species, and the requester's own row names
-- the species of its own counter-offer, approved or not. This migration changes the function and gives the keepers' own rows
-- back what 0002 took from them. Migration 0002 stays as it is (applied migrations are immutable, US-DEV-07).
--
-- A row carries what the other keeper's account gave it as follows (d-200, unchanged):
--   * the recipient's row holds the names of the giver's species for an approved species only (review status `curated` or
--     `reviewed`, the test of `isApprovedSpecies` in core) and null for every other species;
--   * the giver's row holds the counter-offer as the display name of an approved species (German, else Latin, as
--     `speciesDisplayName` in core) or the fixed text of `unknown_species_name()`.
-- What a keeper brought into the swap stays visible to that keeper (d-201):
--   * the giver's row keeps the real names of the offered species, approved or not;
--   * the recipient's row keeps the display name of its own counter specimen's species, approved or not.
-- No row stores a marker or a stored specimen name. Signature, result and rights of the function stay as they were, so the
-- previous app version keeps working (expand only; US-DEV-07).
set lock_timeout = '5s';
set statement_timeout = '10min';

-- The function is the one of 0002 with two changes marked (a) and (c): the giver's row gets the real names, and the
-- requester's own row gets the display name of its own counter species. The text of (b) is the one of 0002.
create or replace function public.request_swap(p_offer_id uuid, p_counter_specimen uuid, p_counter_text text)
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
      -- (a) The giver's row keeps the real names of the offered species (d-201); the names leave the giver's account, into
      -- the recipient's row, only for an approved species (P-05). The status is read from the species row, so the answer is
      -- the same for an owner with or without row security: the check names the status and does not rely on the rule that
      -- hides a private species.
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
    -- (b) Not the stored name of the specimen: it holds the marker and, for a private proposal, the proposal's name.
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
    -- (c) The counter-offer is the display name of the specimen's species, no marker. The requester's own row keeps it for
    -- every species (d-201); the giver's row gets it for an approved species and the fixed text for any other (a private
    -- proposal, a rejected or merged one, a species that is gone).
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
                           type, mode, counter_name, counter_text)
  values (giver, new_id, 'giver', me, my_name, o.id, latin, german, o.type, o.mode, counter_label, p_counter_text);
  perform set_config('app.account_id', coalesce(mine, ''), true);
  -- The requester's side.
  insert into public.swap (account_id, swap_id, role, other_id, other_name, offer_id, species_latin, species_german,
                           type, mode, counter_specimen_id, counter_name, counter_text)
  values (me, new_id, 'recipient', giver, giver_name, o.id, case when offer_approved then latin end,
          case when offer_approved then german end, o.type, o.mode, p_counter_specimen, counter_own, p_counter_text);
  return query select 'requested'::text, new_id;
end
$$;
revoke all on function public.request_swap(p_offer_id uuid, p_counter_specimen uuid, p_counter_text text) from public;
grant all on function public.request_swap(p_offer_id uuid, p_counter_specimen uuid, p_counter_text text) to pflanzendex_app;

-- Data step: give the keepers' own rows back what 0002 took from them. Two facts, each only on the row of the keeper who
-- brought it into the swap:
--
--   The giver's row gets `species_latin` and `species_german` of the offered species back, read through its own offer,
--   specimen and species (the giver sees its own private species). A row whose names are set stays as it is. A row whose offer,
--   specimen or species is gone cannot be restored and stays empty (0002 removed those names, nothing can bring them back).
--
--   The recipient's row names its own counter specimen after the display name of the specimen's species (German, else Latin),
--   approved or not, as `request_swap()` does now; 0002 had shortened it to the approved name or the fixed text. The fixed
--   text stays where the specimen or its species is gone. A counter name that is null stays null (the giver cleared it with a
--   proposal). Giver rows keep their counter name, and the recipient's row keeps no marker or stored specimen name.
--
-- The migrating owner is bound by forced row security and sees no swap row unless the account of the transaction is set
-- (PF-023), so the step takes the accounts one by one and clears the switch at the end. Running it again changes nothing.
do $$
declare
  holder uuid;
  unknown_name constant text := public.unknown_species_name();
begin
  for holder in select id from public.account loop
    perform set_config('app.account_id', holder::text, true);
    update public.swap s set species_latin = sp.latin_name, species_german = sp.german_name
      from public.offer o
      join public.specimen e on e.id = o.specimen_id and e.account_id = o.account_id
      join public.species sp on sp.id = e.species_id
     where s.account_id = holder and s.role = 'giver' and s.species_latin is null and s.species_german is null
       and o.id = s.offer_id and o.account_id = s.account_id;
    update public.swap s set counter_name = c.own_name
      from (select r.id,
                   coalesce((select coalesce(sp.german_name, sp.latin_name)
                               from public.specimen e
                               join public.species sp on sp.id = e.species_id
                              where e.account_id = r.account_id and e.id = r.counter_specimen_id), unknown_name) as own_name
              from public.swap r
             where r.account_id = holder and r.role = 'recipient' and r.counter_name is not null) c
     where s.id = c.id and s.counter_name is distinct from c.own_name;
  end loop;
  perform set_config('app.account_id', '', true);
end
$$;
