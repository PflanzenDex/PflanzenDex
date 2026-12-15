-- module: catalog
-- US-BES-10, owner decision Q-160 ("Entschieden": the Latin name) and the decider hidden from the creator (QG-D2), issue
-- 2044 round 3. Owner decisions of 2026-12-15 as relayed by the coordinator; the owner confirms them at the merge of PR 2905.
-- (1) The decider of a take-back stays hidden: the application role gets no `decided_by` column privilege, so the creator
--     cannot read it (QG-D2). No application route reads it yet; the operator path for it is a later decision.
-- (2) The Latin name of a rejected or merged keeper species is kept on the case at the decision (`latin_name`,
--     `merged_into_latin_name`), because the species row is hidden from reviewers after the decision. The guard sets the
--     snapshot; a creator cannot write it (the non-status update check refuses it). The decided cases before this
--     migration get their names from the species rows (backfill below); a name that is gone stays null and is counted in
--     a NOTICE, and the list shows it as "not kept" (latinNameState).
-- (3) Not in this migration: the take-back count on an owner that bypasses no row security (the production shape). A policy
--     that lets the owner count foreign specimens would open `specimen` to the owner, which the P-04 test of US-ONB-08
--     forbids. 0009 keeps its refusal (42501, "bypasses row security") for that owner, so the take-back stays unavailable
--     (503) there until the owner decides.
-- Expand/contract (US-DEV-07): new columns, one column grant, one replaced guard function. No column is dropped, and the
-- application role keeps every grant it had on the old columns.
set lock_timeout = '5s';
set statement_timeout = '2min';

-- 1. The decider stays hidden from the application: the table-level grant of tenant_protection is taken back and the other
--    columns are granted one by one.
REVOKE SELECT ON public.review_decision FROM pflanzendex_app;
GRANT SELECT (id, account_id, case_id, decision, reason, decided_at) ON public.review_decision TO pflanzendex_app;

-- 2. The Latin-name snapshot on the case.
ALTER TABLE public.review_case ADD COLUMN latin_name text, ADD COLUMN merged_into_latin_name text;

-- 3. function review_case_guard: the 0007 body, plus the snapshot. A new case carries no snapshot (a creator cannot
--    set one); a rejection or a merge copies the name while the deciding account still reads the species row.
CREATE OR REPLACE FUNCTION public.review_case_guard() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
begin
  if tg_op = 'INSERT' then
    if new.status not in ('proposal', 'ai_unreviewed') and not (new.status = 'curated' and is_reviewer()) then
      raise exception 'Review status % may only be created by a reviewer', new.status using errcode = '42501';
    end if;
    new.reason := null;
    new.merged_into := null;
    new.latin_name := null;
    new.merged_into_latin_name := null;
    new.reviewed_by := case when new.status = 'curated' then current_account() end;
    new.reviewed_at := case when new.status = 'curated' then now() end;
    return new;
  end if;
  if to_jsonb(new) = to_jsonb(old) then
    return new;
  end if;
  if to_jsonb(new) - 'account_id' - 'reviewed_by' = to_jsonb(old) - 'account_id' - 'reviewed_by'
     and (new.account_id is null or new.account_id = old.account_id)
     and (new.reviewed_by is null or new.reviewed_by = old.reviewed_by) then
    return new;
  end if;
  if (new.id, new.account_id, new.object_kind, new.object_id, new.created_at)
     is distinct from (old.id, old.account_id, old.object_kind, old.object_id, old.created_at) then
    raise exception 'Review case: the assignment is immutable' using errcode = '42501';
  end if;
  if not is_reviewer() then
    raise exception 'Only operators or reviewers change the review status' using errcode = '42501';
  end if;
  -- An approval goes back to a proposal only by the operator (US-BES-10, Q-165); the reason is set by the function.
  if new.status = 'proposal' and old.status in ('curated', 'reviewed') then
    if not is_operator() then
      raise exception 'Only the operator takes an approval back' using errcode = '42501';
    end if;
    new.reviewed_by := current_account();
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
  new.reviewed_by := current_account();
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

-- 4. Backfill of the Latin names of the decided keeper cases (rejected and merged) from the species rows. The owner that
--    runs the migration reads the hidden rows only through temporary policies, dropped below. Two triggers are off during
--    the backfill, by name, and come back in their own state: the guard (an update that is no status change would fail its
--    reviewer check) and the species sync (the status does not change, so the species row must not be touched). The
--    species sync is ENABLE ALWAYS in the baseline, so it is enabled again with ALWAYS. The NOTICE counts the cases that
--    keep no name because their species row is gone.
ALTER TABLE public.review_case DISABLE TRIGGER review_case_guard;
ALTER TABLE public.review_case DISABLE TRIGGER review_case_species_sync;
CREATE POLICY take_back_backfill_read ON public.review_case FOR SELECT TO current_user USING (true);
CREATE POLICY take_back_backfill_write ON public.review_case FOR UPDATE TO current_user USING (true) WITH CHECK (true);
CREATE POLICY take_back_backfill_species ON public.species FOR SELECT TO current_user USING (true);

UPDATE public.review_case rc SET latin_name = s.latin_name
  FROM public.species s
 WHERE rc.object_kind = 'species' AND rc.status IN ('rejected', 'merged')
   AND rc.latin_name IS NULL AND s.id = rc.object_id;
UPDATE public.review_case rc SET merged_into_latin_name = t.latin_name
  FROM public.species t
 WHERE rc.status = 'merged' AND rc.merged_into_latin_name IS NULL AND t.id = rc.merged_into;

DO $$
declare
  n_case bigint;
  n_target bigint;
begin
  select count(*) into n_case from public.review_case
    where object_kind = 'species' and status in ('rejected', 'merged') and latin_name is null;
  select count(*) into n_target from public.review_case
    where status = 'merged' and merged_into_latin_name is null;
  raise notice 'US-BES-10 Q-160 backfill: % decided case(s) keep no Latin name, % merge(s) keep no target name (species row gone)', n_case, n_target;
end
$$;

DROP POLICY take_back_backfill_read ON public.review_case;
DROP POLICY take_back_backfill_write ON public.review_case;
DROP POLICY take_back_backfill_species ON public.species;
ALTER TABLE public.review_case ENABLE TRIGGER review_case_guard;
ALTER TABLE public.review_case ENABLE ALWAYS TRIGGER review_case_species_sync;
