-- module: catalog
-- US-ACC-04 US-BES-16 (decided 2026-12-27, ADR 0027 and ADR 0030; issue 3332): the reason a keeper typed for an accepted
-- catalog correction must not outlive the account. Erasing the account keeps the accepted corrections with their values
-- and their sources, and the provenance rows that carry the reason get the neutral citation "keeper correction" (the copies
-- a revert made of them too). Open and rejected corrections and every vote go with the account, as before. A row that an
-- accepted correction of a living keeper still explains (same species, field, reason and value) keeps its reason.
-- Forward-only: the previous app version reads and writes the same columns; it only lacks the neutral citation.
set lock_timeout = '5s';
set statement_timeout = '2min';

-- Erasing keeps the accepted corrections' values and sources; the lock and the update below replace the reason.
create or replace function public.erase_catalog_contributions() returns integer
    language plpgsql security definer
    set search_path to 'public', 'pg_temp'
    as $$
#variable_conflict use_column
declare
  me uuid := current_account();
  mine uuid[];
  n integer;
begin
  if me is null then
    raise exception 'Erasing contributions needs an account' using errcode = '42501';
  end if;
  -- An accept that still runs for one of the caller's corrections finishes first (its row lock).
  perform 1 from public.catalog_correction where account_id = me for update;
  -- The provenance rows that carry a reason of the caller are locked: a revert of one of them waits for this transaction.
  perform 1 from public.catalog_field_provenance p
    join public.catalog_correction c on c.species_id = p.species_id and c.field = p.field
   where c.account_id = me and c.status = 'accepted'
     and p.citation = 'keeper correction: ' || c.reason and p.value = c.proposed_value
   for update of p;
  select coalesce(array_agg(object_id), '{}') into mine from public.review_case
   where account_id = me and object_kind = 'species' and status not in ('curated', 'reviewed');
  perform set_config('app.erasing', me::text, true);
  -- What of the caller still points at these species would block their removal (on delete restrict).
  delete from public.specimen where account_id = me and species_id = any(mine);
  delete from public.care_profile where account_id = me and species_id = any(mine);
  delete from public.species where id = any(mine);
  get diagnostics n = row_count;
  delete from public.review_case where account_id = me and object_kind = 'species' and object_id = any(mine);
  perform set_config('app.erasing', '', true);
  -- The reason goes; the value and the source stay. Runs after the lock, so the copies of a revert are seen too.
  update public.catalog_field_provenance p
     set citation = 'keeper correction'
    from public.catalog_correction c
   where c.account_id = me and c.status = 'accepted'
     and c.species_id = p.species_id and c.field = p.field
     and p.citation = 'keeper correction: ' || c.reason and p.value = c.proposed_value;
  return n;
end
$$;
REVOKE ALL ON FUNCTION public.erase_catalog_contributions() FROM PUBLIC;
GRANT ALL ON FUNCTION public.erase_catalog_contributions() TO pflanzendex_app;

-- A revert copies the value and the citation of the version it reverts to. The row lock (for share) makes it wait while
-- an erasure replaces the reason of that version, so a revert cannot copy the reason after the erasure has looked.
create or replace function public.revert_catalog_field(p_species uuid, p_field text, p_version integer) returns table(outcome text, version integer)
    language plpgsql security definer
    set search_path to 'public', 'pg_temp'
    as $_$
declare
  old catalog_field_provenance%rowtype;
  current_value text;
  v integer;
begin
  if not is_reviewer() then
    raise exception 'Only operators or reviewers revert catalog values' using errcode = '42501';
  end if;
  select * into old from catalog_field_provenance where species_id = p_species and field = p_field and catalog_field_provenance.version = p_version for share;
  if not found or species_status(p_species) is null then
    return query select 'not_found'::text, null::integer;
    return;
  end if;
  execute format('select %I from species where id = $1', p_field) into current_value using p_species;
  if current_value is not distinct from old.value then
    return query select 'unchanged'::text, null::integer;
    return;
  end if;
  execute format('update species set %I = $2, version = version + 1 where id = $1 returning version', p_field)
    into v using p_species, old.value;
  insert into catalog_field_provenance
    (species_id, field, version, value, origin, source, link, license, retrieved_on, disputed, citation, set_by)
    values (p_species, p_field, v, old.value, 'reviewer', old.source, old.link, old.license, old.retrieved_on, old.disputed,
            coalesce(old.citation, 'reverted to version ' || p_version), current_account());
  return query select 'reverted'::text, v;
end
$_$;

-- Rows written before this migration: an erased keeper's accepted correction left "keeper correction: <reason>" behind.
-- A row that an accepted correction of a living keeper still explains (same species, field, reason and value) keeps its
-- reason. The corrections are read as the owner: catalog_correction hides other keepers' rows unless the lookup switch is
-- on, and the switch is set for this transaction only.
select set_config('app.correction_lookup', 'on', true);
update public.catalog_field_provenance p
   set citation = 'keeper correction'
 where p.citation like 'keeper correction: %'
   and not exists (
     select 1 from public.catalog_correction c
      where c.species_id = p.species_id and c.field = p.field and c.status = 'accepted'
        and p.citation = 'keeper correction: ' || c.reason and p.value = c.proposed_value);
select set_config('app.correction_lookup', 'off', true);
