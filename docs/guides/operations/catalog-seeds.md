# Adding a catalog seed version

How to add species and variegated cultivar entries to the shared catalog through a versioned seed file (US-BES-12, FR-BES-28, FR-BES-29, DM-BES-11, issue 2967). The file format and the rules of the check are in [catalog-seed-format.md](../reference/catalog-seed-format.md); this page is the procedure.

## What runs when

- The seed folder is `app/packages/db/seeds/catalog/`. The migrate one-shot of every deploy (`migrate` service, `kernel/migrate-cli.ts`) applies the schema migrations first and then the seeds, in version order.
- Each seed runs once per database, in one transaction under an advisory lock, and its row goes into `catalog_seed_history` (name and checksum). A second start finds the seed there and changes nothing.
- A seed file that the database has applied must not change. The runner compares the checksum and refuses the start when a byte differs, and it also refuses a folder that lacks an applied seed or holds a new seed below an applied one. Nothing is written in those cases.
- `CATALOG_SEED=off` skips the seeds for one start (the migrate log says so). The test databases run with it: a test that needs seeded data calls `applySeeds` itself.
- The existing `catalog:load` script (the start list of US-POK-02) is not a seed and is unchanged; a seed version does not replace it.

## Add a version

1. Find the next version: the highest `V<nnn>` in `app/packages/db/seeds/catalog/` plus one. Name it `V<nnn>__<name>.json`, `<name>` in kebab-case, for example `V002__variegated-monstera.json`.
2. Write the rows as the format document says. Sort them by name key (`normalize` of `latin`), keep every key in every row, and give every set value its source: `gbif`, `wikidata` or `wikipedia`, with the `https` link that states it, the license, and the day you retrieved it (`YYYY-MM-DD`, not after today). A cultivar row may also cite the cited kinds (`patent`, `register`, `garden`, `university`, `society`, `shop`) under the rules of `docs/guides/reference/catalog-seed-format.md` ("Cited sources of a cultivar entry", issue 3439). They are cultivar rows only, with the license `facts-only`. A value without a source stays `null` or `[]`.
3. A cultivar row with a species needs its species row in the same file or in an earlier version. A cultivar with `species: null` (a hybrid or a cultivar of an unknown species) needs none; it is written as `Genus 'Cultivar'` (owner decision 2026-12-31). The check refuses a trade name that equals the name key of any row of the folder, or that two rows of the folder both list.
4. Run the check. It is the test of the folder, so run it with the database of the test suite up (`make db-up`):

   ```sh
   make heavy RUN="cd app && pnpm --filter @pflanzendex/db exec vitest run src/catalog/seeds"
   ```

   The test `the committed seed files pass the check` names the file, the row and the rule of every finding. Fix the cause in the file; do not weaken the check.

5. Commit the file with the change of the catalog it adds, as `feat(bes): …` with the story ID in the message, and open the pull request as usual. The seed file is data, not a gate file.

## Add a care seed version

A care seed fills difficulty, watering hint, substrate and dormancy of existing entries (FR-BES-30, owner decision 2026-12-18, issue 2984). The format is in the section "Care seeds" of [catalog-seed-format.md](../reference/catalog-seed-format.md). Status: built (FR-BES-30 🟨: batch 1 is not filled yet). The check of step 4 and the runner read the care seeds too.

1. Find the next care version: the highest `C<nnn>` in the folder plus one. Name it `C<nnn>__<name>.json`. The `V` numbers do not count.
2. Use only GBIF, Wikidata and Wikipedia (E-25). Write a value only when the source states it.
3. Map the difficulty from an explicit statement only. "Easy" gives `1`, "demanding" gives `3`. Write `2` only when the source says "medium" or "moderate".
4. Write the watering hint and the substrate as one short sentence in your own words, at most 200 characters. Do not copy the text of the source.
5. Write the rest period as a month range in month-day form. Do not write a light zone, a level or a lux value. Do not derive them from a light description.
6. Give each value its source object. Leave out a value that has no source.
7. Run the check of step 4 above. It reads the care seeds too.
8. If batch 1 (the 40 most kept species) fills less than about 20 % of its values, stop. Ask the owner before you use another source.

## Check the result before a deploy

- The duplicate rule refuses a name key twice in one file, and the GBIF rule refuses two species rows with one accepted key. A species whose key an approved entry already holds is folded into it as a synonym (FR-BES-29), so it creates nothing. The runner reports it.
- A row whose name key an entry already has is skipped and reported. Look at the report of the run, not only at the count of created entries.
- A trade name held by another entry is not stored and is reported (`heldTradeNames`).
- A care row whose name key matches two entries is reported as ambiguous and writes nothing. A care row whose entry an earlier row of the same file already names (its Latin name and a synonym, say) is reported as a duplicate and writes nothing. An entry whose values are all kept by the runner keeps its version.

## What a deploy reports

The migrate log prints one line per seed: `applied` with the counts (created, skipped, folded, held trade names, and for a care seed values set, kept, ambiguous and duplicate; the care counts are 0 for a `V` seed) or `unchanged`. A refused start prints the findings and exits with an error; the schema migrations that ran before it stay applied, and the seeds run again on the next start.

## Limits

- Infraspecific taxa (`var.`, `subsp.`, `f.`, hybrids) are refused by the name rule. Whether the catalog takes them is an open question of US-BES-12.
- A list value (synonyms or trade names) with several source objects stores the first one as its provenance row; the other objects are in the file only. A synonym folded into an existing entry gets no provenance row.
- The trade names of a cultivar are searchable (US-VAR-02). The hit list shows a trade name as a synonym until it has its own label.
