# Catalog seed file format

The format of the versioned catalog seeds (US-BES-12, FR-BES-28, FR-BES-29, DM-BES-11; owner decision 2026-12-17, issue 2967). A seed file adds species and variegated cultivar entries to the shared catalog of every database, once per database. This document is the contract for every tool that writes a seed file (for example the batch of issue 49) and for the runner and the check that read it.

## Files

- Folder: `app/packages/db/seeds/catalog/`.
- Name: `V<nnn>__<name>.json`. `<nnn>` is the version with exactly three digits (`001` to `999`). `<name>` is kebab-case (`a-z`, `0-9`, `-`). Two underscores separate the version from the name. Example: `V001__start-list.json`.
- Each version occurs once. A new file takes the next number after the highest version in the folder.
- Encoding: UTF-8 without a byte order mark. Content: one JSON object.
- An applied file never changes. The runner compares its checksum and refuses the start when a byte differs (FR-BES-28). To correct an applied seed, add a new version.

## Top-level object

```json
{ "format": 1, "rows": [] }
```

| Key      | Type    | Rule                                                     |
| -------- | ------- | -------------------------------------------------------- |
| `format` | integer | Always `1`. The check refuses any other value.           |
| `rows`   | array   | One object per catalog entry. An empty array is allowed. |

The check refuses any other key.

## Rows

Every row has every key of the table below and no other key. A value that the row does not have is `null` (a single value) or `[]` (a list); the key stays.

| Key               | Type            | Species row                                                                                         | Cultivar row                                                                                                                                   |
| ----------------- | --------------- | --------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `kind`            | text            | `"species"`                                                                                         | `"cultivar"`                                                                                                                                   |
| `latin`           | text            | The Latin name in normal form: `Genus epithet` (see "Latin name")                                   | The full name: `species` + space + `'` + `cultivar` + `'`, or `Genus 'cultivar'` when `species` is `null`                                      |
| `species`         | text or null    | `null`                                                                                              | The Latin name of its species row, in normal form, or `null` for a hybrid or a cultivar of an unknown species (see "Cultivar without species") |
| `cultivar`        | text or null    | `null`                                                                                              | The cultivar name without quotes, 1 to 60 characters, no quote character                                                                       |
| `tradeNames`      | list of text    | `[]`                                                                                                | The trade names (aliases) of the cultivar; may be empty                                                                                        |
| `german`          | text or null    | The German name, or `null` when unknown                                                             | The German name of the cultivar, or `null` when unknown                                                                                        |
| `english`         | text or null    | The English name, or `null` when unknown                                                            | The English name of the cultivar, or `null` when unknown                                                                                       |
| `familyLatin`     | text or null    | The Latin family name, or `null` when unknown                                                       | `null`: a cultivar shows the family of its species                                                                                             |
| `familyGerman`    | text or null    | The German family name, or `null` when unknown                                                      | `null`                                                                                                                                         |
| `synonyms`        | list of text    | Other Latin names of the species, each in normal form                                               | `[]`: a cultivar uses `tradeNames`                                                                                                             |
| `gbifAcceptedKey` | integer or null | The GBIF usage key of the accepted name of the species (a positive integer), or `null` when unknown | `null`: a cultivar uses the key of its species                                                                                                 |
| `sources`         | object          | One source per set value (see "Sources")                                                            | The same                                                                                                                                       |

### Latin name

The check reads a Latin name with the catalog name rule of `parseLatin` in `core` (DM-BES-01):

- The genus starts with a capital letter. The rest of the genus and the epithet are lower case.
- Each word has 2 to 40 letters or hyphens. One space separates the words.
- A species row has exactly two words: genus and epithet.
- No infraspecific addition (`var.`, `subsp.`, `ssp.`, `f.`, `forma`, `cv.`) and no hybrid sign (`x`, `×`, `+`). The catalog name rule refuses them, because they belong to the specimen (DM-BES-02, US-POK-06). An open question of US-BES-12 asks the owner about infraspecific taxa.
- A cultivar row writes the cultivar in straight single quotes (`'`) at the end of `latin`, for example `Monstera deliciosa 'Albo Variegata'`.

The `latin` of a cultivar row must equal `species`, a space, `'`, `cultivar` and `'`. The check refuses a difference.

### Cultivar without species

