-- module: catalog
-- US-VAR-03, FR-VAR-01, DM-VAR-01 (issue 1344, owner decisions 2026-12-31): a reviewer merges two approved cultivar
-- entries of one line. The merged entry leaves the catalog; the remaining one takes its names, trade names with their
-- sources and corrections, and the modules that own keeper data move theirs (0049 to 0051). The merge is final: no
-- undo. Expand only (US-DEV-07): one new table, new owner policies, one new function and replaced functions.
-- `take_back_approval` gains a column that the previous app version does not read; it keeps working.
set lock_timeout = '5s';
set statement_timeout = '2min';

-- 1. The record of a merge, readable by everybody: the line "Früher als <name> geführt" and the page of a merged entry
--    need it, and `review_case.merged_into` (Merged_Into) is visible to reviewers and the creator only. No account column.
create table public.catalog_merge (
  from_species_id uuid primary key references public.species (id) on delete cascade,
  into_species_id uuid not null references public.species (id) on delete cascade,
  former_name text not null check (char_length(former_name) between 1 and 160),
  former_german_name text check (char_length(former_german_name) between 1 and 120),
  merged_at timestamptz not null default now(),
  check (from_species_id <> into_species_id)
);
-- The table is created empty in this transaction, so the index is built over no row.
-- squawk-ignore require-concurrent-index-creation
create index catalog_merge_into on public.catalog_merge (into_species_id);
alter table public.catalog_merge enable row level security;
alter table public.catalog_merge force row level security;
create policy visible on public.catalog_merge for select using (true);
create policy merge_record on public.catalog_merge for insert to current_user with check (public.is_reviewer());
create policy merge_retarget on public.catalog_merge for update to current_user
  using (public.is_reviewer()) with check (public.is_reviewer());
grant select on public.catalog_merge to pflanzendex_app;

-- 2. The owner reads and writes the names of the two entries of a running merge only.
create policy merge_names on public.species_name for all to current_user
  using (public.is_reviewer() and species_id in (nullif(current_setting('app.merge_from', true), '')::uuid,
                                                 nullif(current_setting('app.merge_into', true), '')::uuid))
  with check (public.is_reviewer() and species_id in (nullif(current_setting('app.merge_from', true), '')::uuid,
                                                      nullif(current_setting('app.merge_into', true), '')::uuid));

-- 3. The guard of the review cases: two more ways, both only for the owner during a running merge (the settings name
--    the pair). An approved cultivar case becomes `merged`, and an earlier merge into the merged entry moves on to the
--    remaining one, so a chain of merges always points at the entry that stands. The rest is the body of 0040.
create or replace function public.review_case_guard() returns trigger
    language plpgsql
    as $$
declare
  merging_from text := nullif(current_setting('app.merge_from', true), '');
  merging_into text := nullif(current_setting('app.merge_into', true), '');
