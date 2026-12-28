# 08 – Epic POK: Plant Pokédex

Goal: collecting is fun and draws the eye to new species. The collection unit is the **species** (order → family → genus → species). The card always shows name and text (for targeted keeping an eye out, no masking); caught is colored with the own photo.

Prototype reference: epic POK (`../prototype/07-pokedex.md`), the most mature in the prototype (66 + 73 tests). The logic (cards, milestones, rank, search) is a candidate for reuse, ported to TypeScript in `core` (E-01). The taxonomy build is a TypeScript job (owner decision 2026-11-05); the prototype's Python build script is only a reference.

Note: in the prototype the stories POK-04 (hook) and POK-05 (robustness) were part of the build. They are absorbed into US-POK-03 here.

Note (US-QS-14): the Pokédex is shown as the view "Arten" of the destination "Sammlung", next to the views "Pflanzen" of the collection epic (BES) and "Wunschliste" of the wishlist epic (WUN); the action "to the wishlist" of a missing species (US-POK-09) opens the wishlist view.

## User stories

### US-POK-01 · See collector cards for species · 🟨 (prototype ✅)

Acceptance criteria:

- Card: number `#NNN` (consecutive in tree order), species name, short German name (addition in parentheses cut off, full name as tooltip), short text, "Genus: N species", difficulty (★☆☆ … ★★★), light zone.
- **Caught:** colored; photo = latest measurement photo of an active specimen, otherwise Wikipedia image; chip "caught DD.MM.YYYY" (or "≈ …" or "date unknown"); "N specimens" only for N > 1.
- **Missing:** name, German name and short text **visible**; picture on the front = family silhouette; chip "not caught yet".
  - Given a species that I have not caught, when I see the front of its card, then it shows the drawn silhouette of its family in a muted tone instead of a photo, and the badge says "noch nicht gefangen".
  - Given an uncaught card with a Wikipedia image, when I open its card page, then the page shows the image in colour with its credit directly under it.
  - Given an uncaught card without a Wikipedia image, when I open its card page, then the page shows no picture and no credit.
- **Without image:** the family silhouette takes the place of the picture.
  - Given a caught card without a picture, or with a picture that fails to load, when I see its front, then it shows the silhouette of its family.
  - Given a species whose family is unknown or has no motif of its own, when its card shows a silhouette, then the motif is the sprout.
- Given a card with a silhouette, when assistive technology reads it, then it skips the silhouette as decoration; the name and the state are in words.
- If the short text is missing: "No description available."
- Species-poor (genus ≤ 10 <!-- const: SPECIES_POOR_MAX --> species according to GBIF): badge "Species-poor"; caught species-poor species with a rarity frame.
- Source link on every card with an image source (CC BY-SA): the picture credit stays directly under the picture, and only the sources of the text and the rarity values go into the section "Quellen" of the card page (US-QS-15).
- Given the catalog changes, when I next open the collector cards, then I see the new catalog (FR-POK-13).
- Given two keepers with different plants, then each sees only their own caught state, although the catalog part is shared (P-04, FR-POK-13).
- Given the page "Sammlerkarten" (`/collection/cards`), then the cards are a grid of small tiles in catalog order (owner Q-92): each tile shows the picture or the family silhouette, the number (`#042`) and the name (the German name with the scientific one in italics below it, SG-TYPE-08), and an uncaught one also says "noch nicht gefangen" and keeps its uncaught look. A tile is one link, at least 44 px, that pushes the card page. The grid loads more at its end and is never cut into pages, and pictures load lazily (US-QS-15). The old address `?sheet=cards` leads to the page (replace). Built (issue 1855).
- Given the card page (`/collection/card/<species>`), then it shows the whole card, with no "Mehr" (issue 1855): the front (the picture in the 4:3 box at full width, the name, the light zone "Lichtzone 3" and the difficulty "★★☆ Mittel" as its two facts, the number with the catch in one badge "#042 · gefangen 12.03.2026" or "#042 · noch nicht gefangen", neutral for both states) and the details (the short text, the facts as one group of label and value rows under "Merkmale": "Gattung", "Gefährdung in der Natur", "Fundmeldungen in der Natur", "In PflanzenDéx", and "Pflanzen" above one plant, each fact once (light zone and difficulty stand on the front only), an unknown value "unbekannt" and no line that asks to add it, because the keeper cannot add these facts from the card (US-QS-24, owner decision 2026-12-23), and the section "Quellen"). The bar holds "Vorherige Karte" and "Nächste Karte" in catalog order, inactive at the ends; a swipe is a shortcut for them (SG-TOUCH-03) that ignores the mouse and the screen edges. Both replace the history entry, so one Back returns to the grid at the same place, with the focus on the tile of the card open last (SG-NAV-04, SG-NAV-05). From 1024 px the card page stands beside the grid. Built (issue 1855).

