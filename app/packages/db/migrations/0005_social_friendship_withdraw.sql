-- module: social
-- US-SOZ-02 SR-1 to SR-6, issue 1997 (finding F-0253): the keeper who sent a request withdraws it while it is open. The request
-- leaves both sides in one transaction, so the receiver sees nothing of it (P-05). The redeemed code stays used (SR-6): the code
-- row is not touched. A new function only, no table or column change: the previous app version keeps working (expand only;
-- US-DEV-07).
set lock_timeout = '5s';
set statement_timeout = '1min';

-- function withdraw_friendship
CREATE FUNCTION public.withdraw_friendship(p_id uuid) RETURNS TABLE(outcome text)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
#variable_conflict use_column
declare
  me uuid := current_account();
  mine text := nullif(current_setting('app.account_id', true), '');
  f public.friendship;
begin
  if me is null then
    raise exception 'Withdrawing a friend request needs an account' using errcode = '42501';
  end if;
  select * into f from public.friendship where id = p_id and account_id = me and direction = 'sent' for update;
  if not found then
    return query select 'not_found'::text;
    return;
  end if;
  if f.status <> 'requested' then
    return query select 'not_open'::text;
    return;
  end if;
  delete from public.friendship where id = f.id;
  perform set_config('app.account_id', f.other_id::text, true);
  delete from public.friendship where account_id = f.other_id and other_id = me and direction = 'received';
  perform set_config('app.account_id', coalesce(mine, ''), true);
  return query select 'withdrawn'::text;
end
$$;;
REVOKE ALL ON FUNCTION public.withdraw_friendship(p_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.withdraw_friendship(p_id uuid) TO pflanzendex_app;
