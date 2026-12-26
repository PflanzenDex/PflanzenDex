import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { migrate, openOwnerPool, withAccount } from "../kernel/index.ts";
import { TaxonomyPostgres, type TaxonRecord, type TaxonomyRecord } from "./taxonomy.ts";

// US-POK-03, FR-POK-03: the taxonomy tree in real PostgreSQL (`make db-up`).
let pool: Pool;
let store: TaxonomyPostgres;
const provenance = {
  source: "opentree",
  url: "https://api.opentreeoflife.org/v3",
  retrievedAt: "2026-10-06T10:00:00Z",
};
const build = (fingerprint: string, extra: Partial<TaxonomyRecord> = {}): TaxonomyRecord => ({
  fingerprint,
  builtAt: "2026-10-06T10:00:00Z",
  taxa: [
    {
      latinName: "Ficus benjamina",
      lineage: {
        ottId: 1,
        acceptedName: "Ficus benjamina",
        genus: "Ficus",
        family: "Moraceae",
        order: "Rosales",
        provenance,
      },
      text: {
        language: "de",
        text: "Eine Art.",
        imageUrl: null,
        pageUrl: "https://de.wikipedia.org/wiki/Ficus_benjamina",
        provenance: { ...provenance, source: "wikipedia" },
      },
      genusSpeciesCount: null,
      natureRarity: { iucn: null, occurrences: null, gbifKey: null },
    },
  ],
  failures: [{ latinName: "Nonexistus plantus", reason: "taxonomy.no_match" }],
  ...extra,
});

beforeAll(async () => {
  pool = openOwnerPool();
  await migrate(pool);
  store = new TaxonomyPostgres(pool);
});
beforeEach(async () => {
  await pool.query("delete from taxon");
});
afterAll(async () => {
  await pool.query("delete from taxon");
  await pool.end();
});

describe("US-POK-03 taxonomy tree in the database", () => {
  it("US-POK-03 stores resolved species with their sources and failures with their reason", async () => {
    expect(await store.fingerprint()).toBeNull();
    await store.replace(build("f1"));
    expect(await store.fingerprint()).toBe("f1");
    const r = await pool.query("select * from taxon order by latin_name");
    expect(r.rows[0]).toMatchObject({
      latin_name: "Ficus benjamina",
      status: "resolved",
      family: "Moraceae",
      order_name: "Rosales",
      genus_species_count: null,
    });
    expect(r.rows[0].provenance).toMatchObject({
      lineage: { source: "opentree" },
      text: { source: "wikipedia" },
    });
    expect(r.rows[1]).toMatchObject({
      latin_name: "Nonexistus plantus",
      status: "unresolved",
      failure_code: "taxonomy.no_match",
      genus: null,
    });
  });

  it("US-POK-03 replaces the whole tree atomically: a failing replacement keeps the previous tree", async () => {
    await store.replace(build("f1"));
    const [first] = build("x").taxa;
    const bad = {
      ...(first as TaxonRecord),
      genusSpeciesCount: { value: 0, provenance },
    };
    const broken = build("f2", { taxa: [bad] });
    await expect(store.replace(broken)).rejects.toThrow();
    expect(await store.fingerprint()).toBe("f1");
    expect((await pool.query("select count(*)::int as n from taxon")).rows[0].n).toBe(2);
  });

  it("US-POK-03 FR-POK-03 the application role may read the tree but never write it", async () => {
    await store.replace(build("f1"));
    const account = randomUUID();
    await withAccount(pool, account, (c) =>
      c.query("insert into account (id) values ($1)", [account]),
    );
    const read = await withAccount(pool, account, (c) => c.query("select 1 from taxon"));
    expect(read.rowCount).toBe(2);
    await expect(
      withAccount(pool, account, (c) => c.query("update taxon set family = 'Hand'")),
    ).rejects.toThrow(/permission denied/);
    await expect(withAccount(pool, account, (c) => c.query("delete from taxon"))).rejects.toThrow(
      /permission denied/,
    );
  });

  it("US-POK-01 reads the resolved tree for the cards, never the unresolved rows", async () => {
    await store.replace(build("f1"));
    expect(await store.tree()).toEqual([
      {
        latinName: "Ficus benjamina",
        genus: "Ficus",
        family: "Moraceae",
        order: "Rosales",
        summary: "Eine Art.",
        summaryLanguage: "de",
        imageUrl: null,
        imageCredit: null,
        pageUrl: "https://de.wikipedia.org/wiki/Ficus_benjamina",
        genusSpeciesCount: null,
        natureRarity: { iucn: null, occurrences: null, gbifKey: null },
      },
    ]);
  });
});

