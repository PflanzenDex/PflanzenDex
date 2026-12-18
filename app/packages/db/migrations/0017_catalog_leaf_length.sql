-- module: catalog
-- FR-BES-22 (US-KI-14 slice 1, gap 5 of docs/records/analysis/2026-11-02-mcp-gap-matrix.md): the leaf length is a growth
-- measure of a species next to height, rosette diameter and shoot length. The check of `species.growth_measure` takes the
-- fourth value; no row changes and every value stored so far stays valid.
-- Expand only (US-DEV-07): the previous app version never writes `leaf_length`, and the widened check accepts every row
-- it wrote.
set lock_timeout = '5s';
set statement_timeout = '1min';

-- A check cannot be widened in place: the old one goes and the wider one comes back in the same transaction, so no row is
-- ever unchecked and no client loses a value it could store before.
-- squawk-ignore ban-drop-constraint
ALTER TABLE public.species DROP CONSTRAINT species_growth_measure_check;
ALTER TABLE public.species ADD CONSTRAINT species_growth_measure_check
    CHECK (growth_measure = ANY (ARRAY['height'::text, 'rosette_diameter'::text, 'shoot_length'::text, 'leaf_length'::text])) NOT VALID;
-- The catalog holds a few hundred rows, so the validation scan under its lock stays short.
-- squawk-ignore constraint-missing-not-valid
ALTER TABLE public.species VALIDATE CONSTRAINT species_growth_measure_check;
