-- module: ai
-- US-KI-07, DM-KI-01 (issue 3397): a connection without a declared client name was stored under its client id, a UUID for a
-- dynamically registered client, and the list of connected AI clients showed that id. This file renames each such row to
-- "Unbenannter KI-Client". Forward only and data only: no row is removed, and a connection whose client declares a name gets
-- that name again on its next call (core, `connection.client-name`).
-- The rows are matched by the value the fallback wrote: the client id, cut to its first 100 characters. A name that a client
-- declared itself is never equal to its id and stays. Revoked rows are renamed too, so the history shows no id either.
set lock_timeout = '5s';
set statement_timeout = '1min';

-- The table forces row security, and the tenant rule shows the rows of the account in `app.account_id` only (PF-023). The
-- migration owner has no BYPASSRLS, so it visits the accounts one by one in their own context, as the app does per call, and
-- renames that account's rows there. The owner reads the account ids through the owner policy of `account`. The context is
-- restored afterwards. No policy is added or dropped.
do $$
declare
  acct uuid;
  mine text := nullif(current_setting('app.account_id', true), '');
begin
  for acct in select id from public.account loop
    perform set_config('app.account_id', acct::text, true);
    update public.ai_connection
       set client_name = 'Unbenannter KI-Client'
     where account_id = acct and client_name = left(client_id, 100);
  end loop;
  perform set_config('app.account_id', coalesce(mine, ''), true);
end
$$;