begin
  new.reviewed_by := null;
  if tg_op = 'INSERT' then
    if new.status not in ('proposal', 'ai_unreviewed') and not (new.status = 'curated' and is_reviewer()) then
      raise exception 'Review status % may only be created by a reviewer', new.status using errcode = '42501';
    end if;
    new.reason := null;
    new.merged_into := null;
    new.latin_name := null;
    new.merged_into_latin_name := null;
    new.reviewer_id := case when new.status = 'curated' then current_account() end;
    new.reviewed_at := case when new.status = 'curated' then now() end;
    return new;
  end if;
  if to_jsonb(new) = to_jsonb(old) then
    return new;
  end if;
  if to_jsonb(new) - 'account_id' - 'reviewed_by' - 'reviewer_id'
       = to_jsonb(old) - 'account_id' - 'reviewed_by' - 'reviewer_id'
     and (new.account_id is null or new.account_id = old.account_id)
     and (new.reviewer_id is null or new.reviewer_id = old.reviewer_id) then
    return new;
  end if;
  -- The foreign key of `merged_into` clears the target when the target species is erased (ON DELETE SET NULL, 0040).
  -- Only that change passes, and only when the foreign key action makes it; the merged case stays merged.
  if old.status = 'merged' and new.status = 'merged' and old.merged_into is not null and new.merged_into is null
     and current_user <> 'pflanzendex_app'
     and to_jsonb(new) - 'merged_into' = to_jsonb(old) - 'merged_into' then
    return new;
  end if;
  if (new.id, new.account_id, new.object_kind, new.object_id, new.created_at)
     is distinct from (old.id, old.account_id, old.object_kind, old.object_id, old.created_at) then
    raise exception 'Review case: the assignment is immutable' using errcode = '42501';
  end if;
  -- An earlier merge into the entry that is merged now moves on to the remaining one (US-VAR-03).
  if old.status = 'merged' and new.status = 'merged' and current_user <> 'pflanzendex_app' and is_reviewer()
     and old.merged_into::text = merging_from and new.merged_into::text = merging_into
     and to_jsonb(new) - 'merged_into' - 'merged_into_latin_name' = to_jsonb(old) - 'merged_into' - 'merged_into_latin_name' then
    new.merged_into_latin_name := (select t.latin_name from public.species t where t.id = new.merged_into);
    return new;
  end if;
  -- A rejected proposal goes back to the queue only through `catalog_repropose` (see 0013); the rejection and its decider
  -- are cleared, the decision log keeps them.
  if old.status = 'rejected' and new.status = 'proposal' and current_user <> 'pflanzendex_app'
     and current_setting('app.repropose', true) = new.object_id::text and old.account_id = current_account() then
    new.reason := null;
    new.reviewer_id := null;
    new.reviewed_at := null;
    new.latin_name := null;
    new.merged_into := null;
    new.merged_into_latin_name := null;
    return new;
  end if;
  if not is_reviewer() then
    raise exception 'Only operators or reviewers change the review status' using errcode = '42501';
  end if;
  -- An approval goes back to a proposal only by the operator (US-BES-10, Q-165); the reason is set by the function.
  if new.status = 'proposal' and old.status in ('curated', 'reviewed') then
    if not is_operator() then
      raise exception 'Only the operator takes an approval back' using errcode = '42501';
    end if;
    new.reviewer_id := current_account();
    new.reviewed_at := now();
    return new;
  end if;
  if new.status in ('proposal', 'ai_unreviewed', 'curated') then
    raise exception 'Review status % cannot be set afterwards', new.status using errcode = '42501';
  end if;
  -- Only an open proposal can be decided; a decided case is final (P-10: nothing is decided twice). The one exception is
  -- the merge of two approved entries, which the owner makes through `catalog_merge_entries` (US-VAR-03).
  -- `is not distinct from`: an unset setting must be false here, not null, or `not null` would let the change pass.
  if old.status not in ('proposal', 'ai_unreviewed')
     and not (new.status = 'merged' and old.status in ('curated', 'reviewed') and current_user <> 'pflanzendex_app'
              and new.object_id::text is not distinct from merging_from
              and new.merged_into::text is not distinct from merging_into) then
    raise exception 'Review case is already decided' using errcode = '42501';
  end if;
  if new.status = 'merged' and not exists (
       select from review_case t
        where t.object_kind = 'species' and t.object_id = new.merged_into and t.status in ('curated', 'reviewed')) then
    raise exception 'Merge target is not an approved species' using errcode = '42501';
  end if;
  new.reviewer_id := current_account();
  new.reviewed_at := now();
  if new.object_kind = 'species' and new.status in ('rejected', 'merged') then
    new.latin_name := (select s.latin_name from public.species s where s.id = new.object_id);
  end if;
  if new.status = 'merged' then
    new.merged_into_latin_name := (select t.latin_name from public.species t where t.id = new.merged_into);
  end if;
  return new;
end
$$;

-- 4. The guard of the corrections: the body of 0038 plus one way, the move of a correction from the merged entry to the
--    remaining one, by the owner during that merge.
create or replace function public.catalog_correction_guard() returns trigger
    language plpgsql
    as $_$
begin
  if tg_op = 'INSERT' then
    execute format('select %I from species where id = $1', new.field) into new.old_value using new.species_id;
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
  if (new.id, new.account_id, new.species_id, new.field, new.old_value, new.proposed_value, new.reason, new.source, new.created_at)
     is distinct from (old.id, old.account_id, old.species_id, old.field, old.old_value, old.proposed_value, old.reason, old.source, old.created_at) then
    raise exception 'Correction: the content is immutable' using errcode = '42501';
  end if;
  return new;
end
$_$;

-- 5. The corrections of the merged entry. An open one that the remaining entry already has open (same field and value)
--    is rejected with the given reason; then all of them move along, so none disappears from its keeper's list (P-10).
create function public.catalog_merge_corrections(p_from uuid, p_into uuid, p_duplicate_reason text) returns void
    language plpgsql
    set search_path to 'public', 'pg_temp'
    as $$
