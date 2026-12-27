-- module: catalog
-- US-BES-12, FR-BES-20, E-25 (decided 2026-12-27, ADR 0026; issue 3327): the GBIF Backbone is published as CC BY 4.0, not
-- CC0. The fill recorded CC0-1.0 for every GBIF value, so the rows already written carry the wrong licence. This corrects
-- exactly those rows: the GBIF source snapshots and the GBIF field provenance. Wikidata (CC0), Wikipedia (CC BY-SA),
-- operator entries (source null) and every other licence stay as they are. Data only (no DDL): the previous app version
-- reads the same columns, and the licence check constraints already allow CC-BY-4.0.
set lock_timeout = '5s';
set statement_timeout = '2min';

update public.catalog_source_snapshot
   set license = 'CC-BY-4.0'
 where source = 'gbif' and license = 'CC0-1.0';

update public.catalog_field_provenance
   set license = 'CC-BY-4.0'
 where source = 'gbif' and license = 'CC0-1.0';
