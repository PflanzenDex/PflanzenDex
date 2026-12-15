-- module: collection
-- US-BES-10, owner decision Q-165 count, scoped (owner decision 2026-12-15, issue 2083). The take-back of an approval
-- counts the other keepers' specimens and care profiles that refer to the species. The production owner bypasses no row
-- security (NOBYPASSRLS, 0009), so the count needs an owner-only policy, and that policy must be scoped to ONE species.
-- This file holds the two policies on the tables of this module (AB-14: a migration changes only its own module's
-- tables); the function that reads them is `take_back_approval` in 0012 (module catalog).
-- - The setting `app.take_back_species` is set by `take_back_approval` to the species of the case, transaction-local,
--   and cleared on every way out of the count.
-- - The policies open rows to the owner role only (`TO current_user`: the owner of the tables and of the function), and
--   only for the species in that setting. The application role is never the owner inside `withAccount` (the current
--   user is `pflanzendex_app`, and it is no member of the owner), so the policies do not apply to it.
-- The policies name no operator check: the P-04 invariant of US-ACC-05 forbids `is_operator` in any row rule, so the
-- operator check stays in the function. The P-04 tests of US-ONB-08 allow exactly these policies and nothing else.
-- The wish side (a wish refers to a species by name, DM-BES-06) is not counted; the spec's count of wishes stays open.
-- Expand only (US-DEV-07): two policies; no table, column, grant or function changes.
set lock_timeout = '5s';
set statement_timeout = '1min';

-- The setting is empty outside `take_back_approval`, so the policies open nothing there.
CREATE POLICY take_back_count ON public.specimen FOR SELECT TO current_user
    USING (species_id = nullif(current_setting('app.take_back_species', true), '')::uuid);
CREATE POLICY take_back_count ON public.care_profile FOR SELECT TO current_user
    USING (species_id = nullif(current_setting('app.take_back_species', true), '')::uuid);
