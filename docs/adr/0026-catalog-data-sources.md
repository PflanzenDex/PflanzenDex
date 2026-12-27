# 0026 · Data sources of the species catalog

- **Status:** accepted by the project owner on 2026-12-27 (issue #612)
- **Decision record:** E-25 in `docs/specs/product/16-releases-and-decisions.md`
- **Refs:** US-BES-12, FR-BES-17, FR-BES-20, DM-BES-05, US-POK-03, issues #3325 and #3326

## Context

Open sources fill the shared catalog. The source list was an assumption. The app stores the values, so the terms of a source must allow storing and commercial use. A check of the published terms on 2026-12-27 found clear terms for Wikidata (CC0), Wikipedia text (CC BY-SA 4.0) and the GBIF Backbone (CC BY 4.0). Commons states the license per file. The check is a reading of published terms, not legal advice.

The check found no clear terms for four other sources: Open Tree of Life, the IUCN category, the GBIF occurrence count and Open Plantbook.

## Decision

1. The sources are GBIF, Wikipedia (with Commons) and Wikidata. The owner accepts their credit and share-alike duties, for Wikipedia text too.
2. Allowed image licenses are public domain, CC0, CC BY and CC BY-SA.
3. Open Tree of Life (lineage), the IUCN category and the GBIF occurrence count stay in use for now. Open Plantbook may be fetched for the test environment (#3326).
4. The owner clears up the terms of these four before the opening (stage 2). What is still unclear then is replaced or removed (#3325).
5. Trefle, Permapeople and Perenual are not used. There are no paid plans.
6. Any other source needs terms that clearly allow storing and commercial use. The terms are checked and dated before use. Without such a source a value stays "unbekannt" (P-08).

## Consequences

- The app shows the credit with each value (FR-BES-20).
- **Accepted risk:** until the opening the app uses four sources whose terms are not cleared up.
- The code records CC0 for the GBIF Backbone. The published license is CC BY 4.0, so the code needs a correction.
- Own copies of images stay open.
