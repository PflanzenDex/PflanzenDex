-- module: catalog
-- US-BES-10, owner decision Q-165 (issue 2082), review fixes of the security review of issue 2044 (#907).
-- Header correction (M2): 0007 says the production owner bypasses row security. It does not: the production owner is
-- NOBYPASSRLS (docs/guides/operations/staging-deploy-and-backup.md). There `take_back_approval` refuses with SQLSTATE
-- 42501 ("unavailable" in the adapter) and changes nothing; it never counts other keepers' references. 0007 is applied
-- and immutable, so the correction lives here.
-- M3: a case whose creator is gone has no account, because the foreign key of review_case.account_id sets it to null
-- when the account is erased. The function refuses such a case with SQLSTATE PF001 ("creator_missing") before any count,
-- since the decision log needs an account (review_decision.account_id is not null). The count compares with `is distinct
-- from`, so a null creator can never count as "no other keeper".
-- Expand only (US-DEV-07): the same function replaced, same signature, owner and grants; no table or data changes.
set lock_timeout = '5s';
set statement_timeout = '1min';

CREATE OR REPLACE FUNCTION public.take_back_approval(p_case uuid, p_reason text)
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
  if c.account_id is null then
    raise exception 'Review case has no creator' using errcode = 'PF001';
  end if;
  perform 1 from public.species where id = c.object_id for update;
  if not exists (select from pg_roles r where r.rolname = current_user and (r.rolsuper or r.rolbypassrls)) then
    raise exception 'The take-back count needs an owner that bypasses row security' using errcode = '42501';
  end if;
  select count(*) into n_specimens from public.specimen
    where species_id = c.object_id and account_id is distinct from c.account_id;
  select count(*) into n_profiles from public.care_profile
    where species_id = c.object_id and account_id is distinct from c.account_id;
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
