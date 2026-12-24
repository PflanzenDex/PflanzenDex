import { randomUUID } from "node:crypto";
import { IMAGE_BACKFILL_JOB_TYPE, appError, failed, ok } from "@pflanzendex/core";
import type { JobRow, SourceClient, SourceOutcome, SourceRequest } from "@pflanzendex/core";
import {
  ReviewPostgres,
  migrate,
  openFixturePool,
  openOwnerPool,
  withAccount,
} from "@pflanzendex/db";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  checkTaxonImages,
  scheduleTaxonImageChecks,
  taxonImageJobHandlers,
  taxonImagesEnabled,
} from "./taxon-images";

// US-POK-03, FR-POK-07 (issue 2979): the picture backfill job against real PostgreSQL; the sources are a fake (no network).
// It reads the approved catalog and writes `taxon_image`. The species of the test is unique per run; the shared test
// database may hold approved species of other tests, which the fake answers "no article", so they stay without a picture.
let pool: Pool;
let admin: Pool;
const account = randomUUID();
const operator = randomUUID();
const speciesId = randomUUID();
const laterId = randomUUID();
const genus = `Pictus${randomUUID()
  .replace(/[^a-z]/g, "")
  .slice(0, 8)}`;
const latinName = `${genus} imagei`;
// Sorted behind `latinName`; its Wikipedia article is missing, so it stays without a picture.
const laterName = `${genus} zetai`;
// Far in the future: the jobs of other test files (clock 2030) never pick the order up.
const FUTURE = () => new Date("2040-01-01T00:00:00Z");
const T = "2026-12-18T10:00:00.000Z";
const UPLOAD = `https://upload.wikimedia.org/wikipedia/commons/a/ab/${genus}_imagei.jpg`;
const FILE_PAGE = `https://commons.wikimedia.org/wiki/File:${genus}_imagei.jpg`;

const found = (source: SourceRequest["source"], data: unknown) =>
  ok<SourceOutcome>({
    kind: "found",
    data,
    cached: false,
    provenance: { source, url: `https://example.test/${source}`, retrievedAt: T },
  });
const missing = (source: SourceRequest["source"]) =>
  ok<SourceOutcome>({
    kind: "not_found",
    cached: false,
    provenance: { source, url: "https://example.test", retrievedAt: T },
  });

function sourcesOf(options: { wikipediaFails?: boolean } = {}) {
  const seen: SourceRequest[] = [];
  const client: SourceClient = {
    async get(r) {
      seen.push(r);
      const mine =
        r.path.includes(`${genus}_imagei`) || JSON.stringify(r.query ?? {}).includes(genus);
      if (r.source === "wikipedia") {
        if (!mine) return missing("wikipedia");
        if (options.wikipediaFails) return failed(appError("source.unavailable"));
        return r.language === "de"
          ? found("wikipedia", {
              wikibase_item: "Q1",
              extract: "Eine Art.",
              content_urls: { desktop: { page: "https://de.wikipedia.org/wiki/X" } },
              originalimage: { source: UPLOAD },
            })
          : missing("wikipedia");
      }
      if (r.source === "wikidata")
        return found("wikidata", {
          entities: {
            Q1: { claims: { P105: [{ mainsnak: { datavalue: { value: { id: "Q7432" } } } }] } },
          },
        });
      return found("commons", {
        query: {
          pages: {
            "1": {
              imageinfo: [
                {
                  url: UPLOAD,
                  descriptionurl: FILE_PAGE,
                  extmetadata: {
                    LicenseShortName: { value: "CC BY-SA 4.0" },
                    Artist: { value: '<a href="//c">Anna Beispiel</a>' },
                  },
                },
              ],
            },
          },
        },
      });
    },
  };
  return { client, seen };
}

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  await migrate(pool);
  await admin.query("insert into account (id) values ($1)", [account]);
  await admin.query("insert into account (id) values ($1)", [operator]);
  await admin.query("insert into account_role (account, role) values ($1, 'operator')", [operator]);
  await approve(speciesId, "imagei", latinName);
  await approve(laterId, "zetai", laterName);
});

/** A proposal that the operator approves through the real review path (TE-08). */
async function approve(id: string, epithet: string, name: string) {
  await admin.query(
    `insert into review_case (account_id, object_kind, object_id, status) values ($1, 'species', $2, 'proposal')`,
    [account, id],
  );
  await admin.query(
    `insert into species (id, genus, epithet, latin_name, difficulty, standard_level, light_demand_lux,
       growth_measure, etiolation_signs, success_criteria, created_by)
     values ($1, $2, $3, $4, 1, 2, 100, 'height', 'v', 'e', 'user')`,
    [id, genus, epithet, name],
  );
  const v = await withAccount(pool, operator, (c) =>
    c.query<{ id: string }>("select id from review_case where object_id = $1", [id]),
  );
  await new ReviewPostgres(pool).decide(operator, v.rows[0]?.id ?? "", "reviewed", null);
}
afterAll(async () => {
  try {
    await admin.query("delete from job where type = $1", [IMAGE_BACKFILL_JOB_TYPE]);
    await admin.query("delete from taxon_image where latin_name = $1", [latinName]);
    await admin.query("delete from species where id = any($1)", [[speciesId, laterId]]);
    await admin.query("delete from review_case where object_id = any($1)", [[speciesId, laterId]]);
    await admin.query("delete from account where id = any($1)", [[account, operator]]);
  } finally {
    await pool.end();
    await admin.end();
  }
});

