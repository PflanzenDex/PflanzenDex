-- module: care
-- US-WAC-08 (issue 3022, follow-up of PR 3019): a deleted measurement stays as a row of this table until the purge job runs
-- after the undo window. `measurement.restore` takes the row back with its photo name and its first-created time from here,
-- so the client never names a photo object and a restored measurement keeps its place in the day (created_at). The purge
-- drops the row and the photo object together. Until then the photo object is kept (P-10: nothing disappears silently).
--
-- Expand only (US-DEV-07): a new table with its own row security and grants. The previous app version does not read or write
-- it, so it keeps working. The photo name check is the one of `measurement`.
set lock_timeout = '5s';
set statement_timeout = '30s';

CREATE TABLE public.measurement_deleted (
    id uuid NOT NULL,
    account_id uuid NOT NULL,
    specimen_id uuid NOT NULL,
    created_at timestamp with time zone NOT NULL,
    photo text,
    deleted_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT measurement_deleted_photo_check CHECK ((photo ~ '^[a-z0-9][a-z0-9-]{0,63}\.webp$'::text))
);

ALTER TABLE ONLY public.measurement_deleted
    ADD CONSTRAINT measurement_deleted_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.measurement_deleted
    ADD CONSTRAINT measurement_deleted_account_id_fkey FOREIGN KEY (account_id) REFERENCES public.account(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.measurement_deleted
    ADD CONSTRAINT measurement_deleted_specimen FOREIGN KEY (account_id, specimen_id) REFERENCES public.specimen(account_id, id) ON DELETE CASCADE;

-- Covers the tenant column and the composite foreign key (its leading column is account_id).
CREATE INDEX measurement_deleted_account_specimen_idx ON public.measurement_deleted (account_id, specimen_id);

SELECT public.tenant_protection('public.measurement_deleted');
