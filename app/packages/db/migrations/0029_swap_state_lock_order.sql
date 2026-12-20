-- module: swap
-- US-SOZ-10 (issue 3029): every path that writes both rows of a swap locks the giver's row first, then the requester's
-- row, as `change_swap_counter()` does (migration 0026). `set_swap_state()` wrote the caller's own row first, so a
-- withdraw of the requester (own row = requester) and a counter-offer change or an answer of the giver could wait for
-- each other in opposite order and end in a deadlock (40P01). `set_swap_state()` is the one writer of both rows for
-- answer, cancel, withdraw and `cancel_orphaned_swaps()`, so the order is fixed here. Forward-only (US-DEV-07):
-- the function is replaced as a whole; its signature and grants are those of migration 0001.
set lock_timeout = '5s';
set statement_timeout = '10min';

create or replace function public.set_swap_state(p_swap_id uuid, p_other uuid, p_status text, p_reason text, p_cause text, p_proposal text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
#variable_conflict use_column
declare
  cur text := nullif(current_setting('app.account_id', true), '');
  me uuid := current_account();
  my_role text;
  giver_id uuid;
begin
  select role into my_role from public.swap where swap_id = p_swap_id and account_id = me;
  giver_id := case when my_role = 'giver' then me else p_other end;
  -- Lock order: the giver's row first, then the requester's row.
  if giver_id <> me then
    perform set_config('app.account_id', giver_id::text, true);
  end if;
  perform 1 from public.swap where swap_id = p_swap_id and account_id = giver_id and role = 'giver' for update;
  perform set_config('app.account_id', coalesce(cur, ''), true);
  perform 1 from public.swap where swap_id = p_swap_id and account_id = me for update;
  update public.swap set status = p_status, reason = coalesce(p_reason, reason), cause = coalesce(p_cause, cause),
         counter_text = coalesce(p_proposal, counter_text),
         counter_name = case when p_proposal is not null then null else counter_name end,
         counter_specimen_id = case when p_proposal is not null then null else counter_specimen_id end,
         proposal = proposal or p_proposal is not null, decided_at = now(), updated_at = now()
   where swap_id = p_swap_id and account_id = me;
  perform set_config('app.account_id', p_other::text, true);
  update public.swap set status = p_status, reason = coalesce(p_reason, reason), cause = coalesce(p_cause, cause),
         counter_text = coalesce(p_proposal, counter_text),
         counter_name = case when p_proposal is not null then null else counter_name end,
         counter_specimen_id = case when p_proposal is not null then null else counter_specimen_id end,
         proposal = proposal or p_proposal is not null, decided_at = now(), updated_at = now()
   where swap_id = p_swap_id and account_id = p_other;
  perform set_config('app.account_id', coalesce(cur, ''), true);
end
$$;
revoke all on function public.set_swap_state(p_swap_id uuid, p_other uuid, p_status text, p_reason text, p_cause text, p_proposal text) from public;
grant all on function public.set_swap_state(p_swap_id uuid, p_other uuid, p_status text, p_reason text, p_cause text, p_proposal text) to pflanzendex_app;
