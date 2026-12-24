import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { migrate, openOwnerPool, withAccount } from "../kernel/index.ts";
import { TaxonImagesPostgres, type TaxonImageRecord } from "./taxonomy.images.ts";
import { TaxonomyPostgres, type TaxonRecord, type TaxonomyRecord } from "./taxonomy.ts";

// US-POK-03, FR-POK-07: the stored catalog pictures with source and license in real PostgreSQL (`make db-up`).
let pool: Pool;
let tree: TaxonomyPostgres;
let images: TaxonImagesPostgres;
const provenance = {
  source: "opentree",
  url: "https://api.opentreeoflife.org/v3",
  retrievedAt: "2026-10-06T10:00:00Z",
};
const taxon = (latinName: string, acceptedName: string, imageUrl: string | null): TaxonRecord => ({
  latinName,
  lineage: {
    ottId: 1,
    acceptedName,
    genus: acceptedName.split(" ")[0] as string,
    family: "Moraceae",
    order: "Rosales",
    provenance,
  },
  text: {
    language: "de",
    text: "Eine Art.",
    imageUrl,
    pageUrl: `https://de.wikipedia.org/wiki/${acceptedName.replace(" ", "_")}`,
    provenance: { ...provenance, source: "wikipedia" },
  },
  genusSpeciesCount: null,
  natureRarity: { iucn: null, occurrences: null, gbifKey: null },
});
const build = (fingerprint: string, taxa: readonly TaxonRecord[]): TaxonomyRecord => ({
  fingerprint,
  builtAt: "2026-10-06T10:00:00Z",
  taxa,
  failures: [{ latinName: "Nonexistus plantus", reason: "taxonomy.no_match" }],
});
const stored = (latinName: string, extra: Partial<TaxonImageRecord> = {}): TaxonImageRecord => ({
  latinName,
  imageUrl: `https://upload.wikimedia.org/wikipedia/commons/a/ab/${latinName.replace(" ", "_")}.jpg`,
  fileUrl: `https://commons.wikimedia.org/wiki/File:${latinName.replace(" ", "_")}.jpg`,
  license: "CC-BY-SA-4.0",
  author: "Anna Beispiel",
  retrievedAt: "2026-12-18T10:00:00Z",
  ...extra,
});
const BUILD_IMAGE = "https://upload.wikimedia.org/wikipedia/commons/b/bb/Build.jpg";

beforeAll(async () => {
  pool = openOwnerPool();
  await migrate(pool);
  tree = new TaxonomyPostgres(pool);
  images = new TaxonImagesPostgres(pool);
});
beforeEach(async () => {
  await pool.query("delete from taxon_image");
  await pool.query("delete from taxon");
});
afterAll(async () => {
  await pool.query("delete from taxon_image");
  await pool.query("delete from taxon");
  await pool.end();
});

