-- module: catalog
-- FR-BES-30, DM-BES-06, DM-BES-11 (issue 2984): care seeds fill four care values of existing entries (difficulty, watering
-- hint, substrate, dormancy), each with its provenance row. Expand only (US-DEV-07): two checks widened, nothing removed.
-- The previous app version never writes a care seed and reads neither check, so it keeps working.
set lock_timeout = '5s';
set statement_timeout = '2min';

-- 1. The applied care files share the history table with the V seeds (DM-BES-11): the name check accepts the C series.
-- The check is replaced in the same transaction by a wider one (every V name stays allowed), so no guarantee is lost.
-- squawk-ignore ban-drop-constraint
alter table public.catalog_seed_history drop constraint catalog_seed_history_name_check;
alter table public.catalog_seed_history add constraint catalog_seed_history_name_check
  check (name ~ '^[VC][0-9]{3}__[a-z0-9]+(-[a-z0-9]+)*\.json$' and char_length(name) <= 120) not valid;
-- The check holds for every existing row (all of them are V names); the validation scan under the lock is short.
-- squawk-ignore constraint-missing-not-valid
alter table public.catalog_seed_history validate constraint catalog_seed_history_name_check;

-- 2. The provenance fields of a care value (DM-BES-06): one row per value that a care seed sets, with origin `source`.
-- The check is replaced in the same transaction by a wider one (the nine old values stay allowed), so no guarantee is lost.
-- squawk-ignore ban-drop-constraint
alter table public.catalog_field_provenance drop constraint catalog_field_provenance_field_check;
alter table public.catalog_field_provenance add constraint catalog_field_provenance_field_check
  check (field = any (array['family_latin'::text, 'german_name'::text, 'botanical_story'::text, 'latin_name'::text,
    'english_name'::text, 'family_german'::text, 'gbif_accepted_key'::text, 'synonyms'::text, 'trade_names'::text,
    'difficulty'::text, 'watering_hint'::text, 'substrate'::text, 'dormancy'::text])) not valid;
-- The check holds for every existing row (all of them have one of the nine old values); the validation scan is short.
-- squawk-ignore constraint-missing-not-valid
alter table public.catalog_field_provenance validate constraint catalog_field_provenance_field_check;
