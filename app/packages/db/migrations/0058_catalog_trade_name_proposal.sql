-- module: catalog
-- US-VAR-01, FR-BES-21, FR-BES-12, DM-VAR-01 (issue 3440): a keeper proposes a trade name for an approved cultivar entry.
-- The proposal is a correction of the field `trade_name`: it is stored open, reviewed like the other corrections, and on
-- accept it becomes a trade name of the entry (species_name field 'trade') with no catalog version, no provenance and no
-- account column. Expand only (US-DEV-07): one new column the previous app version never sets, checks widened, one
-- partial index, owner policies on species_name, new functions and replaced functions with the same signatures. The
-- previous version keeps working: it inserts the three old fields and never reads the new column.
set lock_timeout = '5s';
set statement_timeout = '2min';

-- 1. The folded form of a trade-name proposal (the normal form of `core`, the one the seeds and the search use). Null for
--    the three old fields. The column is new: no row holds a value before this migration.
alter table public.catalog_correction add column norm text;

-- 2. The field list widened by `trade_name`; the three old values stay allowed. The check of 0001 is replaced in this
--    transaction, so no guarantee is lost.
-- squawk-ignore ban-drop-constraint
alter table public.catalog_correction drop constraint catalog_correction_field_check;
alter table public.catalog_correction add constraint catalog_correction_field_check
  check (field = any (array['family_latin'::text, 'german_name'::text, 'botanical_story'::text, 'trade_name'::text])) not valid;
-- No row has the new value before this migration, so the validation scan only confirms the old rows.
-- squawk-ignore constraint-missing-not-valid
alter table public.catalog_correction validate constraint catalog_correction_field_check;

-- 3. A trade-name proposal has a value of 1 to 160 characters (the limit of a trade name, FR-VAR-01) and its folded form;
--    the other fields have no folded form. Both hold for every existing row, as no row has field `trade_name` yet.
alter table public.catalog_correction add constraint catalog_correction_trade_name_check
  check (field <> 'trade_name' or (norm is not null and norm <> '' and proposed_value is not null
                                   and char_length(proposed_value) <= 160)) not valid;
alter table public.catalog_correction add constraint catalog_correction_norm_check
  check (field = 'trade_name' or norm is null) not valid;
-- squawk-ignore constraint-missing-not-valid
alter table public.catalog_correction validate constraint catalog_correction_trade_name_check;
-- squawk-ignore constraint-missing-not-valid
alter table public.catalog_correction validate constraint catalog_correction_norm_check;

-- 4. One open trade-name proposal per folded name and entry: a second keeper who proposes the same name, also spelled
--    differently, is pointed to the open one (`open_trade_correction_id`). No row of that field exists before this
--    migration, so the index is built over no matching row.
-- squawk-ignore require-concurrent-index-creation
create unique index catalog_correction_trade_open_unique on public.catalog_correction (species_id, norm)
  where status = 'open' and field = 'trade_name';

-- 5. The owner writes a trade name only while a reviewer accepts a trade-name proposal (the setting of the decision). The
--    application role gets no new right. The holder check reads the names through the existing `visible` policy (approved
--    entries) and `reviewer_reads` (pending entries, for reviewers), so no read policy is added.
create policy trade_accept on public.species_name for insert to current_user
  with check (public.is_reviewer() and field = 'trade' and current_setting('app.correction_decision', true) = 'on');

-- 6. The guard of the corrections: the body of 0048, with two changes. A trade-name proposal has no column of the entry to
--    read for its old value, so the insert skips the lookup. The folded form is part of the content that never changes.
create or replace function public.catalog_correction_guard() returns trigger
    language plpgsql
    as $_$
