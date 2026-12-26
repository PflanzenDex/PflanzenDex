-- module: catalog
-- US-BES-10 (issue 2082): indexes on the foreign keys of `review_decision` (db-indexes gate). The decision log is read per
-- account and per decider; without these indexes a foreign key check or a tenant read scans the whole log.
-- Expand only (US-DEV-07): two indexes on the table that 0007 creates.
set lock_timeout = '5s';
set statement_timeout = '1min';

-- The table is created by 0007 of this release and holds no rows before this migration runs: no concurrent build needed.
-- squawk-ignore require-concurrent-index-creation
create index review_decision_account_idx on public.review_decision (account_id);

-- The table is created by 0007 of this release and holds no rows before this migration runs: no concurrent build needed.
-- squawk-ignore require-concurrent-index-creation
create index review_decision_decided_by_idx on public.review_decision (decided_by);
