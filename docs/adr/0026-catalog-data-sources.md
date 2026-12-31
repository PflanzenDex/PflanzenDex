# 0026 · Data sources of the species catalog

- **Status:** accepted by the project owner on 2026-12-27 (issue #612); item 7 decided by the owner on 2026-12-31 (issue 3439)
- **Decision record:** E-25 in `docs/specs/product/16-releases-and-decisions.md`
- **Refs:** US-BES-12, US-VAR-01, FR-BES-17, FR-BES-20, FR-BES-28, FR-BES-29, DM-BES-05, DM-BES-06, US-POK-03, issues #3325, #3326 and #3439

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
7. **Cited sources of cultivar entries (decided by the owner on 2026-12-31, issue 3439).** A cultivar entry (a named cultivar such as Dracaena fragrans 'Massangeana') may also cite six kinds of source: a plant patent, a cultivar register, a botanic garden, a university extension, a plant society and a trade listing (`shop`). Item 6 does not apply to them; these limits do:
   - Only cultivar entries. Species entries and care entries keep items 1 to 3.
   - A trade listing proves only that a trade name is in use. It is cited for trade names only, never for facts.
   - The stored content is short: names and a few facts, each with its link and the day it was read. No text and no pictures of the source are stored.
   - The license of these sources is `facts-only`. The seed check enforces it, and a host list per kind; a kind without a host list is refused until the owner adds one.
   - The limits are the project's decision, not a legal opinion. A source that needs more than these limits is an owner decision again.

## Consequences

- The app shows the credit with each value (FR-BES-20).
- Under item 7 a trade name keeps the source that states it, with its link and day (FR-BES-29, DM-BES-06).
- **Accepted risk:** until the opening the app uses four sources whose terms are not cleared up.
- The code records CC0 for the GBIF Backbone. The published license is CC BY 4.0, so the code needs a correction.
- Own copies of images stay open.