A hybrid cultivar, or a cultivar whose species is unknown, has `species: null` (owner decision 2026-12-31). Its `latin` is its genus, a space, `'`, `cultivar` and `'`, for example `Philodendron 'Pink Princess'`. The genus is one word with a capital letter and lower-case letters only. The check reads no species row for it, so the rule of a species that must come first does not apply.

- The entry is its own cultivar entry. It counts for no species in the Pokédex.
- The runner links it to the approved entry of its genus alone when the catalog holds one (`findGenusEntry`, the link of the review on approval). Without one, it has no parent.
- A seed adds no genus rows. The genus entry comes from the catalog or from a proposal.

### Name key

The name key identifies an entry (FR-BES-29). It is `normalize(latin)` of `core`, the same function as the duplicate rule of the review (`review.name_approved`, US-BES-10):

1. Replace `ß` with `ss`.
2. Decompose the text (Unicode NFD) and remove the combining marks (accents).
3. Write all letters in lower case.
4. Replace each run of characters other than `a` to `z` and `0` to `9` with one space. This folds quotes, hyphens, dots and repeated spaces.
5. Remove the spaces at the start and the end.

Examples:

| `latin`                               | Name key                            |
| ------------------------------------- | ----------------------------------- |
| `Monstera deliciosa`                  | `monstera deliciosa`                |
| `Monstera deliciosa 'Albo Variegata'` | `monstera deliciosa albo variegata` |
| `Monstera deliciosa ‘Albo Variegata’` | `monstera deliciosa albo variegata` |
| `Ctenanthe burle-marxii`              | `ctenanthe burle marxii`            |

A cultivar and its species have two different name keys. The name key of a cultivar starts with the name key of its species.

### Sources

Every set value carries its source (DM-BES-06, P-08). A value without a source is `null` or `[]`. Nothing is guessed.

`sources` is an object. Its keys are the names of the values: `latin`, `german`, `english`, `familyLatin`, `familyGerman`, `synonyms`, `gbifAcceptedKey`, `tradeNames`. The keys `kind`, `species` and `cultivar` take no source: the source of `latin` covers the cultivar name and the species link.

- A single value (`latin`, `german`, `english`, `familyLatin`, `familyGerman`, `gbifAcceptedKey`) has one source object.
- A list value (`synonyms`, `tradeNames`) has an array of source objects. Each object has the extra key `items`: the items of the list that this source states. Every item of the list appears in the `items` of at least one source object. An item in `items` that is not in the list is refused.
- `latin` is never `null`, so `sources.latin` is always present.
- If a value is `null` or `[]`, then its key is not in `sources`. If a value is set, then its key is in `sources`. The check refuses each other case.

A source object has these keys and no other:

| Key           | Type         | Rule                                                                                                                                                                        |
| ------------- | ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `source`      | text         | `gbif`, `wikidata` or `wikipedia` (the sources of E-25), or a cited kind of a cultivar entry (see "Cited sources of a cultivar entry")                                      |
| `url`         | text         | An `https` link to the page or record that states the value. Its host fits `source`: see the table below                                                                    |
| `license`     | text         | The license of the data as the source states it: `CC0-1.0`, `CC-BY-4.0`, `CC-BY-SA-4.0` or `CC-BY-SA-3.0` (the list of `core`, FR-BES-20), or `facts-only` for a cited kind |
| `retrievedOn` | text         | The day of the retrieval as `YYYY-MM-DD`. A day of the calendar, not after the day of the check                                                                             |
| `items`       | list of text | Only in the source objects of a list value (see above)                                                                                                                      |

| `source`    | Allowed hosts of `url`                                          |
| ----------- | --------------------------------------------------------------- |
| `gbif`      | `gbif.org`, `www.gbif.org`, `api.gbif.org`                      |
| `wikidata`  | `wikidata.org`, `www.wikidata.org`                              |
| `wikipedia` | `de.wikipedia.org`, `en.wikipedia.org`, `commons.wikimedia.org` |

These are the hosts of the research data check (`catalog/load/research/check-data.ts`) plus `www.gbif.org`. A new source or license is an owner decision (E-25).

### Cited sources of a cultivar entry

A cultivar entry (`kind` `cultivar`, FR-BES-29) may also cite six kinds of source (ADR 0026 item 7, issue 3439; owner decision 2026-12-31). A species entry or a care entry cannot: the check refuses a cited kind there.

