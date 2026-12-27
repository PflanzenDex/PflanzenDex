import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrate, openFixturePool, openOwnerPool, withAccount } from "../../kernel/index.ts";
import { SpeciesPostgres } from "../index.ts";
import { SpeciesSourcesPostgres } from "./species-sources.ts";
import type { SpeciesValues } from "./species.ts";

// US-POK-09 (issue 1985): the open sources of a species' fields as the account may read them (FR-BES-25, P-04).
let owner: Pool;
let admin: Pool;
let sources: SpeciesSourcesPostgres;
let id: string;
const [anna, ben] = [randomUUID(), randomUUID()];
const latinName = `Sourcea ${randomUUID().slice(0, 8)}`;
const values: SpeciesValues = {
  latinName,
  genus: "Sourcea",
  epithet: latinName.split(" ")[1] ?? null,
  cultivar: null,
  germanName: null,
  englishName: null,
  synonyms: [],
  familyGerman: null,
  familyLatin: null,
  difficulty: 1,
  standardLevel: 2,
  lightDemandLux: 15000,
  softLeaf: false,
  dormancyFrom: null,
  dormancyUntil: null,
  locationHint: null,
  growthMeasure: "height",
  etiolationSigns: "Triebe werden lang und dünn.",
  wateringHint: null,
  substrate: null,
  pruning: null,
  growthHacks: null,
  successCriteria: "Kompakter Wuchs.",
  botanicalStory: null,
  source: null,
};
const record = (field: string, version: number, source: string | null) =>
  admin.query(
    `insert into catalog_field_provenance
       (species_id, field, version, value, origin, source, link, license, retrieved_on, citation)
     values ($1, $2, $3, 'x', $4, $5, $6, $7, $8, $9)`,
    source
      ? [
          id,
          field,
          version,
          "source",
          source,
          `https://example.org/${source}`,
          source === "gbif" ? "CC-BY-4.0" : "CC0-1.0",
          "2026-10-18",
          null,
        ]
      : [id, field, version, "community", null, null, null, null, "A book"],
  );

beforeAll(async () => {
  owner = openOwnerPool();
  admin = openFixturePool();
  await migrate(owner);
  for (const account of [anna, ben])
    await withAccount(owner, account, (c) =>
      c.query("insert into account (id) values ($1)", [account]),
    );
  const created = await new SpeciesPostgres(owner).create(anna, values, [
    { field: "latin", display: latinName, norm: latinName.toLowerCase() },
  ]);
  id = created.value.id;
  sources = new SpeciesSourcesPostgres(owner);
  await record("family_latin", 1, "gbif");
  await record("german_name", 1, "wikidata");
  await record("german_name", 2, null);
  await record("botanical_story", 1, "wikipedia");
});
afterAll(async () => {
  await admin.query("delete from species where id = $1", [id]);
  await admin.query("delete from account where id = any($1)", [[anna, ben]]);
  await Promise.all([owner.end(), admin.end()]);
});

describe("US-POK-09 database read of the field sources", () => {
  it("US-POK-09 gives the source of the latest version of each field, none for a later correction", async () => {
    expect(await sources.fieldSources(anna, id)).toEqual([
      {
        field: "botanical_story",
        source: "wikipedia",
        link: "https://example.org/wikipedia",
      },
      { field: "family_latin", source: "gbif", link: "https://example.org/gbif" },
    ]);
  });

  it("US-POK-09 gives nothing for a species the account may not read (P-04)", async () => {
    expect(await sources.fieldSources(ben, id)).toEqual([]);
  });
});
