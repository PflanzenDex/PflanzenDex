-- module: swap
-- US-SOZ-12 (issue 3015): at most one swap push per giver, requester and local day of the giver. The day of the last push
-- to a requester is kept per giver and requester, one row per pair, upserted by each push. The cap of core
-- `monitoring/swap/swap-notice-cap.ts` reads it: a requester pushed today gets no second push today, and her requests are
-- settled in app. The row cannot sit on the giver's swap row: a withdrawn or answered request deletes that row, and the cap
-- must hold when the requester asks again. The row holds two account ids and a day, no text (P-05); it goes with either
-- account (cascade, US-ACC-04).
--
-- Expand only (US-DEV-07): a new table with its own row security and grants. The previous app version never reads or
-- writes it, so it keeps working.
set lock_timeout = '5s';
set statement_timeout = '30s';

CREATE TABLE public.swap_notice_push (
    account_id uuid NOT NULL,
    other_id uuid NOT NULL,
    pushed_on date NOT NULL
);

ALTER TABLE ONLY public.swap_notice_push
    ADD CONSTRAINT swap_notice_push_pkey PRIMARY KEY (account_id, other_id);
ALTER TABLE ONLY public.swap_notice_push
    ADD CONSTRAINT swap_notice_push_account_id_fkey FOREIGN KEY (account_id) REFERENCES public.account(id) ON DELETE CASCADE;
ALTER TABLE ONLY public.swap_notice_push
    ADD CONSTRAINT swap_notice_push_other_id_fkey FOREIGN KEY (other_id) REFERENCES public.account(id) ON DELETE CASCADE;

-- The requester's foreign key cascades on her erasure; the table is new and empty, so the index needs no concurrent build.
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX swap_notice_push_other_id_idx ON public.swap_notice_push (other_id);

SELECT public.tenant_protection('public.swap_notice_push');