describe("US-POK-03 stored catalog pictures with source and license", () => {
  it("US-POK-03 the card prefers the stored picture and carries its credit", async () => {
    await tree.replace(build("f1", [taxon("Ficus benjamina", "Ficus benjamina", BUILD_IMAGE)]));
    await images.save(stored("Ficus benjamina"));
    const [card] = await tree.tree();
    expect(card).toMatchObject({
      imageUrl: "https://upload.wikimedia.org/wikipedia/commons/a/ab/Ficus_benjamina.jpg",
      imageCredit: {
        fileUrl: "https://commons.wikimedia.org/wiki/File:Ficus_benjamina.jpg",
        license: "CC-BY-SA-4.0",
        author: "Anna Beispiel",
      },
      // The article stays the source of the text.
      pageUrl: "https://de.wikipedia.org/wiki/Ficus_benjamina",
    });
  });

  it("US-POK-03 a species without a stored picture keeps the picture of the build, with no license (link only)", async () => {
    await tree.replace(build("f1", [taxon("Ficus benjamina", "Ficus benjamina", BUILD_IMAGE)]));
    const [card] = await tree.tree();
    expect(card).toMatchObject({ imageUrl: BUILD_IMAGE, imageCredit: null });
  });

  it("US-POK-03 P-08 a species with no picture anywhere has none, no license and no author", async () => {
    await tree.replace(build("f1", [taxon("Ficus benjamina", "Ficus benjamina", null)]));
    const [card] = await tree.tree();
    expect(card).toMatchObject({ imageUrl: null, imageCredit: null });
  });

  it("US-POK-03 an unknown author stays null and is never invented (P-08)", async () => {
    await tree.replace(build("f1", [taxon("Ficus benjamina", "Ficus benjamina", null)]));
    await images.save(stored("Ficus benjamina", { author: null }));
    const [card] = await tree.tree();
    expect(card?.imageCredit).toEqual({
      fileUrl: "https://commons.wikimedia.org/wiki/File:Ficus_benjamina.jpg",
      license: "CC-BY-SA-4.0",
      author: null,
    });
  });

  it("US-POK-03 a rebuilt tree keeps the stored pictures (the build replaces only `taxon`)", async () => {
    await tree.replace(build("f1", [taxon("Ficus benjamina", "Ficus benjamina", null)]));
    await images.save(stored("Ficus benjamina"));
    await tree.replace(build("f2", [taxon("Ficus benjamina", "Ficus benjamina", null)]));
    const [card] = await tree.tree();
    expect(card?.imageCredit?.license).toBe("CC-BY-SA-4.0");
  });

  it("US-POK-03 a species the tree did not resolve shows its stored picture with its credit and no article", async () => {
    await tree.replace(build("f1", [taxon("Ficus benjamina", "Ficus benjamina", null)]));
    // "Nonexistus plantus" has an unresolved row, "Absens plantus" has no row: the backfill fills both.
    await images.save(stored("Nonexistus plantus"));
    await images.save(stored("Absens plantus"));
    const found = await tree.picturesOf(["Nonexistus plantus", "Absens plantus", "No picture"]);
    expect([...found.keys()].sort()).toEqual(["Absens plantus", "Nonexistus plantus"]);
    for (const name of found.keys()) {
      expect(found.get(name)).toEqual({
        imageUrl: stored(name).imageUrl,
        imageSourceUrl: null,
        imageCredit: {
          fileUrl: stored(name).fileUrl,
          license: "CC-BY-SA-4.0",
          author: "Anna Beispiel",
        },
      });
    }
  });

  it("US-QS-32 US-POK-03 the pictures of the given names carry their credit, and a name with no resolved row and no stored picture is missing", async () => {
    await tree.replace(
      build("f1", [
        taxon("Ficus benjamina", "Ficus benjamina", null),
        taxon("Ficus elastica", "Ficus elastica", BUILD_IMAGE),
      ]),
    );
    await images.save(stored("Ficus benjamina"));
    const found = await tree.picturesOf([
      "Ficus benjamina",
      "Ficus elastica",
      "Nonexistus plantus",
    ]);
    expect([...found.keys()].sort()).toEqual(["Ficus benjamina", "Ficus elastica"]);
    expect(found.get("Ficus benjamina")).toMatchObject({
      imageUrl: "https://upload.wikimedia.org/wikipedia/commons/a/ab/Ficus_benjamina.jpg",
      imageSourceUrl: "https://de.wikipedia.org/wiki/Ficus_benjamina",
      imageCredit: { license: "CC-BY-SA-4.0", author: "Anna Beispiel" },
    });
    expect(found.get("Ficus elastica")).toMatchObject({ imageUrl: BUILD_IMAGE, imageCredit: null });
    expect((await tree.picturesOf([])).size).toBe(0);
  });

  it("FR-POK-13 US-POK-03 a stored picture changes the version of the tree, so the cards cache reads it again", async () => {
    expect(await tree.version()).toBeNull();
    await tree.replace(build("f1", [taxon("Ficus benjamina", "Ficus benjamina", null)]));
    const before = await tree.version();
    expect(before).toMatch(/^f1@/);
    expect(await tree.version()).toBe(before);
    await images.save(stored("Ficus benjamina"));
    const after = await tree.version();
    expect(after).not.toBe(before);
    expect(after).toMatch(/^f1@/);
  });

  it("US-POK-03 the backfill lists the catalog names without a picture, with the accepted name to look them up by", async () => {
    await tree.replace(
      build("f1", [
        taxon("Sansevieria trifasciata", "Dracaena trifasciata", null),
        taxon("Ficus benjamina", "Ficus benjamina", null),
      ]),
    );
    await images.save(stored("Ficus benjamina"));
    expect(
      await images.missing([
        "Ficus benjamina",
        "Sansevieria trifasciata",
        "Nonexistus plantus",
        "Not in tree",
      ]),
    ).toEqual([
      { latinName: "Sansevieria trifasciata", lookupName: "Dracaena trifasciata" },
      // An unresolved or unknown name is looked up by itself.
      { latinName: "Nonexistus plantus", lookupName: "Nonexistus plantus" },
      { latinName: "Not in tree", lookupName: "Not in tree" },
    ]);
    expect(await images.missing([])).toEqual([]);
  });

  it("US-POK-03 saving again keeps the first picture: a rerun only fills gaps", async () => {
    await images.save(stored("Ficus benjamina"));
    await images.save(stored("Ficus benjamina", { license: "CC0-1.0", author: "Other" }));
    const r = await pool.query("select license, author from taxon_image");
    expect(r.rows).toEqual([{ license: "CC-BY-SA-4.0", author: "Anna Beispiel" }]);
  });

  it("US-POK-03 US-WUN-04 the table takes public domain and every CC BY and CC BY-SA version", async () => {
    const free = ["PD", "CC0-1.0", "CC-BY-2.0", "CC-BY-2.5", "CC-BY-SA-3.0-DE", "CC-BY-SA-4.0"];
    for (const [i, license] of free.entries())
      await images.save(stored(`Free ${i}`, { license: license as "PD" }));
    const r = await pool.query("select license from taxon_image order by latin_name");
    expect(r.rows.map((row) => row.license)).toEqual(free);
  });

  it("US-POK-03 P-08 the table refuses a license that is not free, a foreign host and a cut author", async () => {
    for (const license of ["CC-BY-NC-4.0", "CC-BY-ND-2.0", "CC-BY", "GFDL", ""])
      await expect(images.save(stored("A b", { license: license as "PD" }))).rejects.toThrow(
        /taxon_image_license_check/,
      );
    await expect(
      images.save(stored("A b", { imageUrl: "https://example.com/a.jpg" })),
    ).rejects.toThrow(/taxon_image_image_url_check/);
    await expect(
      images.save(stored("A b", { fileUrl: "https://de.wikipedia.org/wiki/Datei:A.jpg" })),
    ).rejects.toThrow(/taxon_image_file_page_url_check/);
    await expect(images.save(stored("A b", { author: "x".repeat(101) }))).rejects.toThrow(
      /taxon_image_author_check/,
    );
    await expect(images.save(stored("A b", { author: "" }))).rejects.toThrow(
      /taxon_image_author_check/,
    );
  });

  it("US-POK-03 FR-POK-03 the application role may read the pictures but never insert, update or delete them", async () => {
    await images.save(stored("Ficus benjamina"));
    const account = randomUUID();
    await withAccount(pool, account, (c) =>
      c.query("insert into account (id) values ($1)", [account]),
    );
    const read = await withAccount(pool, account, (c) => c.query("select 1 from taxon_image"));
    expect(read.rowCount).toBe(1);
    await expect(
      withAccount(pool, account, (c) =>
        c.query(
          `insert into taxon_image (latin_name, image_url, file_page_url, license, retrieved_at)
           values ('Hand made', 'https://upload.wikimedia.org/a.jpg', 'https://commons.wikimedia.org/wiki/File:A.jpg', 'CC0-1.0', now())`,
        ),
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(
      withAccount(pool, account, (c) => c.query("update taxon_image set author = 'Hand'")),
    ).rejects.toThrow(/permission denied/);
    await expect(
      withAccount(pool, account, (c) => c.query("delete from taxon_image")),
    ).rejects.toThrow(/permission denied/);
  });
});
