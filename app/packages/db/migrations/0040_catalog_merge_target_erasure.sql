-- module: catalog
-- US-ACC-04 (assumption, issue 3352): erasing a keeper failed when another keeper's merged proposal named one of the
-- keeper's species (review_case.merged_into, ON DELETE RESTRICT) or a seed cultivar named it as its parent
-- (species.parent_species_id, no action), even after the operator took the approval back. The erasure ran into the
-- foreign key, rolled back, and the job went dead (P-10). Now both links clear when the target species is erased
-- (ON DELETE SET NULL): the merged case stays merged and keeps the target's Latin name in `merged_into_latin_name`
-- (the "Entschieden" list); the cultivar stays without its parent link. Forward-only and expand-compatible: the previous
-- app version reads the same columns, and no column is dropped (US-DEV-07).
--
-- The merge check is relaxed to match: `merged_into` is set only for a merged case, and a merged case names its target
-- by `merged_into` or by its Latin name (the target may be gone). `merged_into` stays distinct from `object_id`.
--
-- The guard lets one change through: the foreign key action clears `merged_into` of a merged case. It runs with the
-- owner's rights (current_user is not pflanzendex_app), and only that column changes. The application role still gets
-- "Review case is already decided" for the same statement, and a merge without a target still fails with "Merge target
-- is not an approved species" (the guard body is the 0034 body with this one exception).
--
-- Requeue (as 0039): the dead `privacy.delete_account` jobs that failed on these two foreign keys go back to `queued`,
-- once. Per dedupe key the newest dead job moves, and only when no other job of its key is open (job_open_dedupe). The
-- payload, the dedupe key and last_error (the record of the failure) stay as they are.
set lock_timeout = '5s';
set statement_timeout = '2min';

-- 1. the links clear when their target is erased. Added NOT VALID and validated afterwards; the species table holds a few
--    thousand rows at most, so the validation scans little.
-- The validations run as the owner under row-level security (FORCE on species). A species that was taken back is not
-- visible to the owner, so the scan would reject the very links this migration repairs. A policy for this transaction
-- lets the owner read every species (the pattern of 0010 and 0034); it is dropped after the species validations.
CREATE POLICY erasure_links_validate_read ON public.species FOR SELECT TO current_user USING (true);
-- The foreign key is replaced by one on the same column with ON DELETE SET NULL, in this transaction.
-- squawk-ignore ban-drop-constraint, dropping-foreign-key-constraint
ALTER TABLE public.review_case DROP CONSTRAINT review_case_merged_into_fkey;
ALTER TABLE public.review_case ADD CONSTRAINT review_case_merged_into_fkey FOREIGN KEY (merged_into)
  REFERENCES public.species (id) ON DELETE SET NULL NOT VALID;
-- The old foreign key was validated and the new one has the same columns; the policy above lets the scan see every species,
-- so it finds nothing to reject (the catalog holds a few thousand rows, as in 0038).
-- squawk-ignore constraint-missing-not-valid
ALTER TABLE public.review_case VALIDATE CONSTRAINT review_case_merged_into_fkey;

-- The foreign key is replaced by one on the same column with ON DELETE SET NULL, in this transaction.
-- squawk-ignore ban-drop-constraint, dropping-foreign-key-constraint
ALTER TABLE public.species DROP CONSTRAINT species_parent_species_id_fkey;
ALTER TABLE public.species ADD CONSTRAINT species_parent_species_id_fkey FOREIGN KEY (parent_species_id)
  REFERENCES public.species (id) ON DELETE SET NULL NOT VALID;
-- The old foreign key was validated and the new one has the same columns; the policy above lets the scan see every species,
-- so it finds nothing to reject (the catalog holds a few thousand rows, as in 0038).
-- squawk-ignore constraint-missing-not-valid
ALTER TABLE public.species VALIDATE CONSTRAINT species_parent_species_id_fkey;
DROP POLICY erasure_links_validate_read ON public.species;

-- 2. the merge check: a merged case names its target by `merged_into` or by its Latin name; `merged_into` is set only for a
--    merged case; `merged_into` is never the case's own species.
-- The check is replaced by a looser one on the same columns, in this transaction (see below).
-- squawk-ignore ban-drop-constraint
ALTER TABLE public.review_case DROP CONSTRAINT review_case_merge_check;
ALTER TABLE public.review_case ADD CONSTRAINT review_case_merge_check CHECK (
  (merged_into IS NULL OR status = 'merged')
  AND (status <> 'merged' OR merged_into IS NOT NULL OR merged_into_latin_name IS NOT NULL)
  AND merged_into IS DISTINCT FROM object_id
) NOT VALID;
-- The new check is looser than the validated one it replaces, so the scan finds nothing to reject.
-- squawk-ignore constraint-missing-not-valid
ALTER TABLE public.review_case VALIDATE CONSTRAINT review_case_merge_check;

-- 3. function review_case_guard: the 0034 body with one exception, the foreign key action that clears `merged_into`.
CREATE OR REPLACE FUNCTION public.review_case_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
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
  -- Only an open proposal can be decided; a decided case is final (P-10: nothing is decided twice).
  if old.status not in ('proposal', 'ai_unreviewed') then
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

-- 4. requeue the dead privacy.delete_account jobs that failed on these two foreign keys (as 0039 did for its message).
with stuck as (
  select distinct on (d.type, coalesce(d.dedupe_key, d.id::text)) d.id
    from public.job d
   where d.type = 'privacy.delete_account'
     and d.status = 'dead'
     and d.last_error like 'update or delete on table "species" violates %'
     and (d.last_error like '%"review_case_merged_into_fkey"%'
          or d.last_error like '%"species_parent_species_id_fkey"%')
     and not exists (
       select 1 from public.job o
        where o.type = d.type and o.dedupe_key = d.dedupe_key and o.status in ('queued', 'running'))
   order by d.type, coalesce(d.dedupe_key, d.id::text), d.finished_at desc nulls last, d.created_at desc, d.id
)
update public.job j
   set status = 'queued', attempts = 0, run_at = now(), finished_at = null, locked_by = null, lease_until = null
  from stuck
 where j.id = stuck.id;
