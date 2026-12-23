-- module: wishlist
-- US-ENT-12, DM-ENT-02 (issue 2067 part 2): a "Später" (Later) on a Discover suggestion puts the species off. One record per
-- account and species keeps how often it was put off and the moment of the last "Später"; the stack reads it to bring the
-- species back once the keeper has decided others since. It holds no wish: a put-off species has no wishlist row until a
-- Yes gives it one. The record is private to the account (P-05) and goes with the account (cascade, US-ACC-04).
--
-- Expand only (US-DEV-07): a new table with its own row security and grants. The previous app version does not read or
-- write it, so it keeps working.
set lock_timeout = '5s';
set statement_timeout = '30s';

CREATE TABLE public.discover_postponement (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    account_id uuid NOT NULL,
    name text NOT NULL,
    name_key text NOT NULL,
    times bigint DEFAULT 1 NOT NULL,
    postponed_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT discover_postponement_name_check CHECK (((char_length(name) >= 1) AND (char_length(name) <= 200))),
    CONSTRAINT discover_postponement_times_check CHECK ((times >= 1))
);

ALTER TABLE ONLY public.discover_postponement
    ADD CONSTRAINT discover_postponement_pkey PRIMARY KEY (id);
ALTER TABLE ONLY public.discover_postponement
    ADD CONSTRAINT discover_postponement_account_id_fkey FOREIGN KEY (account_id) REFERENCES public.account(id) ON DELETE CASCADE;

-- One record per species and account: the upsert of `postpone` counts it up. Its leading column is account_id, so it also
-- covers the foreign key.
ALTER TABLE ONLY public.discover_postponement
    ADD CONSTRAINT discover_postponement_account_name_key UNIQUE (account_id, name_key);

SELECT public.tenant_protection('public.discover_postponement');
