-- module: catalog
-- US-BES-10, US-ACC-04 (issue 2914): the proposer of a review case never learns who decided. The decider moves from
-- `reviewed_by` to `reviewer_id`, a column the application role gets no privilege on. `reviewed_by` stays granted to the
-- application role, so the previous app version (v0.3.0 and dev) still runs, and it reads NULL from now on: the guard
-- clears it on every write. Expand only (US-DEV-07): nothing is dropped; the baseline index on reviewed_by stays for its
-- foreign key.
set lock_timeout = '5s';
set statement_timeout = '2min';

-- 1. the decider's column and its foreign key (set null on erasure, as reviewed_by was). Added without a default and
--    validated afterwards, so the table is not rewritten and the account table is not locked for a full scan.
ALTER TABLE public.review_case ADD COLUMN reviewer_id uuid;
ALTER TABLE public.review_case ADD CONSTRAINT review_case_reviewer_id_fkey FOREIGN KEY (reviewer_id)
  REFERENCES public.account (id) ON DELETE SET NULL NOT VALID;
-- The column is new and NULL in every row, so the validation checks no existing value and blocks no reader for long: the
-- table holds a few thousand rows at most.
-- squawk-ignore constraint-missing-not-valid
ALTER TABLE public.review_case VALIDATE CONSTRAINT review_case_reviewer_id_fkey;

-- The foreign key needs an index (db-indexes gate). The case table holds the catalog's proposals, a few thousand rows at
-- most; the plain build is short and the migration runs in a transaction.
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX review_case_reviewer_id_idx ON public.review_case (reviewer_id);

-- 2. column privileges: the application role loses the table-level SELECT, INSERT and UPDATE and gets the same privileges per
--    column for every column that exists today. `reviewer_id` is not granted: the creator cannot select it, and no
--    application statement writes it (the guard does). DELETE stays table-level.
-- Each privilege names its own column list: `SELECT, INSERT, UPDATE (cols)` would grant table-level SELECT and INSERT.
REVOKE SELECT, INSERT, UPDATE ON TABLE public.review_case FROM pflanzendex_app;
GRANT SELECT (id, account_id, object_kind, object_id, status, reason, reviewed_by, reviewed_at, created_at,
  merged_into, latin_name, merged_into_latin_name), INSERT (id, account_id, object_kind, object_id, status, reason,
  reviewed_by, reviewed_at, created_at, merged_into, latin_name, merged_into_latin_name),
  UPDATE (id, account_id, object_kind, object_id, status, reason, reviewed_by, reviewed_at, created_at,
  merged_into, latin_name, merged_into_latin_name) ON TABLE public.review_case TO pflanzendex_app;

-- 3. function review_case_guard: the 0013 body with the decider in `reviewer_id`. `reviewed_by` is cleared on every write;
--    the erasure exception (a foreign key sets account_id or reviewer_id to null) stays in the first branch.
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

-- 4. backfill: the decider of every case moves from `reviewed_by` to `reviewer_id`, `reviewed_by` is cleared. The owner runs
--    it under FORCE row security, so temporary policies let it see every row, including cases whose creator is gone
--    (account_id null); the guard and the species sync are off for the copy (the 0010 pattern). The check runs before the
--    policies are dropped.
ALTER TABLE public.review_case DISABLE TRIGGER review_case_guard;
ALTER TABLE public.review_case DISABLE TRIGGER review_case_species_sync;
CREATE POLICY review_case_backfill_read ON public.review_case FOR SELECT TO current_user USING (true);
CREATE POLICY review_case_backfill_write ON public.review_case FOR UPDATE TO current_user USING (true) WITH CHECK (true);
UPDATE public.review_case SET reviewer_id = reviewed_by, reviewed_by = NULL WHERE reviewed_by IS NOT NULL;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.review_case WHERE reviewed_by IS NOT NULL) THEN
    RAISE EXCEPTION 'review_case backfill left reviewed_by set' USING ERRCODE = '42501';
  END IF;
END
$$;
DROP POLICY review_case_backfill_read ON public.review_case;
DROP POLICY review_case_backfill_write ON public.review_case;
ALTER TABLE public.review_case ENABLE TRIGGER review_case_guard;
ALTER TABLE public.review_case ENABLE ALWAYS TRIGGER review_case_species_sync;
