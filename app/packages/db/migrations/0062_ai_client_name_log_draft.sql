-- module: ai
-- US-KI-07, DM-KI-03 and DM-KI-04 (issue 3473): a log entry and a draft keep the client name of their call. Both tables
-- joined the current `ai_connection.client_name`, so a rename of a connection relabelled every past entry and draft. The
-- name is now stored on the row when it is written (`client_name`, filled by the adapters in `db/src/ai`: `log.record`,
-- `drafts.create`). The reads show the stored name and fall back to the connection's current name for a row without one.
-- Expand only (US-DEV-07): two nullable columns and two checks; no existing row changes and nothing is backfilled, so
-- the rows written before keep showing the current name as before. The previous app version inserts without the column
-- and keeps working.
set lock_timeout = '5s';
set statement_timeout = '1min';

ALTER TABLE public.ai_log ADD COLUMN client_name text;
ALTER TABLE public.ai_draft ADD COLUMN client_name text;

-- The checks take the length rule of `ai_connection.client_name` (1 to 100 characters) and allow no name for the old rows.
-- Added as NOT VALID (no scan), then validated. The column is new and empty in every row, so the validation checks nulls
-- only; it runs in this transaction under the lock the ADD already holds, as in 0047, and the scan is short.
ALTER TABLE public.ai_log ADD CONSTRAINT ai_log_client_name_check
    CHECK (client_name IS NULL OR (char_length(client_name) >= 1 AND char_length(client_name) <= 100)) NOT VALID;
-- Validated in the same transaction: the new column is null in every row, and the statement timeout caps the scan at 1 min.
-- squawk-ignore constraint-missing-not-valid
ALTER TABLE public.ai_log VALIDATE CONSTRAINT ai_log_client_name_check;

ALTER TABLE public.ai_draft ADD CONSTRAINT ai_draft_client_name_check
    CHECK (client_name IS NULL OR (char_length(client_name) >= 1 AND char_length(client_name) <= 100)) NOT VALID;
-- Validated in the same transaction: the new column is null in every row, and the statement timeout caps the scan at 1 min.
-- squawk-ignore constraint-missing-not-valid
ALTER TABLE public.ai_draft VALIDATE CONSTRAINT ai_draft_client_name_check;