// A run that starts at the species of this test (`genus` sorts right before them), on its first attempt.
const jobOf = (attempts: number) =>
  ({ type: IMAGE_BACKFILL_JOB_TYPE, attempts, payload: { after: genus } }) as unknown as JobRow;
const job = jobOf(1);
const stored = () =>
  admin.query("select * from taxon_image where latin_name = $1", [latinName]).then((r) => r.rows);

describe("US-POK-03 the switch of the picture backfill", () => {
  it("US-POK-03 only TAXON_IMAGES=on starts it; unset, empty and off keep it off; any other value stops the start (P-10)", () => {
    expect(taxonImagesEnabled({})).toBe(false);
    expect(taxonImagesEnabled({ TAXON_IMAGES: "" })).toBe(false);
    expect(taxonImagesEnabled({ TAXON_IMAGES: " off " })).toBe(false);
    expect(taxonImagesEnabled({ TAXON_IMAGES: "on" })).toBe(true);
    expect(() => taxonImagesEnabled({ TAXON_IMAGES: "yes" })).toThrow(
      /TAXON_IMAGES must be "on" or "off"/,
    );
  });

  it("US-POK-03 with the switch off the daily check is not started: it returns at once, without a check or a timer", () => {
    expect(scheduleTaxonImageChecks(pool, false)).toBeUndefined();
  });
});

describe("US-POK-03 the picture backfill job", () => {
  it("US-POK-03 a source failure for the species throws its error code and stores nothing for it", async () => {
    const handler = taxonImageJobHandlers({
      pool,
      sources: sourcesOf({ wikipediaFails: true }).client,
    })[IMAGE_BACKFILL_JOB_TYPE];
    await expect(handler?.(job, FUTURE())).rejects.toThrow(`${latinName}: source.unavailable`);
    expect(await stored()).toEqual([]);
  });

  it("US-POK-03 queues one job under one dedupe key, then the job stores the picture with its license and author", async () => {
    expect(await checkTaxonImages(pool, FUTURE)).toBe("queued");
    expect(await checkTaxonImages(pool, FUTURE)).toBe("queued");
    const open = await admin.query(
      "select 1 from job where type = $1 and status = 'queued' and dedupe_key = 'images'",
      [IMAGE_BACKFILL_JOB_TYPE],
    );
    expect(open.rowCount).toBe(1);

    const { client } = sourcesOf();
    await taxonImageJobHandlers({ pool, sources: client })[IMAGE_BACKFILL_JOB_TYPE]?.(
      job,
      FUTURE(),
    );
    const [row] = await stored();
    expect(row).toMatchObject({
      latin_name: latinName,
      image_url: UPLOAD,
      file_page_url: FILE_PAGE,
      license: "CC-BY-SA-4.0",
      author: "Anna Beispiel",
    });
    expect(new Date(row.retrieved_at).toISOString()).toBe(FUTURE().toISOString());
  });

  it("US-POK-03 a rerun leaves the stored picture alone and does not ask for the species again (idempotent)", async () => {
    const { client, seen } = sourcesOf();
    await taxonImageJobHandlers({ pool, sources: client })[IMAGE_BACKFILL_JOB_TYPE]?.(
      job,
      new Date("2040-01-02T00:00:00.000Z"),
    );
    expect(seen.some((r) => r.path.includes(`${genus}_imagei`))).toBe(false);
    const rows = await stored();
    expect(rows).toHaveLength(1);
    expect(new Date(rows[0].retrieved_at).toISOString()).toBe(FUTURE().toISOString());
  });

  it("US-POK-03 a run takes one slice and orders the run for the rest once, so it ends inside the job lease", async () => {
    await admin.query("delete from taxon_image where latin_name = $1", [latinName]);
    const ordered = async (attempts: number) => {
      await admin.query("delete from job where type = $1", [IMAGE_BACKFILL_JOB_TYPE]);
      const { client, seen } = sourcesOf();
      await taxonImageJobHandlers({ pool, sources: client, batch: 1 })[IMAGE_BACKFILL_JOB_TYPE]?.(
        jobOf(attempts),
        FUTURE(),
      );
      expect(seen.some((r) => r.path.includes("zetai"))).toBe(false);
      const open = await admin.query("select dedupe_key, payload from job where type = $1", [
        IMAGE_BACKFILL_JOB_TYPE,
      ]);
      return open.rows;
    };
    expect(await ordered(1)).toEqual([
      { dedupe_key: `images:after:${latinName}`, payload: { after: latinName } },
    ]);
    // A retry of the same run starts no second pass.
    await admin.query("delete from taxon_image where latin_name = $1", [latinName]);
    expect(await ordered(2)).toEqual([]);
  });
});