begin
  perform set_config('app.correction_decision', 'on', true);
  update public.catalog_correction c
     set status = 'rejected', decided_by = public.current_account(), decided_at = now(),
         decision_reason = p_duplicate_reason
   where c.species_id = p_from and c.status = 'open'
     and exists (select from public.catalog_correction o
                  where o.species_id = p_into and o.status = 'open' and o.field = c.field
                    and o.proposed_value = c.proposed_value);
  perform set_config('app.correction_decision', '', true);
  update public.catalog_correction set species_id = p_into where species_id = p_from;
end
$$;
-- Only `catalog_merge_entries` calls it, with the owner's rights; the application role cannot.
revoke all on function public.catalog_merge_corrections(uuid, uuid, text) from public;

-- The German name of an entry that no other entry is known by: only then it names a wish of this entry. Used by the merge
-- and by the count of the wishes (0050), with the owner's rights.
create function public.catalog_former_german(p_entry uuid) returns text
    language sql stable
    set search_path to 'public', 'pg_temp'
    as $$
  select s.german_name from public.species s
   where s.id = p_entry and s.german_name is not null and not exists (
     select from public.species_name mine
       join public.species_name other on other.norm = mine.norm and other.species_id <> p_entry
      where mine.species_id = p_entry and mine.field = 'german')
$$;
revoke all on function public.catalog_former_german(uuid) from public;

-- 6. The merge itself (catalog side).`refused` when the pair breaks a rule: then nothing is written. The merged entry
--    must be an approved cultivar entry, the remaining one too; a species of the merged one must be the species of the
--    remaining one (owner decision 2026-12-31). Every keeper row of the modules moves in the same transaction.
create function public.catalog_merge_entries(p_from uuid, p_into uuid, p_duplicate_reason text) returns text
    language plpgsql security definer
    set search_path to 'public', 'pg_temp'
    as $$
declare
  f public.species;
  i public.species;
  german text;
begin
  if not public.is_reviewer() then
    raise exception 'Only operators or reviewers merge entries' using errcode = '42501';
  end if;
  if p_from = p_into then
    return 'refused';
  end if;
  -- The cases, then the entries, each in id order (the order of `take_back_approval`), so merges cannot deadlock.
  perform 1 from public.review_case where object_kind = 'species' and object_id in (p_from, p_into)
    order by object_id for update;
  perform 1 from public.species where id in (p_from, p_into) order by id for update;
  select * into f from public.species where id = p_from;
  select * into i from public.species where id = p_into;
  if f.id is null or i.id is null or f.cultivar is null or i.cultivar is null
     or f.review_status is null or f.review_status not in ('curated', 'reviewed')
     or i.review_status is null or i.review_status not in ('curated', 'reviewed')
     or (f.parent_species_id is not null and f.parent_species_id is distinct from i.parent_species_id) then
    return 'refused';
  end if;
  perform set_config('app.merge_from', p_from::text, true);
  perform set_config('app.merge_into', p_into::text, true);
  begin
    -- Read before the names move: the remaining entry gets them as aliases.
    german := public.catalog_former_german(p_from);
    -- The names of the merged entry become aliases of the remaining one; a name it already has is not added twice.
    insert into public.species_name (species_id, field, display, norm)
      select p_into, 'synonym', n.display, n.norm from public.species_name n
       where n.species_id = p_from and n.field in ('latin', 'german', 'english', 'synonym')
         and not exists (select from public.species_name x where x.species_id = p_into and x.norm = n.norm)
      on conflict (species_id, field, norm) do nothing;
    -- A trade name belongs to one entry (unique over the catalog), so it moves, with the source that states it.
    update public.species_name set species_id = p_into where species_id = p_from and field = 'trade';
    perform public.catalog_merge_corrections(p_from, p_into, p_duplicate_reason);
    update public.review_case set merged_into = p_into
     where object_kind = 'species' and status = 'merged' and merged_into = p_from;
    update public.catalog_merge set into_species_id = p_into where into_species_id = p_from;
    insert into public.catalog_merge (from_species_id, into_species_id, former_name, former_german_name)
      values (p_from, p_into, f.latin_name, german);
    update public.review_case set status = 'merged', merged_into = p_into
     where object_kind = 'species' and object_id = p_from;
  exception when others then
    perform set_config('app.merge_from', '', true);
    perform set_config('app.merge_into', '', true);
    perform set_config('app.correction_decision', '', true);
    raise;
  end;
  perform set_config('app.merge_from', '', true);
  perform set_config('app.merge_into', '', true);
  return 'merged';
end
$$;
revoke all on function public.catalog_merge_entries(uuid, uuid, text) from public;
grant execute on function public.catalog_merge_entries(uuid, uuid, text) to pflanzendex_app;