describe("US-POK-13 rarity in nature in the database", () => {
  const gbif = {
    source: "gbif",
    url: "https://api.gbif.org/v1/x",
    retrievedAt: "2026-10-16T10:00:00Z",
  };
  const withRarity = (natureRarity: TaxonRecord["natureRarity"]): TaxonomyRecord => {
    const base = build("f1");
    return { ...base, taxa: [{ ...(base.taxa[0] as TaxonRecord), natureRarity }] };
  };

  it("US-POK-13 stores category and count with their sources and the GBIF species key, and returns them for the cards", async () => {
    await store.replace(
      withRarity({
        iucn: { category: "VU", provenance: gbif },
        occurrences: { count: 1231, provenance: gbif },
        gbifKey: 42,
      }),
    );
    const [card] = await store.tree();
    expect(card?.natureRarity).toEqual({
      iucn: { category: "VU", url: gbif.url, retrievedAt: gbif.retrievedAt },
      occurrences: { count: 1231, url: gbif.url, retrievedAt: gbif.retrievedAt },
      gbifKey: 42,
    });
    const r = await pool.query("select nature_gbif_key from taxon where status = 'resolved'");
    expect(r.rows).toEqual([{ nature_gbif_key: "42" }]);
  });

  it("US-POK-13 keeps unknown as NULL and never invents a value (P-08)", async () => {
    await store.replace(withRarity({ iucn: null, occurrences: null, gbifKey: null }));
    const [card] = await store.tree();
    expect(card?.natureRarity).toEqual({ iucn: null, occurrences: null, gbifKey: null });
    const r = await pool.query(
      "select nature_iucn_category, nature_gbif_occurrences, nature_gbif_key from taxon where status = 'resolved'",
    );
    expect(r.rows).toEqual([
      { nature_iucn_category: null, nature_gbif_occurrences: null, nature_gbif_key: null },
    ]);
  });

  it("US-POK-13 keeps the GBIF species key of a species that has no category and no count", async () => {
    await store.replace(withRarity({ iucn: null, occurrences: null, gbifKey: 7 }));
    const [card] = await store.tree();
    expect(card?.natureRarity).toEqual({ iucn: null, occurrences: null, gbifKey: 7 });
  });

  it("US-POK-13 rejects a category outside the known list, a count of 0 and a key that is not positive", async () => {
    await expect(
      store.replace(
        withRarity({
          iucn: { category: "XX" as "LC", provenance: gbif },
          occurrences: null,
          gbifKey: null,
        }),
      ),
    ).rejects.toThrow();
    await expect(
      store.replace(
        withRarity({ iucn: null, occurrences: { count: 0, provenance: gbif }, gbifKey: null }),
      ),
    ).rejects.toThrow();
    await expect(
      store.replace(withRarity({ iucn: null, occurrences: null, gbifKey: 0 })),
    ).rejects.toThrow(/taxon_nature_gbif_key_check/);
  });

  it("US-POK-13 no unresolved row carries a GBIF species key", async () => {
    await store.replace(build("f1"));
    await expect(
      pool.query("update taxon set nature_gbif_key = 5 where status = 'unresolved'"),
    ).rejects.toThrow(/taxon_nature_gbif_key_check/);
  });
});

// The backfill of migration 0016: rows of an older build have no key column value; it is taken from their two stored
// source addresses only where they are exactly the address that the build makes from the key (P-08).
describe("US-POK-13 GBIF species key of rows of an older build (migration 0016)", () => {
  const url = (key: number) => `https://api.gbif.org/v1/species/${key}/iucnRedListCategory`;
  const countUrl = (key: number) => `https://api.gbif.org/v1/occurrence/count?taxonKey=${key}`;
  const entry = (u: string) => ({ source: "gbif", url: u, retrievedAt: "2026-10-16T10:00:00Z" });
  const insert = (name: string, status: string, group: Record<string, unknown>) =>
    pool.query(
      `insert into taxon (latin_name, status, failure_code, accepted_name, genus, provenance, catalog_fingerprint, built_at)
       values ($1, $2, $3, $4, $5, $6, 'old', now())`,
      [
        name,
        status,
        status === "resolved" ? null : "taxonomy.no_match",
        status === "resolved" ? name : null,
        status === "resolved" ? "Genus" : null,
        JSON.stringify(group),
      ],
    );
  const keys = async () =>
    Object.fromEntries(
      (
        await pool.query("select latin_name, nature_gbif_key from taxon order by latin_name")
      ).rows.map((r) => [r.latin_name, r.nature_gbif_key]),
    );

  const migrationText = () =>
    readFileSync(
      join(
        dirname(fileURLToPath(import.meta.url)),
        "../../migrations/0016_pokedex_taxon_gbif_key.sql",
      ),
      "utf8",
    );

  // The runner applies a file in one transaction; the column is dropped first, so the file runs as on an older tree.
  async function rerunMigration(): Promise<void> {
    const client = await pool.connect();
    try {
      await client.query("begin");
      await client.query("alter table taxon drop column nature_gbif_key");
      await client.query(migrationText());
      await client.query("commit");
      await client.query("reset lock_timeout; reset statement_timeout");
    } catch (error) {
      await client.query("rollback");
      throw error;
    } finally {
      client.release();
    }
  }

  it("US-POK-13 takes the key from the stored addresses only where they agree and fit exactly", async () => {
    await insert("Both urls", "resolved", {
      iucn: entry(url(11)),
      occurrences: entry(countUrl(11)),
    });
    await insert("Only count", "resolved", { occurrences: entry(countUrl(12)) });
    await insert("Only category", "resolved", { iucn: entry(url(13)) });
    await insert("Disagree", "resolved", {
      iucn: entry(url(14)),
      occurrences: entry(countUrl(15)),
    });
    await insert("Foreign host", "resolved", {
      occurrences: entry(`https://example.org/v1/species/16/iucnRedListCategory`),
    });
    await insert("Trailing path", "resolved", { iucn: entry(`${url(17)}/x`) });
    await insert("Zero key", "resolved", { iucn: entry(url(0)) });
    await insert("No value", "resolved", { lineage: entry("https://api.opentreeoflife.org/v3") });
    await insert("Failed", "unresolved", { iucn: entry(url(18)) });
    await rerunMigration();
    expect(await keys()).toEqual({
      "Both urls": "11",
      "Only count": "12",
      "Only category": "13",
      Disagree: null,
      "Foreign host": null,
      "Trailing path": null,
      "Zero key": null,
      "No value": null,
      Failed: null,
    });
  });

  it("US-POK-13 leaves a key that the build wrote and runs again without a change", async () => {
    await insert("Built", "resolved", { iucn: entry(url(21)) });
    await rerunMigration();
    await pool.query("update taxon set nature_gbif_key = 99 where latin_name = 'Built'");
    const text = migrationText();
    await pool.query(text.slice(text.indexOf("UPDATE public.taxon")));
    expect(await keys()).toEqual({ Built: "99" });
  });
});

