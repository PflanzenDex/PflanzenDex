-- module: pokedex
-- US-POK-13, issue 2406: the collector card carries the GBIF species key of the exact species match, so that the section
-- "Quellen" can link the species page of GBIF (https://www.gbif.org/species/<key>) and never the raw answer of the interface.
-- The key is public catalog data, the same for every account (P-05); the taxonomy build writes it with the rarity in nature.
-- (1) The column `nature_gbif_key`: `NULL` = no key (no exact match, or a row of an older build).
-- (2) Rows of an older build: the key is taken from the two addresses that build stored, but only where they are exactly
--     the address that `sourceUrl` makes for the key (`/species/<key>/iucnRedListCategory` and
--     `/occurrence/count?taxonKey=<key>` on api.gbif.org) and agree. Both were built from the one key of the exact match, so
--     nothing is guessed (P-08); any other row stays `NULL` until the next build, never parsed further.
-- Expand only (US-DEV-07): one nullable column and one update of it; no column is dropped, the previous app version
-- ignores the column and its insert leaves it `NULL`.
set lock_timeout = '5s';
set statement_timeout = '1min';

ALTER TABLE public.taxon ADD COLUMN IF NOT EXISTS nature_gbif_key bigint;

-- The key is a positive GBIF key and only a resolved row has one.
ALTER TABLE public.taxon ADD CONSTRAINT taxon_nature_gbif_key_check
    CHECK (nature_gbif_key IS NULL OR (status = 'resolved' AND nature_gbif_key > 0)) NOT VALID;
-- The taxonomy tree holds a few hundred rows, so the validation scan under its lock stays short.
-- squawk-ignore constraint-missing-not-valid
ALTER TABLE public.taxon VALIDATE CONSTRAINT taxon_nature_gbif_key_check;

UPDATE public.taxon AS t
   SET nature_gbif_key = k.key
  FROM (
    SELECT latin_name, min(key) AS key
      FROM (
        SELECT latin_name,
               substring(provenance -> 'iucn' ->> 'url'
                 FROM '^https://api\.gbif\.org/v1/species/([1-9][0-9]{0,17})/iucnRedListCategory$')::bigint AS key
          FROM public.taxon
        UNION ALL
        SELECT latin_name,
               substring(provenance -> 'occurrences' ->> 'url'
                 FROM '^https://api\.gbif\.org/v1/occurrence/count\?taxonKey=([1-9][0-9]{0,17})$')::bigint AS key
          FROM public.taxon
      ) AS found
     WHERE key IS NOT NULL
     GROUP BY latin_name
    HAVING count(DISTINCT key) = 1
  ) AS k
 WHERE t.latin_name = k.latin_name
   AND t.status = 'resolved'
   AND t.nature_gbif_key IS NULL;
