-- module: collection
-- US-BES-07, US-QS-32, issue 1977 (FX-41.2): an archive without a reason. "Pflanze archivieren" archives at once and asks for
-- no reason, so the web sends none and the archive shows "Grund unbekannt" (P-08: no fact the keeper did not give). The column
-- `archived_reason` was nullable already; the check `specimen_archive_together` demanded a reason for an archived row. It now
-- demands only the archive date, and still keeps the reason empty for a row that is not archived. A reason that is given keeps
-- its length check (`specimen_archived_reason_check`). The previous app version always sends a reason and keeps working
-- (expand only; US-DEV-07).
set lock_timeout = '5s';
set statement_timeout = '1min';

-- The check is replaced in the same transaction by a weaker one, so no client loses a guarantee it relies on.
-- squawk-ignore ban-drop-constraint
alter table public.specimen drop constraint specimen_archive_together;
alter table public.specimen add constraint specimen_archive_together check (
    (status = 'archived' and archived_at is not null)
    or (status <> 'archived' and archived_at is null and archived_reason is null)
) not valid;
-- One short transaction: the table of the specimens is small (one row per plant of a keeper), so the validation blocks reads for a moment only.
-- squawk-ignore constraint-missing-not-valid
alter table public.specimen validate constraint specimen_archive_together;
