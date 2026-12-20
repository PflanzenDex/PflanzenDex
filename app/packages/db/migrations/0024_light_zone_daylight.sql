-- module: light
-- US-LIC-06 (issue 3003, owner decision Q-103): a light zone can be marked as daylight ("Tageslicht reicht"). A daylight zone
-- raises no lamp need. The mark is a yes or no, never empty: every zone that exists is no daylight zone until the keeper says so.
--
-- Expand step (US-DEV-07): the new column has a default and is not null, so the previous app version, which neither reads nor
-- writes it, keeps working: its inserts take the default, its updates leave the column alone. The table keeps its row security
-- and its grants (a column needs none of its own). Postgres 11 and later add a column with a constant default without a rewrite
-- of the table, so the lock is short.
set lock_timeout = '5s';
set statement_timeout = '30s';

alter table public.light_zone add column if not exists daylight boolean not null default false;