Status 🟨: the cards of the taxonomy tree work (`GET /pokedex/cards`, caught derived live from the specimens, missing cards, species-poor badge and rarity frame, Wikipedia image as a link only, P-05; family silhouettes on uncaught cards and on cards without a picture, FR-POK-10). Missing: the latest measurement photo of an active specimen (WAC-05, storage TE-05; the Wikipedia image link or the family silhouette is shown); caught species that are not in the tree are not shown as cards (FR-POK-04 hints).

Owner decision 2026-12-14 (issue 2443): the family silhouette replaces the grey photo of an uncaught card; the decision replaces the owner answer Q-91.

Family silhouettes (FR-POK-10), mapping (confirmed by the owner 2026-12-23). They are a one-colour set of their own, not the empty-state drawings of US-QS-31 (SG-ILLU-01).

| Motif        | Families                                                                                                                                             |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cactus       | Cactaceae                                                                                                                                            |
| Arum         | Araceae                                                                                                                                              |
| Tendril leaf | Vitaceae, Passifloraceae, Convolvulaceae                                                                                                             |
| Orchid       | Orchidaceae                                                                                                                                          |
| Rosette      | Crassulaceae, Asphodelaceae                                                                                                                          |
| Bulb flower  | Amaryllidaceae, Liliaceae                                                                                                                            |
| Sword leaves | Asparagaceae, Iridaceae                                                                                                                              |
| Palm         | Arecaceae                                                                                                                                            |
| Fern         | Aspleniaceae, Blechnaceae, Cyatheaceae, Davalliaceae, Dicksoniaceae, Dryopteridaceae, Lomariopsidaceae, Nephrolepidaceae, Polypodiaceae, Pteridaceae |
| Bromeliad    | Bromeliaceae                                                                                                                                         |
| Sprout       | every other family and an unknown family                                                                                                             |

### US-POK-02 · Maintain the catalog · 🟨 (prototype ✅)

As an **operator** I want to maintain the species catalog in one place; as a **plant keeper** to propose species.

Acceptance criteria:

