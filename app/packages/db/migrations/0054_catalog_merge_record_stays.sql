-- module: catalog
-- US-VAR-03, US-ACC-04 (issue 1344, security review 2026-12-31): the record of a merge outlives the remaining entry. When
-- that entry was taken back and its proposer erased, the record went with it (on delete cascade), and the entry that the
-- merge had closed looked like a proposal that nobody else can point at. Erasing its proposer then ran into the care
-- profile another keeper still holds there, and the erasure job went dead (P-10). Now the record stays and only forgets
-- where it led: `erase_catalog_contributions` keeps the closed entry, writes on it stay refused (`species_is_merged`),
-- and its address leads nowhere. Expand only (US-DEV-07): a column loses `not null`. The table is new in 0048.
set lock_timeout = '5s';
set statement_timeout = '1min';

-- The table is new in 0048 of the same release: no released app reads the column, so none can meet a null.
-- squawk-ignore ban-drop-not-null
alter table public.catalog_merge alter column into_species_id drop not null;
-- The foreign key is replaced by one on the same column with ON DELETE SET NULL, in this transaction.
-- squawk-ignore ban-drop-constraint, dropping-foreign-key-constraint
alter table public.catalog_merge drop constraint catalog_merge_into_species_id_fkey;
alter table public.catalog_merge add constraint catalog_merge_into_species_id_fkey foreign key (into_species_id)
  references public.species (id) on delete set null not valid;
-- The table is new in 0048 of the same release, so there is next to nothing to scan.
-- squawk-ignore constraint-missing-not-valid
alter table public.catalog_merge validate constraint catalog_merge_into_species_id_fkey;
