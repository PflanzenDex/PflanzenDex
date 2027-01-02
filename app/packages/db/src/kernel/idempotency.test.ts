import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  IdempotencyPostgres,
  migrate,
  openFixturePool,
  openOwnerPool,
  withAccount,
} from "./index.ts";

// US-QS-03, P-04: the repeat guard in PostgreSQL tells a conflict after the first write is done (with its saved
// result) from one while it still runs, and never shows another account's entry (real PostgreSQL, `make db-up`).
let pool: Pool;
// Deliberate cleanup of the two test accounts: needs the superuser, the suite owner is under row security (#294).
let admin: Pool;
const anna = randomUUID();
const ben = randomUUID();

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  await migrate(pool);
  for (const id of [anna, ben])
    await withAccount(pool, id, (c) => c.query("insert into account (id) values ($1)", [id]));
});
afterAll(async () => {
  await admin.query("delete from account where id = any($1)", [[anna, ben]]);
  await admin.end();
  await pool.end();
});

const s = (userId: string, key: string) => ({ userId, operation: "t.t", key });

describe("US-QS-03 the repeat guard in the database names a conflict", () => {
  it("US-QS-03 a key of a completed write with other input is a conflict that carries the saved result", async () => {
    const idem = new IdempotencyPostgres(pool);
    const key = randomUUID();
    await idem.begin(s(anna, key), "a");
    await idem.complete(s(anna, key), { id: 1 });
    expect(await idem.begin(s(anna, key), "b")).toEqual({
      kind: "conflict",
      done: true,
      result: { id: 1 },
    });
  });

  it("US-QS-03 a key of a write that still runs with other input is running, not a conflict", async () => {
    const idem = new IdempotencyPostgres(pool);
    const key = randomUUID();
    await idem.begin(s(anna, key), "a");
    expect(await idem.begin(s(anna, key), "b")).toEqual({ kind: "running" });
  });

  it("US-QS-03 P-04 another account with the same key is fresh, and its conflict carries only its own result", async () => {
    const idem = new IdempotencyPostgres(pool);
    const key = randomUUID();
    await idem.begin(s(anna, key), "a");
    await idem.complete(s(anna, key), { owner: "anna" });
    expect(await idem.begin(s(ben, key), "b")).toEqual({ kind: "fresh" });
    await idem.complete(s(ben, key), { owner: "ben" });
    expect(await idem.begin(s(ben, key), "c")).toEqual({
      kind: "conflict",
      done: true,
      result: { owner: "ben" },
    });
  });

  it("US-QS-03 issue 3406 a key cut off while running is free after its time, a finished one never", async () => {
    const guard = new IdempotencyPostgres(pool, { runningSeconds: 60 });
    const [cut, done] = [randomUUID(), randomUUID()];
    for (const key of [cut, done]) await guard.begin(s(anna, key), "a");
    await guard.complete(s(anna, done), { id: 1 });
    expect(await guard.begin(s(anna, cut), "a")).toEqual({ kind: "running" });
    await withAccount(pool, anna, (c) =>
      c.query(
        "update idempotency set created_at = now() - interval '61 seconds' where key = any($1)",
        [[cut, done]],
      ),
    );
    expect(await new IdempotencyPostgres(pool).begin(s(anna, cut), "a")).toEqual({
      kind: "running",
    });
    expect(await guard.begin(s(anna, cut), "a")).toEqual({ kind: "fresh" });
    expect(await guard.begin(s(anna, done), "a")).toEqual({ kind: "repeat", result: { id: 1 } });
  });

  it("US-QS-03 a released key is fresh again, whatever its input", async () => {
    const idem = new IdempotencyPostgres(pool);
    const key = randomUUID();
    await idem.begin(s(anna, key), "a");
    await idem.discard(s(anna, key));
    expect(await idem.begin(s(anna, key), "b")).toEqual({ kind: "fresh" });
  });
});

// US-QS-30: a write that waited on a device carries its key for as long as the device keeps the entry (60 days), so the
// stored answer outlives that with room to spare.
describe("US-QS-30 the repeat guard keeps a key for 90 days", () => {
  const age = (key: string, days: number) =>
    admin.query(
      "update idempotency set created_at = now() - make_interval(days => $2) where key = $1",
      [key, days],
    );
  const written = async () => {
    const idem = new IdempotencyPostgres(pool);
    const key = randomUUID();
    await idem.begin(s(anna, key), "a");
    await idem.complete(s(anna, key), { id: 7 });
    return { idem, key };
  };

  it("US-QS-30 the same key 30 days later returns the stored answer, so nothing is written twice", async () => {
    const { idem, key } = await written();
    await age(key, 30);
    expect(await idem.begin(s(anna, key), "a")).toEqual({ kind: "repeat", result: { id: 7 } });
  });

  it("US-QS-30 the same key 89 days later still returns the stored answer", async () => {
    const { idem, key } = await written();
    await age(key, 89);
    expect(await idem.begin(s(anna, key), "a")).toEqual({ kind: "repeat", result: { id: 7 } });
  });

  it("US-QS-30 a key older than 90 days counts as free", async () => {
    const { idem, key } = await written();
    await age(key, 91);
    expect(await idem.begin(s(anna, key), "a")).toEqual({ kind: "fresh" });
  });
});
