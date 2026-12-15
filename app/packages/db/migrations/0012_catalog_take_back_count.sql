-- module: catalog
-- US-BES-10, owner decision Q-165 count, scoped (owner decision 2026-12-15, issue 2083). The production owner bypasses no
-- row security (NOBYPASSRLS, 0009), so `take_back_approval` refused there with SQLSTATE 42501 and the take-back stayed
-- unavailable (503). Now the count works with that owner and reads the other keepers' rows of ONE species only:
-- (1) `take_back_approval` sets the transaction-local setting `app.take_back_species` to the case's species before the
--     count and clears it on every way out of the count, also when the count raises an error. The owner-only policies
--     `take_back_count` on `specimen` and `care_profile` (migration 0011, module collection) read it.
-- (2) `take_back_log` on `review_decision` (INSERT, owner role only) admits the decision-log row of a take-back. The
--     creator owns that row, so the tenant rule would refuse it for the owner under FORCE RLS.
-- The wish side (a wish refers to a species by name, DM-BES-06) is not counted here; the spec's count of wishes stays open.
-- Expand only (US-DEV-07): one policy and one replaced function; no table, column or grant changes. The previous app
-- version keeps working: it calls the same function with the same signature and result.
set lock_timeout = '5s';
set statement_timeout = '1min';

-- 2. The decision-log row. The function runs as the owner, and row security applies to the owner too (FORCE): the row
--    belongs to the creator, so the tenant check of the owner refuses it. An owner-only insert policy admits the take-back
--    rows; the application role keeps no write grant on the log (0007), so it cannot write one.
CREATE POLICY take_back_log ON public.review_decision FOR INSERT TO current_user
    WITH CHECK (decision = 'approval_taken_back');

-- The function: the same body as 0009 except the scoped count (no row-security refusal any more). The policy names no
-- operator check; the function checks the operator role first.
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