| `source`     | Kind of source                         | Allowed hosts of `url` |
| ------------ | -------------------------------------- | ---------------------- |
| `patent`     | A plant patent                         | none yet               |
| `register`   | A cultivar register                    | none yet               |
| `garden`     | A botanic garden                       | none yet               |
| `university` | A university extension                 | `plants.ces.ncsu.edu`  |
| `society`    | A plant society                        | none yet               |
| `shop`       | A trade listing, for a trade name only | none yet               |

A kind without hosts is refused until the owner adds its hosts to `SEED_SOURCE_HOSTS` (`catalog/seeds/seed-types.ts`).

- The license of a cited kind is `facts-only`, and only a cited kind has it. The check refuses any other pairing.
- Any value of a cultivar entry may cite a cited kind, except that `shop` is allowed only for `tradeNames`.
- Store names and short facts only, with the link and the day of the retrieval. No text and no pictures of the source are stored.
- A `shop` source proves only that a trade name is in use. It is never the source of a fact.

**Trade names.** Each trade name keeps its own source: the first source that states it, a non-`shop` source first. Its link, license and day are stored on the trade name's row. The provenance row of the trade names (`trade_names`) cites one source only when one source object's `items` cover all the trade names, a non-`shop` source first. Otherwise its origin is `operator` with no source, and the value is still stored.

## Rules of a file

The seed check (FR-BES-29) runs in CI. It refuses a seed file when one of these rules fails. It names the file, the row and the rule.

1. The file name, the top-level object and every row follow the sections above.
2. The rows are sorted by name key, in ascending order of the Unicode code points. A species row thus always comes before its cultivar rows.
3. No two rows of the file have the same name key.
4. No two species rows of the file have the same `gbifAcceptedKey`. Rows with `null` do not count.
5. The name key of a synonym is not the name key of a row in the same file.
6. The `species` of a cultivar row is the `latin` of a species row in the same file or in a seed file with a lower version.
7. No trade name of a cultivar row has the name key of a row or of another trade name in the same file.

A row whose name key is already in a seed file with a lower version is allowed. The runner skips it and reports it (FR-BES-29).

## How the runner applies a row

The full rules are FR-BES-28 and FR-BES-29 in `docs/specs/product/02-collection.md`. In short:

- **Species row.** If its name key equals the Latin name or a synonym of an approved catalog entry, the runner skips the row and reports it. Else, if its `gbifAcceptedKey` equals the key of an approved species, the runner adds `latin` to the synonyms of that species and creates nothing. Else it creates the species.
- **Cultivar row.** If its name key exists, the runner skips the row and reports it. Else it creates the cultivar entry and links it to its species. A species that is a synonym links to the accepted species.
- **Trade name.** If another entry holds the name already, the runner does not store it and reports it.
- A created entry is an approved operator batch (status `curated`, created by `operator`). It shows under the operator batches of the "Prüfliste" (US-BES-10). Each stored value carries its source as provenance (origin `source`, DM-BES-06).

## Example

The keys, links and dates below are placeholders that show the shape. Do not copy them into a seed file.

