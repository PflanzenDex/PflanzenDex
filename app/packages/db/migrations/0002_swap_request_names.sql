-- module: swap
-- US-SOZ-04, US-SOZ-09, owner decision d-200 (issue 2717): an offer or a counter-offer shows the OTHER keeper only the species
-- name. `request_swap()` copied two things into both rows of a swap that the other keeper must not read (P-05, FR-BES-11):
--   * the stored name of the counter specimen (`counter_name`: the species name and the marker, DM-BES-03), and
--   * the Latin and German name of the offered specimen's species (`species_latin`, `species_german`), also when the species
--     is a private proposal of the giver.
-- From now on the function copies the names of an approved species only (review status `curated` or `reviewed`, the same test as
-- `isApprovedSpecies` in core), and a counter-offer carries the display name of its approved species (German, else Latin, as
-- `speciesDisplayName` in core) or the fixed text of `unknown_species_name()`. Signature, result and rights of the function
-- stay as they were, so the previous app version keeps working (expand only; US-DEV-07).
--
-- The rows that exist are corrected (data step, below). The migrating owner is bound by forced row security and sees no
-- swap row unless the account of the transaction is set (PF-023), so the steps run once per account.
set lock_timeout = '5s';
set statement_timeout = '10min';

-- The one place of the fixed text that a species shows to a friend when it is not approved (core: UNKNOWN_SPECIES_NAME,
-- d-198). A test reads it through a swap and compares it with the core constant, so the two cannot drift apart.
create or replace function public.unknown_species_name() returns text
    language sql immutable parallel safe
    as $$ select 'unbekannte Art'::text $$;
revoke all on function public.unknown_species_name() from public;

-- The function is the baseline's, with three changes marked (a), (b) and (c).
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
  counter_species uuid;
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
      -- (a) The names of the offered species leave the giver's account only for an approved species (P-05). The status is
      -- read from the species row, so the answer is the same for an owner with or without row security: the check names
      -- the status and does not rely on the rule that hides a private species. A private species leaves both names null.
      select sp.latin_name, sp.german_name into latin, german from public.species sp
       where sp.id = (select e.species_id from public.specimen e where e.account_id = giver and e.id = o.specimen_id)
         and sp.review_status in ('curated', 'reviewed');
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
    -- (c) The counter-offer shows the display name of an approved species, else the fixed text (a private proposal, a
    -- rejected or merged one, a species that is gone). The marker never leaves the account.
    select coalesce(sp.german_name, sp.latin_name) into counter_label from public.species sp
     where sp.id = counter_species and sp.review_status in ('curated', 'reviewed');
    counter_label := coalesce(counter_label, public.unknown_species_name());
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
  values (me, new_id, 'recipient', giver, giver_name, o.id, latin, german, o.type, o.mode, p_counter_specimen,
          counter_label, p_counter_text);
  return query select 'requested'::text, new_id;
end
$$;
revoke all on function public.request_swap(p_offer_id uuid, p_counter_specimen uuid, p_counter_text text) from public;
grant all on function public.request_swap(p_offer_id uuid, p_counter_specimen uuid, p_counter_text text) to pflanzendex_app;

-- Data step: the swap rows that exist were written by the old function. Two facts per swap are corrected on both rows:
--
--   Species names (`species_latin`, `species_german`). Only the giver's row can prove an approval: its offer names the
--   specimen, the specimen names the species. A swap whose species is approved keeps its names on both rows. Every other
--   row loses them: a private proposal, a rejected or merged one, and a row whose offer, specimen or species is gone
--   (nothing proves an approval, so privacy first; the history then shows "unknown", P-08).
--
--   Counter-offer name (`counter_name`). The recipient's row names the counter specimen: its new value is the display name
--   of the specimen's approved species, else the fixed text; the same value goes to the giver's row of the same swap. A row
--   whose counter specimen is gone, a giver's row without a recipient's row and a giver's row whose recipient's row holds
--   no counter name get the fixed text, too. A counter name that is null stays null: the giver cleared it with a proposal.
--
-- Each pass takes the accounts one by one and sets the account of the transaction, the switch the row rule reads. The
-- first pass only reads and collects, the second one writes; the temporary tables go at the commit. Running it again
-- changes nothing. The switch is cleared at the end.
do $$
declare
  holder uuid;
  unknown_name constant text := public.unknown_species_name();
begin
  create temporary table swap_fix_approved (swap_id uuid primary key) on commit drop;
  create temporary table swap_fix_counter (swap_id uuid primary key, name text not null) on commit drop;

  for holder in select id from public.account loop
    perform set_config('app.account_id', holder::text, true);
    insert into swap_fix_approved (swap_id)
      select s.swap_id
        from public.swap s
        join public.offer o on o.id = s.offer_id and o.account_id = s.account_id
        join public.specimen e on e.id = o.specimen_id and e.account_id = s.account_id
        join public.species sp on sp.id = e.species_id
       where s.account_id = holder and s.role = 'giver' and sp.review_status in ('curated', 'reviewed')
      on conflict do nothing;
    insert into swap_fix_counter (swap_id, name)
      select s.swap_id,
             coalesce((select coalesce(sp.german_name, sp.latin_name)
                         from public.specimen e
                         join public.species sp on sp.id = e.species_id
                        where e.account_id = s.account_id and e.id = s.counter_specimen_id
                          and sp.review_status in ('curated', 'reviewed')), unknown_name)
        from public.swap s
       where s.account_id = holder and s.role = 'recipient' and s.counter_name is not null
      on conflict do nothing;
  end loop;

  for holder in select id from public.account loop
    perform set_config('app.account_id', holder::text, true);
    update public.swap s set species_latin = null, species_german = null
     where s.account_id = holder and (s.species_latin is not null or s.species_german is not null)
       and not exists (select from swap_fix_approved a where a.swap_id = s.swap_id);
    update public.swap s
       set counter_name = coalesce((select c.name from swap_fix_counter c where c.swap_id = s.swap_id), unknown_name)
     where s.account_id = holder and s.counter_name is not null;
  end loop;

  perform set_config('app.account_id', '', true);
end
$$;