-- 7. A write that references the merged entry and was waiting for the merge rolls back (FR-BES-11, P-10), for every
--    account now and not only for the creator of a merged proposal.
create or replace function public.species_is_merged(p_species uuid) returns boolean
    language sql stable security definer
    set search_path to 'public', 'pg_temp'
    as $$
  select exists (select from public.review_case v
                  where v.object_kind = 'species' and v.object_id = p_species and v.status = 'merged'
                    and v.account_id = public.current_account())
      or exists (select from public.catalog_merge m where m.from_species_id = p_species)
$$;

-- 8. The approval of a species is not withdrawn while approved cultivar entries are linked to it: they would lose their
--    species and family for everyone (owner decision 2026-12-31). The body of 0012 with this one more count. The function
--    is dropped and created again because the result gains a column; the previous app version selects by name.
-- The drop and the create run in one transaction and the result only gains a column, so no client sees it missing.
-- squawk-ignore ban-drop-function
drop function public.take_back_approval(uuid, text);
create function public.take_back_approval(p_case uuid, p_reason text)
    returns table(taken_back boolean, specimens bigint, care_profiles bigint, cultivars bigint)
    language plpgsql security definer
    set search_path to 'public', 'pg_temp'
    as $$
declare
  c public.review_case;
  n_specimens bigint;
  n_profiles bigint;
  n_cultivars bigint;
begin
  if not public.is_operator() then
    raise exception 'Only the operator takes an approval back' using errcode = '42501';
  end if;
  select * into c from public.review_case where id = p_case for update;
  if not found then
    return;
  end if;
  if c.status not in ('curated', 'reviewed') then
    raise exception 'Review case is not an approval' using errcode = '22023';
  end if;
  if c.account_id is null then
    raise exception 'Review case has no creator' using errcode = 'PF001';
  end if;
  perform 1 from public.species where id = c.object_id for update;
  select count(*) into n_cultivars from public.species
   where parent_species_id = c.object_id and cultivar is not null and review_status in ('curated', 'reviewed');
  -- The count reads the other keepers' rows of this one species through the owner's policies `take_back_count`. The
  -- setting is local to the transaction and is cleared before any result leaves, and also when the count fails.
  perform set_config('app.take_back_species', c.object_id::text, true);
  begin
    select count(*) into n_specimens from public.specimen
      where species_id = c.object_id and account_id is distinct from c.account_id;
    select count(*) into n_profiles from public.care_profile
      where species_id = c.object_id and account_id is distinct from c.account_id;
  exception when others then
    perform set_config('app.take_back_species', '', true);
    raise;
  end;
  perform set_config('app.take_back_species', '', true);
  if n_specimens + n_profiles + n_cultivars > 0 then
    return query select false, n_specimens, n_profiles, n_cultivars;
    return;
  end if;
  update public.review_case set status = 'proposal', reason = p_reason where id = c.id;
  insert into public.review_decision (account_id, case_id, decision, reason, decided_by)
    values (c.account_id, c.id, 'approval_taken_back', p_reason, public.current_account());
  return query select true, 0::bigint, 0::bigint, 0::bigint;
end
$$;
revoke all on function public.take_back_approval(uuid, text) from public;
grant execute on function public.take_back_approval(uuid, text) to pflanzendex_app;

-- 9. Erasure (US-ACC-04): the entry that a merge closed stays as catalog data (its name is an alias of the remaining
--    one and the record of the merge points at it), and the reason of an accepted correction that moved to the
--    remaining entry is still removed from the history of the merged one. Otherwise the body of 0037.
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
    join public.catalog_correction c on c.field = p.field and (c.species_id = p.species_id or exists (
      select from public.catalog_merge m where m.from_species_id = p.species_id and m.into_species_id = c.species_id))
   where c.account_id = me and c.status = 'accepted'
     and p.citation = 'keeper correction: ' || c.reason and p.value = c.proposed_value
   for update of p;
  select coalesce(array_agg(object_id), '{}') into mine from public.review_case
   where account_id = me and object_kind = 'species' and status not in ('curated', 'reviewed')
     and not exists (select from public.catalog_merge m where m.from_species_id = object_id);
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
     and c.field = p.field and (c.species_id = p.species_id or exists (
       select from public.catalog_merge m where m.from_species_id = p.species_id and m.into_species_id = c.species_id))
     and p.citation = 'keeper correction: ' || c.reason and p.value = c.proposed_value;
  return n;
end
$$;
revoke all on function public.erase_catalog_contributions() from public;
grant execute on function public.erase_catalog_contributions() to pflanzendex_app;
