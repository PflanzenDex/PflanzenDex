---
name: catalog-batch
description: Use when the operator adds a batch of 20 to 40 species to the catalog (US-POK-02): the curated start list, researched attributes, the data check, the dry run and the load, then the check of unresolved species after the taxonomy build.
---

# Catalog batch

The catalog grows in operator batches of proofread species (US-POK-02). A batch is the curated start list, the `TABLE` in `app/packages/api/src/catalog/load/start-species.ts`, loaded by `pnpm run catalog:load`. There is no batch tool: nothing creates a batch folder or counts its size, so the steps are manual. The target of 600+ species is data work (TE-12), not code.

Not built, so a batch must not rely on it:

- No command creates or validates a batch of 20 to 40 species. The lines are edited by hand.
- No operator warning when catalog and tree differ in the names (listed as missing in US-POK-03). Read the unresolved species instead (step 8).
- No command runs the taxonomy build by hand. It runs inside the API (step 7).
- Difficulty and light zone are not in the start list. They stay unknown until a cited source gives them (P-08).

1. Pick 20 to 40 species that are not in the catalog yet. A name is `Genus epithet`. The proposal path refuses hybrid signs and additions with `catalog.name_hybrid` and `catalog.name_addition` (US-POK-02). The loader, `prepareRecords` in `app/packages/api/src/catalog/load/catalog-loader.ts`, refuses a row that `parseLatin` cannot read and a name listed twice.
2. Add one line per species to `TABLE` in `start-species.ts`: `Latin|German|English|Family (Latin)|Family (German)|synonyms`, synonyms separated by `;`. Every row needs its family (the test in step 3 checks it). Leave a German or English name empty when no verified source gives it (P-08).
3. Check the list: `make test` runs the US-BES-12 tests in `app/packages/api/src/catalog/load/cli.test.ts`. They prove every row is a species name, listed once, with its family.
4. Research, optional and per species: attributes go into `app/packages/api/src/catalog/load/research/data/batch-<nn>/part-<n>.json` (a new batch folder per batch; `app/packages/api/src/catalog/load/research/data/batch-02/part-1.json` is an example), following `docs/guides/operations/catalog-research-howto.md` (a fixed source per value, nothing sourced means nothing written; at most 5 parts per folder, about 6 species per part). Every species must already be on the start list.
5. Data check, no database needed: it refuses any bad value, file, host or date, so a bad value is a refusal, not a warning.
6. Dry run and load against the target database, in the order of the runbook (`docs/guides/operations/release-and-rollback.md`, step 2). `DATABASE_URL` is required; without it the command refuses and never guesses a database.
   - `pnpm --filter @pflanzendex/api run catalog:load --dry-run` prints the new and the present species and writes nothing.
   - `pnpm --filter @pflanzendex/api run catalog:load --confirm <database name>` writes in one transaction, all or nothing. `CATALOG_LOAD_LOG` names a log file. Production runs both inside the api container.
7. The taxonomy build follows on its own. The API checks at start and then hourly whether the approved names differ from the stored tree (`checkTaxonomy` in `app/packages/api/src/pokedex/taxonomy-job.ts`) and queues `pokedex.build_taxonomy`. `TAXONOMY_BUILD=off` stops the check. In development, restart the API (`make dev`) to check at once.
8. Read the warnings. An unresolved species is a row of `taxon` with `status = 'unresolved'` and a `failure_code` (`taxonomy.no_match`, `taxonomy.not_species` or `taxonomy.lineage_missing`, see `app/packages/db/src/pokedex/taxonomy.ts`). The application role may read the table:
   ```sql
   select latin_name, failure_code from taxon where status = 'unresolved' order by latin_name;
   ```
   Every row is a finding (P-10): fix the name in the batch, or accept it with a reason in the PR. Before a name is unresolved, the build tries the synonyms of its catalog entry (issue 2983). A seed cannot rename an entry (FR-BES-29), so to fix a name that OpenTree knows only under another name, add that name as a synonym with a citable source (GBIF). An OpenTree hit below species rank (subspecies or variety) stays unresolved (owner decision 2026-12-18). `select count(*) from taxon;` counts the rows of the tree.

## Versioned seed (US-BES-12, issue 2967)

A batch can also ship as a versioned seed file instead of a load: `app/packages/db/seeds/catalog/V<nnn>__<name>.json`. The migrate one-shot of every deploy applies each seed once, in version order, and records it in `catalog_seed_history`; an applied file never changes. Steps 1 to 4 above still apply (curated names, sources per value, the research data), and the seed replaces steps 2 and 5 to 6:

- Write the rows in the format of `docs/guides/reference/catalog-seed-format.md`: each set value with its source, link, license and retrieval day; a value without a source is `null` or `[]`. Sort the rows by name key. A cultivar names a species of the same or an earlier version.
- Check the folder with the database test of the seeds: `make heavy RUN="cd app && pnpm --filter @pflanzendex/db exec vitest run src/catalog/seeds"`. It names the file, the row and the rule of every finding.
- The procedure, the start behaviour and the limits are in `docs/guides/operations/catalog-seeds.md`.

The `catalog:load` route of steps 2 to 6 keeps working for the start list; a seed version does not change it.

## Care seed (FR-BES-30, issue 2984)

Care values of existing species (difficulty, watering hint, substrate, dormancy) ship as a care seed: `app/packages/db/seeds/catalog/C<nnn>__<name>.json`, its own version series, applied after the `V` seeds. Migrate fills a column only where it is empty and records source, link, license and date per value.

- Use only GBIF, Wikidata and Wikipedia (E-25). Write a value only when the source states it; leave the key out otherwise.
- Difficulty from an explicit statement only: "easy" gives 1, "demanding" gives 3, 2 only for "medium" or "moderate" (owner decision 2026-12-18).
- Watering hint and substrate: one short sentence in your own words, at most 200 characters. Rest period: a month range, stored from day 1 of the first month to the last day of the last month (owner decision 2026-12-18).
- A care row may name the accepted name or a synonym; a row that matches two entries is skipped and reported.
- Never write a light zone, a level or a lux value, and never derive them from a light description.
- The yield is filled values out of species × fields. If a batch fills less than about 20 %, stop and ask the owner before you widen the sources.
- Format: section "Care seeds" of `docs/guides/reference/catalog-seed-format.md`. Procedure: `docs/guides/operations/catalog-seeds.md`, "Add a care seed version".

## Check

```bash
cd app && pnpm --filter @pflanzendex/api run catalog:check-data
make test
```

Expected: the data check prints `Research data ok: <files> files, <species> species, <values> values.` (on the current data: `6 files, 30 species, 12 values`). `make test` passes the US-BES-12 tests in `cli.test.ts`. The database part of those tests needs Docker; without it they run only in CI (`make ci`).