```json
{
  "format": 1,
  "rows": [
    {
      "kind": "species",
      "latin": "Dracaena trifasciata",
      "species": null,
      "cultivar": null,
      "tradeNames": [],
      "german": "Bogenhanf",
      "english": "Snake plant",
      "familyLatin": "Asparagaceae",
      "familyGerman": "Spargelgewächse",
      "synonyms": ["Sansevieria trifasciata"],
      "gbifAcceptedKey": 1000001,
      "sources": {
        "latin": {
          "source": "gbif",
          "url": "https://www.gbif.org/species/1000001",
          "license": "CC-BY-4.0",
          "retrievedOn": "2026-12-17"
        },
        "german": {
          "source": "wikipedia",
          "url": "https://de.wikipedia.org/wiki/Bogenhanf",
          "license": "CC-BY-SA-4.0",
          "retrievedOn": "2026-12-17"
        },
        "english": {
          "source": "wikipedia",
          "url": "https://en.wikipedia.org/wiki/Dracaena_trifasciata",
          "license": "CC-BY-SA-4.0",
          "retrievedOn": "2026-12-17"
        },
        "familyLatin": {
          "source": "gbif",
          "url": "https://www.gbif.org/species/1000001",
          "license": "CC-BY-4.0",
          "retrievedOn": "2026-12-17"
        },
        "familyGerman": {
          "source": "wikipedia",
          "url": "https://de.wikipedia.org/wiki/Spargelgew%C3%A4chse",
          "license": "CC-BY-SA-4.0",
          "retrievedOn": "2026-12-17"
        },
        "synonyms": [
          {
            "source": "gbif",
            "url": "https://www.gbif.org/species/1000001",
            "license": "CC-BY-4.0",
            "retrievedOn": "2026-12-17",
            "items": ["Sansevieria trifasciata"]
          }
        ],
        "gbifAcceptedKey": {
          "source": "gbif",
          "url": "https://api.gbif.org/v1/species/match?name=Dracaena%20trifasciata",
          "license": "CC-BY-4.0",
          "retrievedOn": "2026-12-17"
        }
      }
    },
    {
      "kind": "species",
      "latin": "Monstera deliciosa",
      "species": null,
      "cultivar": null,
      "tradeNames": [],
      "german": "Fensterblatt",
      "english": null,
      "familyLatin": "Araceae",
      "familyGerman": null,
      "synonyms": [],
      "gbifAcceptedKey": 1000002,
      "sources": {
        "latin": {
          "source": "gbif",
          "url": "https://www.gbif.org/species/1000002",
          "license": "CC-BY-4.0",
          "retrievedOn": "2026-12-17"
        },
        "german": {
          "source": "wikipedia",
          "url": "https://de.wikipedia.org/wiki/Fensterblatt",
          "license": "CC-BY-SA-4.0",
          "retrievedOn": "2026-12-17"
        },
        "familyLatin": {
          "source": "gbif",
          "url": "https://www.gbif.org/species/1000002",
          "license": "CC-BY-4.0",
          "retrievedOn": "2026-12-17"
        },
        "gbifAcceptedKey": {
          "source": "gbif",
          "url": "https://api.gbif.org/v1/species/match?name=Monstera%20deliciosa",
          "license": "CC-BY-4.0",
          "retrievedOn": "2026-12-17"
        }
      }
    },
    {
      "kind": "cultivar",
      "latin": "Monstera deliciosa 'Albo Variegata'",
      "species": "Monstera deliciosa",
      "cultivar": "Albo Variegata",
      "tradeNames": ["Monstera Albo"],
      "german": null,
      "english": null,
      "familyLatin": null,
      "familyGerman": null,
      "synonyms": [],
      "gbifAcceptedKey": null,
      "sources": {
        "latin": {
          "source": "wikipedia",
          "url": "https://en.wikipedia.org/wiki/Monstera_deliciosa",
          "license": "CC-BY-SA-4.0",
          "retrievedOn": "2026-12-17"
        },
        "tradeNames": [
          {
            "source": "wikipedia",
            "url": "https://en.wikipedia.org/wiki/Monstera_deliciosa",
            "license": "CC-BY-SA-4.0",
            "retrievedOn": "2026-12-17",
            "items": ["Monstera Albo"]
          }
        ]
      }
    }
  ]
}
```

The first row shows a species with a synonym and a GBIF key. If a database holds `Sansevieria trifasciata` already with the same GBIF key, the runner adds `Dracaena trifasciata` to its synonyms and creates no second species. The second row has no English name and no German family name: no source was cited, so both are `null` and have no key in `sources`. The third row is a cultivar: its own name key, the link to `Monstera deliciosa`, and no family or GBIF key of its own.

## Care seeds

A care seed fills care values of entries that exist already: difficulty, watering hint, substrate and dormancy (FR-BES-30, US-BES-12; owner decision 2026-12-18, issue 2984). It creates no entry. The procedure is in [catalog-seeds.md](../operations/catalog-seeds.md). Status: built (FR-BES-30 🟨: the yield of batch 1 is not measured yet). The check and the runner read the `C` files (`app/packages/db/src/catalog/seeds/care/`); the history compares each series with its own files.

### Files of a care seed

- Folder: `app/packages/db/seeds/catalog/`, the same folder as the `V` seeds.
- Name: `C<nnn>__<name>.json`. The care seeds have their own version series (`C001` to `C999`); the `V` series keeps its numbers. Example: `C001__most-kept-40.json`.
- The runner applies all `V` seeds first and then the `C` seeds in version order. It records each file in `catalog_seed_history` with its checksum. An applied file never changes; to correct it, add a new `C` version.

### Top-level object of a care seed

```json
{ "format": 1, "kind": "care", "rows": [] }
```