describe("NFR-12 statistics of the taxon table", () => {
  it("NFR-12 the replacement runs ANALYZE on taxon, so the planner sees the new tree", async () => {
    const analyses = async () => {
      await pool.query("select pg_stat_clear_snapshot()");
      const r = await pool.query<{ n: string }>(
        "select analyze_count::text as n from pg_stat_user_tables where relname = 'taxon'",
      );
      return Number(r.rows[0]?.n ?? 0);
    };
    const before = await analyses();
    await store.replace(build("f1"));
    // The backend reports its statistics when it goes idle (about a second): poll for the new count.
    let after = await analyses();
    for (let i = 0; i < 60 && after === before; i++) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      after = await analyses();
    }
    expect(after).toBeGreaterThan(before);
  });

  it("FR-POK-13 the version of the stored tree names its build and changes with every build", async () => {
    expect(await store.version()).toBeNull();
    await store.replace(build("f1"));
    const first = await store.version();
    expect(first).toContain("f1");
    await store.replace(build("f2"));
    const second = await store.version();
    expect(second).toContain("f2");
    expect(second).not.toBe(first);
    // The same names built again at another time are another version: a build never reuses an older one's key.
    await store.replace(build("f2", { builtAt: "2026-10-07T10:00:00Z" }));
    expect(await store.version()).not.toBe(second);
  });
});

describe("US-QS-32 catalog pictures of the match cards in the database", () => {
  const pictureUrl = "https://upload.wikimedia.org/wikipedia/commons/1/1f/Ficus_benjamina.jpg";
  const withPicture = (imageUrl: string | null): TaxonomyRecord => {
    const base = build("f1");
    const taxon = base.taxa[0] as TaxonRecord;
    const text = taxon.text as NonNullable<TaxonRecord["text"]>;
    return { ...base, taxa: [{ ...taxon, text: { ...text, imageUrl } }] };
  };

  it("US-QS-32 returns the catalog picture and its Wikipedia page for a resolved Latin name", async () => {
    await store.replace(withPicture(pictureUrl));
    const pictures = await store.picturesOf(["Ficus benjamina"]);
    expect(pictures.get("Ficus benjamina")).toEqual({
      imageUrl: pictureUrl,
      imageSourceUrl: "https://de.wikipedia.org/wiki/Ficus_benjamina",
      // The picture of the build has no license: the article link is its only credit.
      imageCredit: null,
    });
  });

  it("US-QS-32 leaves a name without a resolved row out of the map, so its card shows no picture", async () => {
    await store.replace(withPicture(pictureUrl));
    const pictures = await store.picturesOf([
      "Nonexistus plantus",
      "Unknown species",
      "Ficus benjamina",
    ]);
    expect(pictures.has("Nonexistus plantus")).toBe(false);
    expect(pictures.has("Unknown species")).toBe(false);
    expect([...pictures.keys()]).toEqual(["Ficus benjamina"]);
  });

  it("US-QS-32 returns an empty map for an empty list of names", async () => {
    await store.replace(withPicture(null));
    const pictures = await store.picturesOf([]);
    expect(pictures).toBeInstanceOf(Map);
    expect(pictures.size).toBe(0);
  });
});
