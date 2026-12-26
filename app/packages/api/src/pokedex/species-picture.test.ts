import { randomUUID } from "node:crypto";
import {
  createFileDatabase,
  migrate,
  openPool,
  TaxonImagesPostgres,
  TaxonomyPostgres,
} from "@pflanzendex/db";
import type { Hono } from "hono";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";

// US-POK-03, SG-PHOTO-03: `GET /pokedex/species/:speciesId/picture` gives the catalog picture of one species with its
// source and license for the species profile. The picture is shared catalog data; which species may be asked for is the
// account's view of the catalog (P-04). The file runs in a database of its own.
const genus = `Picture${randomUUID()
  .replace(/[^a-f]/g, "")
  .padEnd(8, "x")
  .slice(0, 8)}`;
const stored = { id: randomUUID(), name: `${genus} stored` };
const built = { id: randomUUID(), name: `${genus} built` };
const bare = { id: randomUUID(), name: `${genus} bare` };
const foreign = { id: randomUUID(), name: `${genus} foreign` };
const subA = `picture-a-${randomUUID()}`;
const subB = `picture-b-${randomUUID()}`;
const provenance = {
  source: "opentree",
  url: "https://example.test/opentree",
  retrievedAt: "2026-10-06T10:00:00Z",
};
const page = (name: string) => `https://de.wikipedia.org/wiki/${name.replace(" ", "_")}`;
const thumb = (name: string) =>
  `https://upload.wikimedia.org/wikipedia/commons/thumb/${name.replace(" ", "_")}.jpg`;
const file = {
  imageUrl: "https://upload.wikimedia.org/wikipedia/commons/a/ab/Stored.jpg",
  fileUrl: "https://commons.wikimedia.org/wiki/File:Stored.jpg",
};
const taxon = (latinName: string) => ({
  latinName,
  lineage: {
    ottId: 1,
    acceptedName: latinName,
    genus,
    family: "Moraceae",
    order: null,
    provenance,
  },
  text: {
    language: "de" as const,
    text: null,
    imageUrl: thumb(latinName),
    pageUrl: page(latinName),
    provenance,
  },
  genusSpeciesCount: null,
  natureRarity: { iucn: null, occurrences: null, gbifKey: null },
});

let database: Awaited<ReturnType<typeof createFileDatabase>> | undefined;
let pool: Pool;
let admin: Pool;
let app: Hono;
const reviewer = async (token: string) =>
  token.startsWith("valid:")
    ? { sub: token.slice(6), email: "x@example.test", name: "T", email_verified: true }
    : null;

/** A species of the account `sub` in the state "proposal": only its creator and reviewers see it. */
async function proposal(sub: string, species: { id: string; name: string }) {
  const account = await admin.query<{ id: string }>("select id from account where subject = $1", [
    sub,
  ]);
  await admin.query(
    "insert into review_case (account_id, object_kind, object_id, status) values ($1, 'species', $2, 'proposal')",
    [account.rows[0]?.id, species.id],
  );
  await admin.query(
    `insert into species (id, genus, epithet, latin_name, german_name, difficulty, standard_level, light_demand_lux,
       growth_measure, etiolation_signs, success_criteria, created_by)
     values ($1, $2, $3, $4, 'Bildkraut', 1, 2, 100, 'height', 'v', 'e', 'user')`,
    [species.id, genus, species.name.split(" ")[1], species.name],
  );
}

async function ask(sub: string | null, speciesId: string) {
  const r = await app.request(`/pokedex/species/${speciesId}/picture`, {
    headers: sub === null ? {} : { authorization: `Bearer valid:${sub}` },
  });
  return { status: r.status, body: (await r.json()) as unknown };
}

beforeAll(async () => {
  database = await createFileDatabase("pflanzendex_pok_picture");
  pool = openPool(database.ownerUrl);
  admin = openPool(database.fixtureUrl, true);
  await migrate(pool);
  app = createApp({ reviewer, pool });
  // The first request of each keeper creates its account.
  await ask(subA, randomUUID());
  await ask(subB, randomUUID());
  for (const species of [stored, built, bare]) await proposal(subA, species);
  await proposal(subB, foreign);
  await new TaxonomyPostgres(pool).replace({
    fingerprint: genus,
    builtAt: "2026-10-06T10:00:00Z",
    taxa: [taxon(stored.name), taxon(built.name), taxon(foreign.name)],
    failures: [],
  });
  await new TaxonImagesPostgres(pool).save({
    latinName: stored.name,
    ...file,
    license: "CC-BY-SA-3.0-DE",
    author: "Anna Beispiel",
    retrievedAt: "2026-10-06T10:00:00Z",
  });
}, 120_000);

afterAll(async () => {
  await pool.end();
  await admin.end();
  await database?.drop();
});

describe("US-POK-03 the catalog picture of one species for its profile", () => {
  it("US-POK-03 answers the stored picture with file page, license, author and the article", async () => {
    expect(await ask(subA, stored.id)).toEqual({
      status: 200,
      body: {
        picture: {
          imageUrl: file.imageUrl,
          imageSourceUrl: page(stored.name),
          imageCredit: {
            fileUrl: file.fileUrl,
            license: "CC-BY-SA-3.0-DE",
            author: "Anna Beispiel",
          },
        },
      },
    });
  });

  it("US-POK-03 without a stored license the picture of the build keeps its article and claims none", async () => {
    expect(await ask(subA, built.id)).toEqual({
      status: 200,
      body: {
        picture: {
          imageUrl: thumb(built.name),
          imageSourceUrl: page(built.name),
          imageCredit: null,
        },
      },
    });
  });

  it("US-POK-03 a species the catalog has no picture for answers null (P-08)", async () => {
    expect(await ask(subA, bare.id)).toEqual({ status: 200, body: { picture: null } });
  });

  it("US-POK-03 a foreign proposal and an unknown id answer 404 species.not_found (P-04)", async () => {
    for (const id of [foreign.id, randomUUID(), "no-id"]) {
      expect(await ask(subA, id)).toMatchObject({
        status: 404,
        body: { error: { code: "species.not_found" } },
      });
    }
    expect(await ask(subB, foreign.id)).toMatchObject({ status: 200 });
  });

  it("US-POK-03 without a sign-in the request is refused with the error shape", async () => {
    expect(await ask(null, stored.id)).toMatchObject({
      status: 401,
      body: { error: { code: expect.any(String) } },
    });
  });
});