- A catalog entry has `Name` (genus + epithet), `German`, `Difficulty` (1–3), `Light_Zone` (2–4), optional `Note`. Required fields are validated. Difficulty and light zone may be "unbekannt" when no source gives them; they are never filled with a starting value (P-08, DM-BES-01, #1003). A care seed fills an unknown difficulty only from an explicit statement of an open source, and never fills the light zone (FR-BES-30, owner decision 2026-12-18, issue 2984).
- Names are normalized (`ficus BENJAMINA` → `Ficus benjamina`), duplicates are dropped, invalid ratings trigger a warning, a hybrid sign (`x`, `×`, `+`) or an addition (`var.`, `subsp.`, `ssp.`, `f.`, `cv.`) is refused in a catalog name (these belong to the specimen, US-POK-06), while a cultivar in quotation marks (`Ficus elastica 'Robusta'`) is accepted (DM-BES-01) and shown as a chip (US-POK-06); it does not change the species assignment of the Pokédex.
- The catalog grows in batches (target size 600+ species; collector genera with 10–20 species, otherwise 1–3 per genus); each batch is proofread and usable without a "finished" catalog (prototype 🟡: 215 species).
- User proposals (US-BES-01) land in the operator's review list (US-BES-10) and count only after approval.

Status 🟨: the entry fields with limits (difficulty 1–3, light level 2–4), the normalization (`ficus BENJAMINA` → `Ficus benjamina`), the duplicate check (name and synonyms) and the proposal path into the review list (US-BES-01, US-BES-10; a proposal counts only after approval) work. A hybrid sign (`x`, `X`, `×`, `+`) or an addition (`var.`, `subsp.`, `ssp.`, `f.`, `cv.`) is refused on the Latin name with the codes `catalog.name_hybrid` and `catalog.name_addition`; a cultivar in quotation marks stays accepted (owner decision 2026-10-07). Missing: the growth to 600+ species in proofread batches (TE-12, data work, not part of this story) and an operator path to change an approved entry.

### US-POK-03 · Build taxonomy and enrichment automatically · 🟨 (prototype ✅)

As the **system** I want to generate the tree, including Wikipedia data and genus species count, from the catalog.

Acceptance criteria:

- Resolution per species via OpenTree TNRS (land plants, rank species; synonym hits filtered) to order, family, genus.
- Enrichment: Wikidata (rank species) → Wikipedia summary (de; fallback en, text and image then English). Short text at most 2 sentences and 240 characters at a sentence boundary. GBIF species count per genus once (0 = unknown).
- Every species that cannot be resolved is in an error list with a reason, never silently dropped. Renamed genera (_Sansevieria_ → _Dracaena_) are kept under the current name.
- When the catalog changes, the build runs automatically in the background; without a change nothing runs.
- Robust: on a network failure the previous good tree is kept (atomic replacement); individual errors are reported, not cached; "no article/GBIF hit" is cached as a result; requests are throttled and repeated on 429/5xx (at most 5×, backoff ≤ 60 s).
- Idempotent: same inputs and caches yield identical output.
- The operator sees a warning when catalog and tree differ in the names.
- Picture with source and license (issue 2979): a picture that the card shows comes with the file page on Wikimedia Commons, its license and its author. The species profile shows the picture with this credit too. The licenses are the rule of the wish image (US-WUN-04): public domain, CC0, and every CC BY and CC BY-SA version, never NC or ND. A picture under another or an unknown license is not stored; the species then keeps the picture of the taxonomy build with its Wikipedia credit, or else the family icon. The backfill asks for the species without a stored picture, one request at a time, and a species that fails is logged and skipped. A second run changes nothing. The command writes only after the operator confirms the database name (dry run is the default). The job takes 25 species per run (starting value, assumption) and orders a run for the rest, so one pass reaches every species. A stored picture wins over the picture of the taxonomy build, and it stays when the build replaces the tree.

Status 🟨: the build job (`pokedex.build_taxonomy`) resolves lineage (OpenTree, land plants, rank species; a synonym hit such as _Sansevieria_ → _Dracaena_ is kept under the current name, approximate hits are errors), takes the Wikipedia summary (de, else en) only when Wikidata confirms rank species, shortens the text to 2 sentences and 240 characters at a sentence boundary (a longer first sentence leaves the text unknown), reads the GBIF species count per genus once (0 = unknown) and replaces the table `taxon` in one transaction; unresolved species are rows with a reason code (`taxonomy.*`). A source failure stops the build and keeps the previous tree (the job is retried by the queue). A name that OpenTree does not know (`taxonomy.no_match`) is looked up again under its approved catalog synonyms, and the first species hit wins; the taxon keeps the catalog name and gets OpenTree's accepted name. The job is ordered when the fingerprint of the catalog names and their synonyms differs from the stored tree. Missing: the operator warning for name differences, and the lease renewal for builds longer than 5 minutes (see `README.md` status line). The picture backfill (`pokedex.backfill_images`, switch `TAXON_IMAGES`, command `pnpm run taxon-images:backfill`, see `docs/guides/operations/release-and-rollback.md`) stores the Commons file page, the license and the author per species in `taxon_image`; the collector card, the suggestion card, the match card and the species profile (`GET /pokedex/species/:speciesId/picture`) credit it under the picture. Missing: the run on production is an owner step, and a species whose picture has no free license keeps the picture of the taxonomy build or the family icon.

### US-POK-06 · Derive ownership automatically from my plants · 🟨 (prototype ✅)

Acceptance criteria:

- Species = first two "words" of the Latin name (hybrid sign skipped, epithet lowercase): `Citrus x limon` → `Citrus limon`.
- Additions (`var.`, `subsp.`, `f.`, `'Cultivar'`) do not flow into the assignment but appear as a chip on the card (`Opuntia microdasys var. albispina` → species `Opuntia microdasys`, chip `var. albispina`).
- Caught = at least one **active** specimen of the keeper refers to the species. Archived does not count.
- If the epithet is missing (e.g. `Hippeastrum`, `Parodia sp.`), the specimen does not count as caught; the app points this out ("Identify the species, then it counts").
- Variegated cultivars are the exception: they are their own catalog entries linked to their species, and catching one also catches its species (US-VAR-01, US-VAR-02). The chip stays for other cultivars.

### US-POK-07 · Catch date and photo honest · 🟨 (prototype ✅)

Acceptance criteria:

- Catch date per species = earliest across all active and archived specimens of the keeper. Source per specimen in this order: `Caught_At` (today's local date on creation, or the date the keeper back-dated or corrected later, FR-BES-04, US-BES-11) → creation date of the specimen (display "≈") → "unknown". **Never guessed.**
- Photo = latest measurement with a photo across all specimens, otherwise Wikipedia image.
- Given the earliest catch date is marked as estimated (US-BES-02), then the Pokédex shows it with "ca." before the date. "ca." means that the keeper estimated the date; "≈" stays the sign for the creation date of the specimen. Given an exact and an estimated catch date on the same earliest day, then the exact one counts (assumption). Owner decision 2026-12-28, issue 3400; not built yet.

### US-POK-08 · Search, filter, sort · 🟨 (prototype ✅)

Acceptance criteria:

- Search (case-insensitive) across species name, German name, genus, family, order.
- Filters: All · Caught · Missing · Species-poor.
- Sorting: by family (grouped, collapsible with `n / m`), alphabetical, catch date (caught first, newest first, without date after, missing last), species count (ascending, unknown last). Except "Family" a flat grid.
- No hits: "No species found."

### US-POK-09 · View details of a species · 🟨 (prototype ✅)

Acceptance criteria:

- A tap on a species opens its species page, a pushed page of its destination (issue 1984): larger image, full German name, full short text, genus, specimen count, cultivar chips and source link. The page of a caught species starts with one flat group: "Gefangen am <date>" once, and "Deine Pflanzen" with the count and a chevron that opens the plant, or the plant list where there are several.
- Given the species page, then a fact nobody knows is a row with "unbekannt" (owner decision 2026-12-23), each fact of an outside source has its own line "Quelle: <name>" with a link (Q-94), and the story stands with its credit directly under it, only in German; the credit of a Wikipedia story names the license and links the article, "Quelle: Wikipedia (CC BY-SA)" (FR-POK-07); a story in another language is hidden and its source link stays (Q-141, issue 1985).
- Given a species that I have not caught and do not wish for, when its page is reached from the catalog, then it offers "Wunsch erfassen" (tinted) with "Pflanze anlegen" plain beside it; a wished one offers "Pflanze anlegen", a caught one "Weitere Pflanze anlegen" (Q-143, issue 1873).
- Given an old link to the sheet of a species (`?sheet=species-<name>`), when I open it, then I land on the species page; for a name I have not caught, the list says that there is no such view.
- Back and the back control lead to the list as it was, with the order, the filter and the search (issue 1984).
- Given a family with a German name, when a view names it ("Herkunft", the headings of the order "Familie", milestones, suggestion reasons, cards and search hits), then it shows the German name, else the scientific one; where both show, the scientific name stands in italics on the line below, never in brackets (issue 1985, F-0222). The headings of the order "Familie" stand in the order of the shown names.
- For Missing: actions "to the wishlist" (US-WUN, `Source: Pokédex`; counts as yes for Discover, US-ENT-05) and, if a friend has it, "Friend has it" (US-SOZ-07).

Status 🟨: the species page is implemented with the facts of the catalog, the group of the catch, cultivar chips, the source lines and the actions above. Missing: the larger image and the full short text (taxonomy build, US-POK-03), the Missing cards and their two actions (no species list of the tree, no wishlist US-WUN, no friends US-SOZ).

### US-POK-10 · Collector rank and progress · ✅ (prototype ✅)

Acceptance criteria:

- Rank by number of caught species: Seedling 0–4, Sapling from 5 <!-- const: COLLECTOR_RANKS.1.from -->, Young plant from 15 <!-- const: COLLECTOR_RANKS.2.from -->, Bloomer from 30 <!-- const: COLLECTOR_RANKS.3.from -->, Treetop from 60 <!-- const: COLLECTOR_RANKS.4.from -->, Botanist from 100 <!-- const: COLLECTOR_RANKS.5.from -->.
- Display: rank, "N / M species caught (P %)", progress bar, "N more until "<next rank>"", "k of K orders discovered" (K from the tree, not hard-coded), state of the tree.
- Given the page "Fortschritt" (`/collection/progress`, issue 1855), then it shows this display and the row "Meilensteine", and, only when a specimen does not count (US-POK-06), the section "Noch nicht gezählt" with its next step for each (owner Q-98); the old addresses `?sheet=progress` and `?sheet=uncounted` lead to the page (replace). Built.
- Given caught species that are not in the tree (own proposals not yet approved), when the progress is shown, then N, the percentage and the rank count only the caught species of the tree, so P never exceeds 100 %; the progress names the caught species that do not count yet ("k gefangene Arten zählen noch nicht …"), and without a tree everything stays unknown as before (P-08). Owner decision 2026-11-07.

### US-POK-11 · Milestones with an instruction for action · ✅ (prototype ✅)

Acceptance criteria:

- Family: _discovered_ (≥ 1 species), _connoisseur_ (family has ≥ 3 species; target = rounded-up half), _complete_ (family has ≥ 2 species; target = all).
- Genus: _discovered_, _complete_ (≥ 2 curated species); no "connoisseur".
- _Explorer_: orders with ≥ 1 caught species; `missing` = orders with the fewest species first.
- Groups "Without family/genus/order" have no milestones.
- Each milestone has `current`, `target`, `remaining` and every `missing` species (German + Latin). All are listed, so "N of these M" stays true (lead, to confirm).
- Display (owner decision Q-96): the page `/collection/milestones`, opened from the page "Fortschritt" (`/collection/progress`), which holds only the opener; its back control leads there (issue 1855); the old address `?sheet=milestones` leads to it. Section "Offen": up to 4 open milestones with the smallest remainder > 0 (tie: higher ratio first, then title), each with "C of T", a bar, the task ("N more", or "N more of these M" when more species are missing than the level needs) and each missing species as a row that opens its species page (a species without an entry is a row without a link; orders have no page). Section "Erreicht": one row per family or genus with its highest reached level, the date (catch date of the nth species) as its value, newest first, an unknown date last and called unknown (P-08). No date is printed as YYYY-MM-DD. Without any milestone the progress layer says so instead of an opener (P-09); when all are reached the opener stays, so the reached ones remain reachable (P-10).

### US-POK-12 · "Newly caught" on the next visit · 🟨 (prototype ✅)

Acceptance criteria:

- The "seen" state is stored per account on the server (not in the browser). `new` = caught species − `seen`.
- On the first visit (or with a missing state): silent creation with the current state, **no** banner.
- The banner "Newly caught: …" stays until "Als gesehen markieren", which writes `seen`.
- Read errors do not break the page; no banner appears then.

### US-POK-13 · Rarity of a species in nature · 🟨 (new)

As a **keeper** I want to see how rare a species is in the wild, with the source, so that I can value what I keep without being steered to buy it.

This is the first of two separate statements about rarity. The second, "rarity in PflanzenDex", is a story of its own (US-POK-14); the two are never merged into one number or one label.

Acceptance criteria:

- Given a species of the taxonomy tree, when the build job enriches it, then it stores up to two values with their source, source URL and retrieval date: the **IUCN Red List category** (LC, NT, VU, EN, CR, EW, EX, DD) and the **number of GBIF occurrence records** of the species (assumption, decided by the PO: GBIF as the source of both, because it needs no key or account).
- Given a value that no source gave (no GBIF match, no assessment, a category outside that list, an occurrence count of 0), then it is stored as unknown (NULL) and shown as "unbekannt"; nothing is estimated and no category is derived from other data (P-08).
- Given a species name that GBIF matches only approximately or only at another rank, then no value is taken (exact species match only).
- Given a source failure, then the build fails as a whole and keeps the previous tree (P-10, as US-POK-03); "no hit" is cached as a result.
- Given a collector card, then its page shows the rows "Gefährdung in der Natur" (for example "gefährdet (VU)") and "Fundmeldungen in der Natur" (the count with its thousands separator, SG-FMT-02); their source and retrieval date stand once in the sources row at the foot of the page (US-QS-32); the label always says "in der Natur" (assumption, decided by the PO).
- Given a species with an exact GBIF species match, then the collector card data carries the GBIF species key of that match. The key is public catalog data, stands in the field whitelist of the card, and a contract test of the card data names it (P-05).
- Given a collector card with a GBIF species key, when the keeper chooses the source "GBIF" in the section "Quellen", then `https://www.gbif.org/species/<key>` opens outside the app, never the raw answer of the GBIF interface (owner answer Q-94, 2026-11-13; SG-PHOTO-04). The link carries the outside-link marker (the external-link icon) and has a hit area of at least 44 × 44 px (SG-TOUCH-01).
- Given a collector card without a GBIF species key, then the section "Quellen" shows "GBIF" with the retrieval date and no link, never a broken link (P-08, P-10).
- Given a species with the category VU, EN, CR or EW, then the card shows a neutral note that the species is threatened in the wild (informs, never blocks and never promotes buying).
- Given any list, ranking or view, then rarity is **not** a sort key, filter, badge, ranking or reward; the achievements (ACH) do not use it as a criterion and the recommendations (EQU) do not use it (assumption, decided by the PO).

Status 🟨: the build job stores the IUCN category and the GBIF occurrence count of the accepted species name with source and retrieval date (migration 0066), and the collector card shows them with the note. The card data carries the GBIF species key of the exact match (`natureRarity.gbifKey`, column `taxon.nature_gbif_key`, migration 0016, which also fills the key of rows of an earlier build from their stored source URLs when all of them name one key), and the section "Quellen" links `https://www.gbif.org/species/<key>`; without a key it shows "GBIF" and the date as plain text (issue 2406). Missing: the CITES appendix, and a refresh without a catalog change (values are retrieved with each taxonomy build, which runs when the catalog changes).

Operator tasks: (1) CITES appendix only with a CITES Species+ API token, because Wikidata does not carry the appendix; until the operator provides one the card says nothing about CITES, which does not mean "not listed". (2) IUCN categories and GBIF counts are shown with the source named; check the terms of use (E-12).

### US-POK-14 · Rarity of a species in PflanzenDex · 🟨 (new)

As a **keeper** I want to see how many of the participating accounts keep a species, with the basis shown, so that I can tell how common it is in this community.

This is the second statement about rarity, kept apart from "in nature" (US-POK-13): the card labels it "in PflanzenDex" and never merges the two.

Acceptance criteria:

- Given the global setting "Include my collection in the rarity of PflanzenDex" in the account settings (US-ACC-02), then it is **off** until the keeper switches it on (default decided by the PO); the setting is saved through `account.update_profile` (`null` or left out keeps the stored value) and applies to the keeper's whole account, not to single plants.
- Given a species, then its rarity in PflanzenDex is the share of **participating accounts** (setting on) that own the species with at least one **active** specimen: per account, not per specimen; archived specimens do not count; a cultivar counts for its species (same species key as US-POK-06). It is derived live on each read and never stored (P-01).
- Given the share, then the card always shows its basis, honestly rounded, for example the row "In PflanzenDéx" with the value "40 % (482 von 1.204 Sammlern mit freigegebener Statistik)", which says whom it counts; a share that is above 0 but rounds to 0 reads "weniger als 1 %", one below 100 that rounds to 100 reads "mehr als 99 %".
- Given fewer than 20 <!-- const: APP_RARITY_MIN_PARTICIPANTS --> participating accounts (starting value, assumption; owner answer 2026-11-13, Q-93, issue 1930), then the card has no row "In PflanzenDéx", not even "unbekannt", and no response carries a count of such a group: `GET /pokedex/cards` sends `appRarity: null`, and no specimen is read for it (P-05).
- Given a non-participating account, then its specimens never enter the share, and no response names an account or lists who owns a species; only the two counts leave the database (P-04, P-05).
- Given the keeper switches the setting off, then the account no longer counts from the next read on.
- Given any list or view, then this rarity is **not** a sort key, filter, badge, ranking or reward either; the achievements (ACH) do not use it, the recommendations (EQU) do not use it, and it is no purchase incentive (decided by the PO).

Operator task: the privacy policy must name the evaluation (counts of accounts that own a species, only for accounts that opted in) before the setting is offered to users (E-12).

Status 🟨: setting, aggregation (database function that returns only counts), the minimum number of accounts and the card line are implemented. Missing: the species detail view of caught species (US-POK-09) does not show it yet.

## Requirements

| ID        | Requirement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Status |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------ |
| FR-POK-01 | Pure logic in `core` (TypeScript; cards, milestones, search, ownership, rank) without I/O and with tests; the prototype tests (`pokedex-core.js`, 66) are the starting point.                                                                                                                                                                                                                                                                                                                                                                                                  | ⬜     |
| FR-POK-03 | The taxonomy tree is written only by the build job, never by hand.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | ⬜     |
| FR-POK-04 | Hints for operator and keeper: own species not in the catalog; species that cannot be resolved; name deviation catalog ↔ tree; rating missing/invalid; specimen without epithet; "N species without a Wikipedia article" and "N without a GBIF species count".                                                                                                                                                                                                                                                                                                                 | ⬜     |
| FR-POK-05 | The species-poor threshold (10 <!-- const: SPECIES_POOR_MAX -->) refers to the **genus**; species-poor is a badge, not a milestone.                                                                                                                                                                                                                                                                                                                                                                                                                                            | ⬜     |
| FR-POK-06 | Card numbers are consecutive in the current tree order. New species shift the numbers; "stable" applies only with an unchanged list.                                                                                                                                                                                                                                                                                                                                                                                                                                           | ⬜     |
| FR-POK-07 | Wikipedia text is under CC BY-SA; every card links the source. A catalog picture is credited with its author, its license and the Commons file page (US-POK-03).                                                                                                                                                                                                                                                                                                                                                                                                               | ⬜     |
| FR-POK-08 | No invented numbers: species count from GBIF, catch date from own data, "unknown" instead of guessing.                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | ⬜     |
| FR-POK-09 | Cultivars get no catalog slot of their own (no taxonomy/enrichment possible), except variegated cultivars (epic VAR, owner decision 2026-11-05).                                                                                                                                                                                                                                                                                                                                                                                                                               | ⬜     |
| FR-POK-10 | The family icon assignment is configuration, no code in the interface. The mapping is the table under US-POK-01. Built (issue 2443).                                                                                                                                                                                                                                                                                                                                                                                                                                           | ✅     |
| FR-POK-11 | **Social:** the keeper's Pokédex is the basis for friend comparison ("you have it / you lack it", US-SOZ-07). Rank and leaderboard comparison between friends remain excluded.                                                                                                                                                                                                                                                                                                                                                                                                 | ⬜     |
| FR-POK-12 | Wishlist and Pokédex are linked (FR-WUN-05); deliberately not in the prototype.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | ⬜     |
| FR-POK-13 | **Shared taxonomy tree of the cards (NFR-12):** the taxonomy tree behind the collector cards is the same for every keeper and changes only with a taxonomy build, so it is built once per build and combined per request with the catalog facts, the app rarity and the keeper's derived ownership. The catalog facts stay a read per request, because corrections and the catalog fill change them without a new build. Caught stays derived live and is never stored. The cards are not paged by range, because search, filters and sorting (US-POK-08) span the whole tree. |
