-- module: swap
-- US-SOZ-12 (issue 3000, owner decisions 2026-12-19): a notice held by a switch, calm mode, a pause or quiet hours is
-- sent later, so holding records nothing. The outcomes `off`, `calm`, `paused` and `answered` of migration 0021 are no
-- longer written; the rows that carry them are set back to NULL (not decided), so the next tick sends the requests that
-- are still open.
--
-- The check of migration 0021 stays as it is: it is wider than the outcomes written now, and it admits the old values
-- that this migration clears. Narrowing it to delivered, in_app and failed is a later contract step (US-DEV-07), once no
-- app version that could write the old values is still deployed. Dropping and re-adding the check here would need a
-- validation scan under the lock of the table and is not worth the risk for a value nothing writes.
set lock_timeout = '5s';
set statement_timeout = '10min';

-- The owner role sees no row of the table under forced row security unless the account is set (PF-023), so each account
-- is set in turn, as migrations 0020 and 0021 do; a statement without it would match nothing and succeed silently.
do $$
declare
  holder uuid;
begin
  for holder in select id from public.account loop
    perform set_config('app.account_id', holder::text, true);
    update public.swap s
       set visible_notice = null
     where s.account_id = holder
       and s.visible_notice in ('off', 'calm', 'paused', 'answered');
  end loop;
  perform set_config('app.account_id', '', true);
end
$$;
