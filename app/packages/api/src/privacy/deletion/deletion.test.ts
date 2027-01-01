import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DELETE_ACCOUNT_JOB, InMemoryObjectStore, runNext } from "@pflanzendex/core";
import { JobsPostgres, migrate, openFixturePool, openOwnerPool } from "@pflanzendex/db";
import { createApp, type AppOptions } from "../../app";
import { deleteAccountHandlers } from "./deletion-routes";

type TokenVerifier = NonNullable<AppOptions["reviewer"]>;

// US-ACC-04: deleting the own account through the API and the background job (real PostgreSQL, in-memory object store).
let pool: Pool;
let admin: Pool;
let foreignJobId = "";
let accountIds: string[] = [];
// A job type of this run only: the queue is shared with other test files (issue 3421). The check constraint
// `job_type_check` allows one dot and [a-z0-9_] in the name, so no hyphens of the UUID.
const ownType = `test.delete_account_${randomUUID().replaceAll("-", "")}`;
const subA = `acc4d-${randomUUID()}`;
const subB = `acc4d-${randomUUID()}`;
const reviewer: TokenVerifier = async (token) => {
  const [kind, sub] = token.split(":");
  return kind === "valid"
    ? { sub, email: `${sub}@example.test`, name: "Test", email_verified: true }
    : null;
};
const store = new InMemoryObjectStore();
let app: ReturnType<typeof createApp>;
type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

async function call(sub: string | null, method: string, path: string, body?: unknown) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (sub) headers["authorization"] = `Bearer valid:${sub}`;
  headers["idempotency-key"] = randomUUID();
  const res = await app.request(path, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: res.status, body: (await res.json()) as Json };
}
const idOf = async (sub: string) =>
  (await admin.query("select id from account where subject = $1", [sub])).rows[0]?.id as
    string | undefined;

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  await migrate(pool);
  // A queued job of another file, due in a day: earlier than this file's own job (7 days), so a shared claim would take it.
  foreignJobId = (
    await new JobsPostgres(pool).enqueue({
      type: DELETE_ACCOUNT_JOB,
      dedupeKey: null,
      payload: { accountId: randomUUID() },
      runAt: new Date(Date.now() + 86_400_000),
      expiresAt: null,
      maxAttempts: 5,
    })
  ).job.id;
  app = createApp({ reviewer, pool, media: { store, processor: {} as never } });
  await call(subA, "GET", "/account");
  await call(subB, "GET", "/account");
  accountIds = [(await idOf(subA)) as string, (await idOf(subB)) as string];
});
afterAll(async () => {
  // Only this file's rows: the accounts (subA is removed by the third test, its id was taken above), the foreign job
  // and every job of the two accounts. Jobs of other test files stay.
  await admin.query("delete from account where subject = any($1)", [[subA, subB]]);
  await admin.query(
    "delete from job where type = $1 or id::text = $2 or payload->>'accountId' = any($3)",
    [ownType, foreignJobId, accountIds],
  );
  await admin.end();
  await pool.end();
});

describe("US-ACC-04 deleting the account through the API", () => {
  it("US-ACC-04 refuses without sign-in and without an explicit confirmation", async () => {
    expect((await call(null, "POST", "/account/deletion", { confirm: true })).status).toBe(401);
    expect((await call(subA, "POST", "/account/deletion", {})).status).toBe(400);
    expect((await call(subA, "GET", "/account/deletion")).body).toEqual({ requested: false });
  });

  it("US-ACC-04 requests the deletion with a deadline in 7 days, which the keeper can see and withdraw", async () => {
    const asked = await call(subA, "POST", "/account/deletion", { confirm: true });
    expect(asked.status).toBe(200);
    const days =
      (Date.parse(asked.body["dueAt"]) - Date.parse(asked.body["requestedAt"])) / 86_400_000;
    expect(Math.round(days)).toBe(7);
    expect((await call(subA, "GET", "/account/deletion")).body).toMatchObject({ requested: true });
    expect((await call(subB, "GET", "/account/deletion")).body).toEqual({ requested: false });
    expect((await call(subA, "DELETE", "/account/deletion")).body).toEqual({ requested: false });
    expect((await call(subA, "GET", "/account/deletion")).body).toEqual({ requested: false });
  });

  it("US-ACC-04 the job removes the account, its photos and its data once the grace period is over, and only then", async () => {
    const id = (await idOf(subA)) as string;
    await store.put(id, "photo-1.webp", new Uint8Array([1]), "image/webp");
    await store.put(randomUUID(), "foreign.webp", new Uint8Array([2]), "image/webp");
    const asked = await call(subA, "POST", "/account/deletion", { confirm: true });
    // The request queued DELETE_ACCOUNT_JOB; move the jobs of subA (the withdrawn one of the second test too) to this run's type.
    const moved = await admin.query<{ run_at: Date }>(
      "update job set type = $1 where type = $2 and payload->>'accountId' = $3 returning run_at",
      [ownType, DELETE_ACCOUNT_JOB, id],
    );
    expect(moved.rows.some((row) => row.run_at.getTime() === Date.parse(asked.body["dueAt"]))).toBe(
      true,
    );
    const run = (now: Date) => {
      const deletion = deleteAccountHandlers(pool, store)[DELETE_ACCOUNT_JOB];
      if (deletion === undefined) throw new Error("no handler for the account deletion job");
      return runNext({
        // Only this run's job type: other test files share the database and its queue (issue 1259, issue 3421).
        queue: new JobsPostgres(pool, { onlyTypes: [ownType] }),
        handlers: { [ownType]: deletion },
        now: () => now,
        workerId: "test",
      });
    };
    // Before the deadline the job is not even handed out.
    expect((await run(new Date())).kind).toBe("idle");
    await admin.query(
      `update account_deletion set requested_at = now() - interval '8 days', due_at = now() - interval '1 day'
        where account_id = $1`,
      [id],
    );
    expect((await run(new Date(Date.now() + 8 * 86_400_000))).kind).toBe("succeeded");
    expect(await idOf(subA)).toBeUndefined();
    expect(
      (await admin.query("select 1 from account_data where account_id = $1", [id])).rowCount,
    ).toBe(0);
    expect(store.objectCount()).toBe(1);
    expect(await idOf(subB)).toBeDefined();
    const log = await admin.query("select subject from deletion_log where subject = $1", [subA]);
    expect(log.rowCount).toBe(1); // the identity is removed at the sign-in service by the operator
    // Regression guard (issue 3421): the foreign job of another file was never handed to this file's worker.
    const foreign = await admin.query("select status, attempts from job where id::text = $1", [
      foreignJobId,
    ]);
    expect(foreign.rows).toEqual([{ status: "queued", attempts: 0 }]);
  });
});
