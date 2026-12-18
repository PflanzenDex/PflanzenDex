-- module: catalog
-- US-BES-12, FR-BES-28, FR-BES-29, DM-BES-01, DM-BES-06, DM-BES-11, DM-VAR-01 (issue 2967): versioned catalog seeds, the
-- identity of a catalog entry (kind, species link, GBIF key) and the trade names of a cultivar.
-- Expand only (US-DEV-07): new columns the previous app version never sets, checks and one field list widened, one new
-- index and a table that the application role cannot read. The previous version keeps working: it inserts species
-- without the new columns and reads only the columns it knows.
set lock_timeout = '5s';
set statement_timeout = '2min';

-- 1. Entry kind (DM-BES-01). A generated column, so no writer sets it and a cultivar cannot disagree with its `cultivar`.
-- The rewrite of the table is short: the species catalog is one row per approved species, a few thousand at most.
-- squawk-ignore adding-field-with-default
alter table public.species add column entry_kind text generated always as (case when cultivar is null then 'species' else 'cultivar' end) stored;

-- 2. The species of a cultivar (DM-VAR-01, FR-BES-29 rule 6). Only the seed runner sets it. Proposals of the previous
--    version have none and stay as they are: the checks below are only about the rows that set it.
alter table public.species add column parent_species_id uuid;
alter table public.species add constraint species_parent_species_id_fkey
  foreign key (parent_species_id) references public.species (id) not valid;
-- The new column is null in every existing row, so the validation scan under the lock stays short.
-- squawk-ignore constraint-missing-not-valid
alter table public.species validate constraint species_parent_species_id_fkey;
alter table public.species add constraint species_parent_kind_check
  check (parent_species_id is null or entry_kind = 'cultivar') not valid;
-- Every existing row has a null parent, so the check holds before the validation scan; the scan is short (see above).
-- squawk-ignore constraint-missing-not-valid
alter table public.species validate constraint species_parent_kind_check;
-- The column is new and holds no value before this migration: no concurrent build needed. Not partial: the foreign key
-- check (db-indexes gate) counts only a full index as covering.
-- squawk-ignore require-concurrent-index-creation
create index species_parent_species_id_idx on public.species (parent_species_id);

-- 3. The GBIF usage key of the accepted name (DM-BES-01). A species has one key; a second seed row with the same key becomes
--    a synonym of the first (FR-BES-29). A cultivar takes the key of its species, so it has none of its own.
alter table public.species add column gbif_accepted_key bigint;
alter table public.species add constraint species_gbif_accepted_key_check
  check (gbif_accepted_key is null or (gbif_accepted_key > 0 and entry_kind = 'species')) not valid;
-- Every existing row has a null key, so the check holds before the validation scan; the scan is short (see above).
-- squawk-ignore constraint-missing-not-valid
alter table public.species validate constraint species_gbif_accepted_key_check;
-- The column is new and holds no value before this migration: no concurrent build needed.
-- squawk-ignore require-concurrent-index-creation
create unique index species_gbif_accepted_key_idx on public.species (gbif_accepted_key) where gbif_accepted_key is not null;

-- 4. Trade names (DM-VAR-01 Aliases) are a field of the name table, next to latin, german, english and synonym. One trade
--    name belongs to one entry: the unique index makes a second entry with the same trade name fail.
-- The check is replaced in the same transaction by a wider one (the four old values stay allowed), so no guarantee is lost.
-- squawk-ignore ban-drop-constraint
alter table public.species_name drop constraint species_name_field_check;
alter table public.species_name add constraint species_name_field_check
  check (field = any (array['latin'::text, 'german'::text, 'english'::text, 'synonym'::text, 'trade'::text])) not valid;
-- The check holds for every existing row (no row has the new value yet); the validation scan under the lock is short.
-- squawk-ignore constraint-missing-not-valid
alter table public.species_name validate constraint species_name_field_check;
-- No trade name exists before this migration, so the index is built over no matching row: no concurrent build needed.
-- squawk-ignore require-concurrent-index-creation
create unique index species_name_trade_norm_idx on public.species_name (norm) where field = 'trade';

-- 5. The provenance fields of a seed value (DM-BES-06): one row per value with origin `source`, its link, license and day.
-- The check is replaced in the same transaction by a wider one (the three old values stay allowed), so no guarantee is lost.
-- squawk-ignore ban-drop-constraint
alter table public.catalog_field_provenance drop constraint catalog_field_provenance_field_check;
alter table public.catalog_field_provenance add constraint catalog_field_provenance_field_check
  check (field = any (array['family_latin'::text, 'german_name'::text, 'botanical_story'::text, 'latin_name'::text,
    'english_name'::text, 'family_german'::text, 'gbif_accepted_key'::text, 'synonyms'::text, 'trade_names'::text])) not valid;
-- The check holds for every existing row (the three old values); the validation scan under the lock is short.
-- squawk-ignore constraint-missing-not-valid
alter table public.catalog_field_provenance validate constraint catalog_field_provenance_field_check;

-- 6. The applied seed files (DM-BES-11). Shared by the installation, no account: the seed runner (owner rights) is the only
--    writer and reader, so the application role gets no rights on it, as on `account_role`.
create table public.catalog_seed_history (
    name text not null,
    checksum text not null,
    applied_at timestamp with time zone default now() not null,
    constraint catalog_seed_history_pkey primary key (name),
    constraint catalog_seed_history_name_check check (name ~ '^V[0-9]{3}__[a-z0-9]+(-[a-z0-9]+)*\.json$' and char_length(name) <= 120),
    constraint catalog_seed_history_checksum_check check (checksum ~ '^[0-9a-f]{64}$')
);
revoke all on public.catalog_seed_history from pflanzendex_app;
