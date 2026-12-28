-- module: catalog
-- US-ACC-04 (issue 3369): a keeper whose own species proposal was merged into another species could not erase the account.
-- The row rule `visible` hides a merged species from every role, so the DELETE in erase_catalog_contributions() (0037) skips
-- it without an error, and the review case delete that follows is refused: the species still names its case
-- (species_object_kind_id_fkey, ON DELETE RESTRICT). A merge alone is enough; no take-back is needed.
-- 1. A SELECT policy for the table owner only (TO current_user), limited to the erasure switch app.erasing = the caller's
--    account and to the caller's own case that is not approved: the same condition erase_own_proposal (0001) needs. Outside
--    an erasure the switch is unset, and pflanzendex_app is not the policy's role, so no other path sees these rows.
-- 2. Requeue of the dead privacy.delete_account jobs that failed on this foreign key (the pattern of 0039 and 0040). One job
--    per dedupe key moves, the newest dead one, and only when no job of its key is open: job_open_dedupe (0001) allows one
--    open job per key. The payload, the dedupe key and last_error stay as they are.
-- Forward-only and expand-compatible: no column, constraint or function changes.
set lock_timeout = '5s';
set statement_timeout = '2min';

-- 1. the owner sees the keeper's own merged proposal during the keeper's erasure only.
CREATE POLICY erasure_own_merged ON public.species FOR SELECT TO current_user USING (
  current_setting('app.erasing', true) = (public.current_account())::text
  AND EXISTS (
    SELECT FROM public.review_case v
     WHERE v.object_kind = 'species' AND v.object_id = species.id
       AND v.account_id = public.current_account() AND v.status <> ALL (ARRAY['curated', 'reviewed'])
  )
);

-- 2. requeue the dead privacy.delete_account jobs that failed on this foreign key.
with stuck as (
  select distinct on (d.type, coalesce(d.dedupe_key, d.id::text)) d.id
    from public.job d
   where d.type = 'privacy.delete_account'
     and d.status = 'dead'
     and d.last_error = 'update or delete on table "review_case" violates RESTRICT setting of foreign key constraint "species_object_kind_id_fkey" on table "species"'
     and not exists (
       select 1 from public.job o
        where o.type = d.type and o.dedupe_key = d.dedupe_key and o.status in ('queued', 'running'))
   order by d.type, coalesce(d.dedupe_key, d.id::text), d.finished_at desc nulls last, d.created_at desc, d.id
)
update public.job j
   set status = 'queued', attempts = 0, run_at = now(), finished_at = null, locked_by = null, lease_until = null
  from stuck
 where j.id = stuck.id;
