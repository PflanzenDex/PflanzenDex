-- module: catalog
-- FR-BES-28, FR-BES-29, DM-BES-06, US-VAR-01 (issue 3439, ADR 0026): the cited sources of cultivar entries. Six kinds join
-- the three E-25 sources of the provenance (patent, register, garden, university, society, shop), and a trade name keeps
-- the source that states it: its link and its day on the name row. Expand only (US-DEV-07): one check widened, one check added and four
-- nullable columns added, nothing removed. The previous app version writes neither the new kinds nor the new columns and
-- reads neither, so it keeps working.
set lock_timeout = '5s';
set statement_timeout = '2min';

-- 1. The provenance source (DM-BES-06): the six cited kinds join gbif, wikidata and wikipedia.
-- The check is replaced in the same transaction by a wider one (the three old values stay allowed), so no guarantee is lost.
-- squawk-ignore ban-drop-constraint
alter table public.catalog_field_provenance drop constraint catalog_field_provenance_source_check;
alter table public.catalog_field_provenance add constraint catalog_field_provenance_source_check
  check (source = any (array['gbif'::text, 'wikidata'::text, 'wikipedia'::text, 'patent'::text, 'register'::text,
    'garden'::text, 'university'::text, 'society'::text, 'shop'::text])) not valid;
-- The check holds for every existing row (all of them have one of the three old values); the validation scan is short.
-- squawk-ignore constraint-missing-not-valid
alter table public.catalog_field_provenance validate constraint catalog_field_provenance_source_check;

-- 2. The source of a trade name (FR-BES-29): the name row takes the link, license and day of the source that states it.
-- The columns are new and empty, so they are added without a default. All four are set or none is; only a trade name has
-- one, and the source list and the link and license checks are those of the provenance (DM-BES-06).
alter table public.species_name add column source text;
alter table public.species_name add column link text;
alter table public.species_name add column license text;
alter table public.species_name add column retrieved_on date;
alter table public.species_name add constraint species_name_citation_check check (
  (source is null and link is null and license is null and retrieved_on is null)
  or (field = 'trade' and source is not null and link is not null and license is not null and retrieved_on is not null
      and source = any (array['gbif'::text, 'wikidata'::text, 'wikipedia'::text, 'patent'::text, 'register'::text,
        'garden'::text, 'university'::text, 'society'::text, 'shop'::text])
      and link ~ '^https://[^/?#@]+' and char_length(link) <= 2000
      and char_length(license) between 1 and 40)
) not valid;
-- The check holds for every existing row (no row has a citation yet); the validation scan is short.
-- squawk-ignore constraint-missing-not-valid
alter table public.species_name validate constraint species_name_citation_check;