begin
  if tg_op = 'INSERT' then
    if new.field <> 'trade_name' then
      execute format('select %I from species where id = $1', new.field) into new.old_value using new.species_id;
    end if;
    new.status := 'open';
    new.created_at := now();
    new.decided_by := null;
    new.decided_at := null;
    new.decision_reason := null;
    return new;
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  if to_jsonb(new) = to_jsonb(old) then
    return new;
  end if;
  -- The erasure of the decider: the foreign key clears decided_by and nothing else. Only the owner's rights (the foreign
  -- key action, erase_account()) get here; a statement of pflanzendex_app does not run as the owner.
  if new.decided_by is null and to_jsonb(new) - 'decided_by' = to_jsonb(old) - 'decided_by' and current_user <> 'pflanzendex_app' then
    return new;
  end if;
  -- US-VAR-03: the correction of a merged entry moves to the remaining one, nothing else changes.
  if current_user <> 'pflanzendex_app' and public.is_reviewer()
     and old.species_id::text = current_setting('app.merge_from', true)
     and new.species_id::text = current_setting('app.merge_into', true)
     and to_jsonb(new) - 'species_id' = to_jsonb(old) - 'species_id' then
    return new;
  end if;
  if current_setting('app.correction_decision', true) is distinct from 'on' then
    raise exception 'A correction is decided by a reviewer only' using errcode = '42501';
  end if;
  if old.status <> 'open' then
    raise exception 'Correction is already decided' using errcode = '42501';
  end if;
  if (new.id, new.account_id, new.species_id, new.field, new.old_value, new.proposed_value, new.reason, new.source, new.created_at, new.norm)
     is distinct from (old.id, old.account_id, old.species_id, old.field, old.old_value, old.proposed_value, old.reason, old.source, old.created_at, old.norm) then
    raise exception 'Correction: the content is immutable' using errcode = '42501';
  end if;
  return new;
end
$_$;

-- 7. The accept of a trade name: the entry holds the name as a trade name, or the accept is refused with the reason. Nothing
--    of the entry's versioned fields changes. Called by `accept_catalog_correction` with the owner's rights only.
--    Outcomes: 'accepted', 'no_change' (the entry holds the name already), 'name_taken' (another entry holds it as a
--    name or a trade name; also when a concurrent accept took the trade name first, the unique index of 0015).
create function public.accept_trade_name(p_species uuid, p_norm text, p_display text) returns text
    language plpgsql
    set search_path to 'public', 'pg_temp'
    as $$
begin
  if exists (select from public.species_name sn where sn.species_id = p_species and sn.norm = p_norm) then
    return 'no_change';
  end if;
  if exists (select from public.species_name sn where sn.species_id <> p_species and sn.norm = p_norm) then
    return 'name_taken';
  end if;
  perform set_config('app.correction_decision', 'on', true);
  begin
    insert into public.species_name (species_id, field, display, norm) values (p_species, 'trade', p_display, p_norm);
  exception when unique_violation then
    perform set_config('app.correction_decision', 'off', true);
    return 'name_taken';
  end;
  perform set_config('app.correction_decision', 'off', true);
  return 'accepted';
end
$$;
revoke all on function public.accept_trade_name(uuid, text, text) from public;

-- 8. The accept of a correction (the body of 0001, with the trade-name branch). A trade name has no version and no
--    provenance; the three old fields work as before.
create or replace function public.accept_catalog_correction(p_id uuid) returns table(outcome text, version integer)
    language plpgsql security definer
    set search_path to 'public', 'pg_temp'
    as $_$
declare
  c catalog_correction%rowtype;
  v integer;
  result text;
begin
  if not is_reviewer() then
    raise exception 'Only operators or reviewers accept corrections' using errcode = '42501';
  end if;
  select * into c from catalog_correction where id = p_id for update;
  if not found then
    return query select 'not_found'::text, null::integer;
    return;
  end if;
  if c.status <> 'open' then
    return query select 'decided'::text, null::integer;
    return;
  end if;
  if c.proposed_value is null then
    return query select 'no_value'::text, null::integer;
    return;
  end if;
  if species_status(c.species_id) is distinct from 'curated' and species_status(c.species_id) is distinct from 'reviewed' then
    return query select 'not_found'::text, null::integer;
    return;
  end if;
  if c.field = 'trade_name' then
    result := public.accept_trade_name(c.species_id, c.norm, c.proposed_value);
    if result <> 'accepted' then
      return query select result, null::integer;
      return;
    end if;
    v := null;
  else
    execute format('update species set %I = $2, version = version + 1 where id = $1 returning version', c.field)
      into v using c.species_id, c.proposed_value;
    insert into catalog_field_provenance (species_id, field, version, value, origin, citation, set_by)
      values (c.species_id, c.field, v, c.proposed_value, 'community', coalesce(c.source, 'keeper correction: ' || c.reason), current_account());
  end if;
  perform set_config('app.correction_decision', 'on', true);
  update catalog_correction set status = 'accepted', decided_by = current_account(), decided_at = now() where id = p_id;
  perform set_config('app.correction_decision', 'off', true);
  return query select 'accepted'::text, v;