| Key      | Type    | Rule                                             |
| -------- | ------- | ------------------------------------------------ |
| `format` | integer | Always `1`.                                      |
| `kind`   | text    | Always `"care"`. A `V` seed has no `kind` key.   |
| `rows`   | array   | One object per entry. An empty array is allowed. |

The check refuses any other key.

### Rows of a care seed

A row has the keys `latin`, `values` and `sources`, and no other key.

| Key       | Type   | Rule                                                                                      |
| --------- | ------ | ----------------------------------------------------------------------------------------- |
| `latin`   | text   | Latin name of an approved entry: a species or a cultivar, not a genus (see "Latin name")  |
| `values`  | object | The values that a source states. Each key is optional. A value without a source is absent |
| `sources` | object | One source object per key of `values`, with the same key, and no other key                |

The keys of `values`:

| Key            | Type    | Rule                                                                                                                                            |
| -------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `difficulty`   | integer | `1`, `2` or `3`. Only from an explicit statement: "easy" gives `1`, "demanding" gives `3`, `2` only when the source says "medium" or "moderate" |
| `wateringHint` | text    | One short sentence in our own words, 1 to 200 characters, only when the source states how to water                                              |
| `substrate`    | text    | One short sentence in our own words, 1 to 200 characters, only when the source states the substrate                                             |
| `dormancy`     | object  | `{ "from": "MM-DD", "until": "MM-DD" }`, both keys present. The range may cross the new year. Only when the source states a rest period         |

The check refuses any other key in `values`. A light zone, a default level and a light demand (lux) are never in a care seed: no open source states them as numbers, and nothing derives them from prose (P-08). A light description stays a statement in the species attributes (DM-ENT-01).

A source object has the keys of the section "Sources" above (`source`, `url`, `license`, `retrievedOn`), without `items`. The sources are `gbif`, `wikidata` and `wikipedia` (E-25), with the hosts of the table above. A care entry takes no cited kind (ADR 0026 item 7).

Owner decision 2026-12-18 (issue 2984, US-BES-12): the source gives a rest period in months. Write day 1 of the first month as `from` and the last day of the last month as `until`. February ends on `02-28`.

### Rules of a care seed file

The seed check refuses a care seed file when one of these rules fails. It names the file, the row and the rule.

1. The file name, the top-level object and every row follow the sections above.
2. The rows are sorted by the name key of `latin`, in ascending order of the Unicode code points.
3. No two rows of the file have the same name key.
4. Each key of `values` has a key in `sources`, and each key of `sources` has a key in `values`.

### How the runner applies a care row

- The name key of `latin` is matched against the Latin names and the synonyms of the approved entries (FR-BES-29). If it matches no entry, the runner skips the row and reports it. The start does not fail. If it matches two entries, the runner reports the row as ambiguous and writes nothing for it.
- If the entry matches an earlier row of the same file (for example its Latin name in one row and a synonym in another), the runner reports the later row as a duplicate and writes nothing for it. The duplicate is not counted as kept, and the entry's version does not rise for it. The check compares name keys only, so it cannot see this pair; the runner does, because it reads the synonyms of the entries.
- For each value, the runner sets the field of the entry only while the field is unknown (`null`). A value that is set already stays, and the runner reports it as kept. The dormancy counts as one field: the runner sets `from` and `until` together, or neither.
- Each set value gets one provenance row (DM-BES-06) with origin `source` and the field name `difficulty`, `watering_hint`, `substrate` or `dormancy`.
- The version of an entry rises once per care seed version that sets at least one of its values (FR-BES-12).
- One transaction per file, under the advisory lock `catalog-seeds` that the `V` seeds use. `CATALOG_SEED=off` skips the care seeds too.

### Example of a care seed

The links and dates below are placeholders that show the shape. Do not copy them into a seed file.

```json
{
  "format": 1,
  "kind": "care",
  "rows": [
    {
      "latin": "Monstera deliciosa",
      "values": {
        "difficulty": 1
      },
      "sources": {
        "difficulty": {
          "source": "wikipedia",
          "url": "https://en.wikipedia.org/wiki/Monstera_deliciosa",
          "license": "CC-BY-SA-4.0",
          "retrievedOn": "2026-12-18"
        }
      }
    }
  ]
}
```

The row has a difficulty and no other value: in this example the source states no watering, substrate or rest period, so those keys are absent and the catalog shows "unbekannt" for them.
