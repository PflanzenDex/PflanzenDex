-- module: jobs
-- US-ACC-04 (issue 3344): an account deletion whose erasure failed with "A correction is decided by a reviewer only" went
-- dead and stayed dead, so the keeper's data was never erased. Migration 0038 lets that erasure through; this migration
-- requeues exactly the dead jobs that failed so, once. A job moves only when its type is privacy.delete_account, it is
-- dead, its last_error is that message and no other job of its dedupe key is open (job_open_dedupe). Per dedupe key the
-- newest dead job moves, so a key gets at most one open job. A job without a dedupe key moves on its own. The payload,
-- the dedupe key and last_error (the record of the failure) stay as they are.
set lock_timeout = '5s';
set statement_timeout = '2min';

with stuck as (
  select distinct on (d.type, coalesce(d.dedupe_key, d.id::text)) d.id
    from public.job d
   where d.type = 'privacy.delete_account'
     and d.status = 'dead'
     and d.last_error = 'A correction is decided by a reviewer only'
     and not exists (
       select 1 from public.job o
        where o.type = d.type and o.dedupe_key = d.dedupe_key and o.status in ('queued', 'running'))
   order by d.type, coalesce(d.dedupe_key, d.id::text), d.finished_at desc nulls last, d.created_at desc, d.id
)
update public.job j
   set status = 'queued', attempts = 0, run_at = now(), finished_at = null, locked_by = null, lease_until = null
  from stuck
 where j.id = stuck.id;
