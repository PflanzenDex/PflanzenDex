-- module: catalog
-- US-BES-10, owner decision Q-165 (issue 2082): the operator takes an approval back. The species returns to `proposal`
-- and the decision is logged in `review_decision` (DM-BES-10). `take_back_approval` checks the operator role again and
-- counts the references of other keepers (specimens and care profiles across all accounts, spec line 204); with some it
-- changes nothing. The count reads other keepers' rows, which row security hides from every account but their own. The
-- production owner bypasses row security (role check at start-up, src/kernel/connection/role-check.ts), so the count is
-- complete there. A test owner without BYPASSRLS (#294) would count 0 silently: the function refuses instead (P-10).
-- No policy opens other keepers' specimen or care rows. The one new policy lets reviewers read the decision log (DM-BES-10);
-- the decision rows are written only by the function below, the application role has no write grant on the table.
-- Expand only (US-DEV-07): a new table, a new function, one guard transition and one read policy.
set lock_timeout = '5s';
set statement_timeout = '1min';

-- function review_case_guard: the baseline body plus one transition, an approval back to a proposal (operator only)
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
  return new;
end
$$;

-- table review_decision: the decision log (DM-BES-10). The account is the one of the case creator (tenant rule, P-04);
-- reviewers and operators read every entry (policy below). No foreign key to review_case: the log outlives the case
-- row (P-10). The application role may only read it; the functions below write it.
CREATE TABLE public.review_decision (
    id uuid DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,
    account_id uuid NOT NULL REFERENCES public.account(id) ON DELETE CASCADE,
    case_id uuid NOT NULL,
    decision text NOT NULL,
    reason text NOT NULL,
    decided_by uuid REFERENCES public.account(id) ON DELETE SET NULL,
    decided_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT review_decision_decision_check CHECK (decision = 'approval_taken_back'),
    CONSTRAINT review_decision_reason_check CHECK (char_length(reason) BETWEEN 1 AND 500)
);

SELECT public.tenant_protection('public.review_decision');
REVOKE INSERT, UPDATE, DELETE ON public.review_decision FROM pflanzendex_app;
CREATE POLICY reviewer_reads ON public.review_decision FOR SELECT USING (public.is_reviewer());

-- function take_back_approval: one transaction. Returns no row when the case does not exist; otherwise one row whose
-- `taken_back` is true when the approval went back, and otherwise the counts of other keepers' references (nothing changed).
-- The species row is locked first, so a specimen created at the same time waits for the decision (FK key share lock).
CREATE FUNCTION public.take_back_approval(p_case uuid, p_reason text)
    RETURNS TABLE(taken_back boolean, specimens bigint, care_profiles bigint)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
declare
  c public.review_case;
  n_specimens bigint;
  n_profiles bigint;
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
  perform 1 from public.species where id = c.object_id for update;
  if not exists (select from pg_roles r where r.rolname = current_user and (r.rolsuper or r.rolbypassrls)) then
    raise exception 'The take-back count needs an owner that bypasses row security' using errcode = '42501';
  end if;
  select count(*) into n_specimens from public.specimen where species_id = c.object_id and account_id <> c.account_id;
  select count(*) into n_profiles from public.care_profile where species_id = c.object_id and account_id <> c.account_id;
  if n_specimens + n_profiles > 0 then
    return query select false, n_specimens, n_profiles;
    return;
  end if;
  update public.review_case set status = 'proposal', reason = p_reason where id = c.id;
  insert into public.review_decision (account_id, case_id, decision, reason, decided_by)
    values (c.account_id, c.id, 'approval_taken_back', p_reason, public.current_account());
  return query select true, 0::bigint, 0::bigint;
end
$$;
REVOKE ALL ON FUNCTION public.take_back_approval(uuid, text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.take_back_approval(uuid, text) TO pflanzendex_app;
