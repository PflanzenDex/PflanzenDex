-- module: swap
-- US-SOZ-12 (issue 3000): the giver is told once about a new swap request, when the request becomes visible (US-TAU-03).
-- `visible_notice` records the outcome of that notice on the giver's row (core `monitoring/swap/swap-notice.ts`): it is
-- written once, so a request never notifies twice. NULL = not decided yet.
--
-- Expand only (US-DEV-07): the column is nullable and has no default, so an old app version that inserts rows without it
-- keeps working; its new requests get NULL and are notified. Requests that exist before this migration were visible
-- before the notice existed: they are marked `in_app`, so they never notify, and they stay in the list (P-10).
set lock_timeout = '5s';
set statement_timeout = '10min';

alter table public.swap add column if not exists visible_notice text;

-- The owner role sees no row of the table under forced row security unless the account is set (PF-023), so each account
-- is set in turn, as migration 0020 does; a statement without it would match nothing and succeed silently.
do $$
declare
  holder uuid;
begin
  for holder in select id from public.account loop
    perform set_config('app.account_id', holder::text, true);
    update public.swap s
       set visible_notice = 'in_app'
     where s.account_id = holder
       and s.visible_notice is null;
  end loop;
  perform set_config('app.account_id', '', true);
end
$$;

-- Reason: this transaction already holds the lock on swap (add column, backfill above), so the scan adds no blocking window.
-- squawk-ignore constraint-missing-not-valid
alter table public.swap add constraint swap_visible_notice_values
  check (visible_notice is null or visible_notice in ('delivered', 'in_app', 'failed', 'off', 'calm', 'paused', 'answered'));

-- The worker's roster: the giver rows whose notice is due, that is visible, still requested and not decided yet. Each
-- account is set in turn, as `reminder_accounts()` does. Only the ids leave the function (P-05); the texts are read per
-- account later through `withAccount`.
create or replace function public.swap_notices_due(p_now timestamptz)
    returns table(account_id uuid, swap_id uuid)
    language plpgsql security definer
    set search_path to 'public', 'pg_temp'
    as $$
#variable_conflict use_column
declare
  one uuid;
  mine text := nullif(current_setting('app.account_id', true), '');
begin
  for one in select id from public.account order by id loop
    perform set_config('app.account_id', one::text, true);
    return query
      select s.account_id, s.swap_id
        from public.swap s
       where s.account_id = one
         and s.role = 'giver'
         and s.status = 'requested'
         and s.visible_from <= p_now
         and s.visible_notice is null;
  end loop;
  perform set_config('app.account_id', coalesce(mine, ''), true);
end
$$;
revoke all on function public.swap_notices_due(timestamptz) from public;
