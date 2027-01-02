import { readFileSync } from "node:fs";
import {
  ATTRIBUTE_FILL_JOB_TYPE,
  CATALOG_FILL_JOB_TYPE,
  IMAGE_BACKFILL_JOB_TYPE,
  JOB_LIMITS,
} from "@pflanzendex/core";
import type { Pool, PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrate, openOwnerPool } from "../kernel/index.ts";

// US-DEV-06, FR-DEV-07: the reading of a release's data state is the SQL of the runbook, which the operator pastes into
// psql. It runs here word for word, against job rows in a temporary table that stands in for `job` until the rollback,
// so the rows of other tests neither count nor get lost.
const RUNBOOK = new URL(
  "../../../../../docs/guides/operations/release-and-rollback.md",
  import.meta.url,
);

function dataStateQuery(): string {
  const section = readFileSync(RUNBOOK, "utf8").split("## Data state of a release")[1] ?? "";
  const query = /<<'SQL'\n([\s\S]*?)\nSQL\n/.exec(section)?.[1];
  if (query === undefined) throw new Error("the runbook holds no data state query");
  return query;
}

let pool: Pool;
let client: PoolClient;

beforeAll(async () => {
  pool = openOwnerPool();
  await migrate(pool);
  client = await pool.connect();
});
afterAll(async () => {
  client.release();
  await pool.end();
});

/** One job that ended `days` ago; `null` days is a job that is still queued. */
async function job(type: string, status: string, days: number | null): Promise<void> {
  await client.query(
    `insert into job (type, status, finished_at)
     values ($1, $2, now() - make_interval(days => $3))`,
    [type, status, days],
  );
}

async function fillReading(rows: () => Promise<void>): Promise<unknown> {
  await client.query("begin");
  try {
    await client.query(
      "create temp table job (like public.job including defaults including constraints) on commit drop",
    );
    await rows();
    const result = await client.query<{ json_build_object: { catalog: { fill: unknown } } }>(
      dataStateQuery(),
    );
    return result.rows[0]?.json_build_object.catalog.fill;
  } finally {
    await client.query("rollback");
  }
}

describe("US-DEV-06 the data state query counts the failed fill jobs", () => {
  it("US-DEV-06 counts the dead jobs of the three fill types among those that ended in the kept days", async () => {
    const fill = await fillReading(async () => {
      await job(CATALOG_FILL_JOB_TYPE, "dead", 1);
      await job(ATTRIBUTE_FILL_JOB_TYPE, "dead", 2);
      await job(IMAGE_BACKFILL_JOB_TYPE, "succeeded", 3);
      // Not counted: older than the kept days, another type, still queued.
      await job(IMAGE_BACKFILL_JOB_TYPE, "dead", JOB_LIMITS.retentionDays + 1);
      await job("test.job", "dead", 1);
      await job(CATALOG_FILL_JOB_TYPE, "queued", null);
    });
    expect(fill).toEqual({ days: JOB_LIMITS.retentionDays, jobs: 3, failed: 2 });
  });

  it("US-DEV-06 reads no ended fill job as 0 of 0, so the notes can say that none ran (P-08)", async () => {
    const fill = await fillReading(async () => {});
    expect(fill).toEqual({ days: JOB_LIMITS.retentionDays, jobs: 0, failed: 0 });
  });
});