end
$_$;

-- 9. The id of the open trade-name proposal with this folded name on this entry (the answer of a duplicate), the same way
--    as `open_correction_id`: a keeper cannot read the others' rows, and the lookup names only this one.
create function public.open_trade_correction_id(p_species uuid, p_norm text) returns uuid
    language plpgsql security definer
    set search_path to 'public', 'pg_temp'
    as $$
declare
  found_id uuid;
begin
  if species_status(p_species) is distinct from 'curated' and species_status(p_species) is distinct from 'reviewed' then
    return null;
  end if;
  perform set_config('app.correction_lookup', 'on', true);
  select k.id into found_id from catalog_correction k
   where k.species_id = p_species and k.field = 'trade_name' and k.norm = p_norm and k.status = 'open';
  perform set_config('app.correction_lookup', 'off', true);
  return found_id;
end
$$;
revoke all on function public.open_trade_correction_id(uuid, text) from public;
grant all on function public.open_trade_correction_id(uuid, text) to pflanzendex_app;

-- 10. The review hint of a trade-name proposal: the other approved entries that hold the name as a name or a trade name.
--     Reviewers only; the rows are the ones a reviewer may read anyway (the review list of `open_catalog_corrections`).
create function public.open_trade_name_duplicates() returns table(correction_id uuid, species_id uuid, latin_name text)
    language plpgsql stable security definer
    set search_path to 'public', 'pg_temp'
    as $$
begin
  if not is_reviewer() then
    raise exception 'Only operators or reviewers read the open corrections' using errcode = '42501';
  end if;
  return query
    select distinct k.id, h.id, h.latin_name
      from catalog_correction k
      join species_name sn on sn.norm = k.norm and sn.species_id <> k.species_id
      join species h on h.id = sn.species_id
     where k.status = 'open' and k.field = 'trade_name' and species_status(h.id) in ('curated', 'reviewed')
     order by k.id, h.latin_name;
end
$$;
revoke all on function public.open_trade_name_duplicates() from public;
grant all on function public.open_trade_name_duplicates() to pflanzendex_app;

-- 11. The merge of two entries moves the open trade-name proposals of the merged one along. One that the remaining entry
--     already has open, or already holds as a name, is rejected with the merge's reason (the folded name decides, 0048
--     compares the value only). The body of 0048 otherwise.
create or replace function public.catalog_merge_corrections(p_from uuid, p_into uuid, p_duplicate_reason text) returns void
    language plpgsql
    set search_path to 'public', 'pg_temp'
    as $$
begin
  perform set_config('app.correction_decision', 'on', true);
  update public.catalog_correction c
     set status = 'rejected', decided_by = public.current_account(), decided_at = now(),
         decision_reason = p_duplicate_reason
   where c.species_id = p_from and c.status = 'open'
     and (exists (select from public.catalog_correction o
                   where o.species_id = p_into and o.status = 'open' and o.field = c.field
                     and o.proposed_value = c.proposed_value)
          or (c.field = 'trade_name' and exists (select from public.catalog_correction o
                   where o.species_id = p_into and o.status = 'open' and o.field = 'trade_name' and o.norm = c.norm))
          or (c.field = 'trade_name' and exists (select from public.species_name sn
                   where sn.species_id = p_into and sn.norm = c.norm)));
  perform set_config('app.correction_decision', '', true);
  update public.catalog_correction set species_id = p_into where species_id = p_from;
end
$$;
-- Only `catalog_merge_entries` calls it, with the owner's rights; the application role cannot.
revoke all on function public.catalog_merge_corrections(uuid, uuid, text) from public;
