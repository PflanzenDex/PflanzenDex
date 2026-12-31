-- module: care
-- US-VAR-07 (DM-VAR-04): the events a keeper logs on an own specimen of a variegated cultivar (a green reversion leaf, an
-- all-white leaf, a half-moon leaf, a cut back to a node), with a local date, an optional leaf note and an optional photo.
-- The photo column holds the name of the processed object (US-WAC-06). The history is read by US-VAR-08.

set lock_timeout = '5s';
set statement_timeout = '30s';

CREATE TABLE public.variegation_event (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    account_id uuid NOT NULL,
    specimen_id uuid NOT NULL,
    date date NOT NULL,
    type text NOT NULL,
    note text,
    photo text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT variegation_event_type_check CHECK ((type = ANY (ARRAY['reverted_green_leaf'::text, 'all_white_leaf'::text, 'half_moon_leaf'::text, 'cut_back_node'::text, 'variegated_leaf'::text]))),
    CONSTRAINT variegation_event_note_check CHECK (((char_length(note) >= 1) AND (char_length(note) <= 500))),
    CONSTRAINT variegation_event_photo_check CHECK ((photo ~ '^[a-z0-9][a-z0-9-]{0,63}\.webp$'::text))
);

ALTER TABLE ONLY public.variegation_event
    ADD CONSTRAINT variegation_event_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.variegation_event
    ADD CONSTRAINT variegation_event_account_id_fkey FOREIGN KEY (account_id) REFERENCES public.account(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.variegation_event
    ADD CONSTRAINT variegation_event_specimen FOREIGN KEY (account_id, specimen_id) REFERENCES public.specimen(account_id, id) ON DELETE CASCADE;

CREATE INDEX variegation_event_specimen_date ON public.variegation_event (account_id, specimen_id, date DESC, created_at DESC);

SELECT public.tenant_protection('public.variegation_event');
