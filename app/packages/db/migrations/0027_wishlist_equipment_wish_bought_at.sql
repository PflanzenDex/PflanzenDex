-- module: wishlist
-- US-EQU-08 (issue 2948): a bought equipment wish keeps the calendar date of the purchase in `bought_at`. The keeper's
-- client sends that date (`on`) when the wish is bought; an AI client or an old caller may send none, and then the column
-- stays null (P-08: no invented date). Rows that exist before this migration keep null. A repeated buy never changes it.
--
-- Expand step (US-DEV-07): the column is nullable and has no default, so the previous app version, which neither reads nor
-- writes it, keeps working: its inserts leave it null, its updates leave it alone. The table keeps its row security and its
-- grants (a column needs none of its own). Adding a nullable column without a default changes the catalog only, so the lock
-- is short.
set lock_timeout = '5s';
set statement_timeout = '30s';

alter table public.wish add column if not exists bought_at date;
