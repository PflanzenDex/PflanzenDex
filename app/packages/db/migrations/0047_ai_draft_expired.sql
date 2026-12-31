-- module: ai
-- US-KI-09 (issue 3405): "expired" is a stored status of an AI draft, as it is of an AI task. An open draft past its 14 days
-- held the unique index `ai_draft_open` for good, so the same content could never be drafted again. The next draft of the
-- same content now stores the expiry first, and the index lets the new one in. No row changes here.
-- Expand only (US-DEV-07): the previous app version never writes `expired` and already shows it as a derived status.
set lock_timeout = '5s';
set statement_timeout = '1min';

-- A check cannot be widened in place: the old one goes and the wider one comes back in the same transaction, so no row is
-- ever unchecked.
-- squawk-ignore ban-drop-constraint
ALTER TABLE public.ai_draft DROP CONSTRAINT ai_draft_status_check;
ALTER TABLE public.ai_draft ADD CONSTRAINT ai_draft_status_check
    CHECK (status = ANY (ARRAY['open'::text, 'adopted'::text, 'discarded'::text, 'expired'::text])) NOT VALID;
-- The table holds the drafts of the AI clients, a few per account, so the validation scan under its lock stays short.
-- squawk-ignore constraint-missing-not-valid
ALTER TABLE public.ai_draft VALIDATE CONSTRAINT ai_draft_status_check;
