import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createAccountWithTimeZone } from "../fixtures.ts";
import { migrate, openFixturePool, openOwnerPool, withAccount } from "../kernel/index.ts";
import { AiLogPostgres, ConnectionsPostgres } from "./index.ts";

// US-KI-02: the log of AI actions against real PostgreSQL (`make db-up`).
let pool: Pool;
let admin: Pool;
const accounts: string[] = [];
const now = new Date("2026-10-10T08:00:00.000Z");

const newAccount = async (): Promise<string> => {
  const id = randomUUID();
  accounts.push(id);
  await createAccountWithTimeZone(pool, id, null);
  return id;
};

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  await migrate(pool);
});
afterAll(async () => {
  await admin.query("delete from account where id = any($1)", [accounts]);
  await Promise.all([pool.end(), admin.end()]);
});

describe("US-KI-02 log of AI actions", () => {
  it("US-KI-02 records and lists newest first with the client name, only for the own account (KI-R6)", async () => {
    const [anna, ben] = [await newAccount(), await newAccount()];
    const connections = new ConnectionsPostgres(pool);
    const log = new AiLogPostgres(pool);
    const c = await connections.create(
      anna,
      { clientId: "x", clientName: "Claude", rights: "read" },
      now,
    );
    await log.record(anna, { connectionId: c.id, operation: "status", effect: "one" }, now);
    await log.record(
      anna,
      { connectionId: c.id, operation: "status", effect: "two" },
      new Date(now.getTime() + 1000),
    );
    const rows = await log.list(anna, 10);
    expect(rows.map((r) => r.effect)).toEqual(["two", "one"]);
    expect(rows[0]).toMatchObject({ clientName: "Claude", operation: "status", undoneAt: null });
    expect(await log.list(ben, 10)).toEqual([]);
  });

  it("US-KI-02 refuses an entry for a connection of another account", async () => {
    const [anna, ben] = [await newAccount(), await newAccount()];
    const c = await new ConnectionsPostgres(pool).create(
      anna,
      { clientId: "y", clientName: "C", rights: "read" },
      now,
    );
    await expect(
      new AiLogPostgres(pool).record(
        ben,
        { connectionId: c.id, operation: "status", effect: "x" },
        now,
      ),
    ).rejects.toThrow();
  });
});

describe("US-KI-06 count for the daily limit", () => {
  it("US-KI-06 counts the logged calls of one connection since an instant, own account only", async () => {
    const [a, b] = [await newAccount(), await newAccount()];
    const conn = await new ConnectionsPostgres(pool).create(
      a,
      { clientId: "x", clientName: "Claude", rights: "read" },
      now,
    );
    const log = new AiLogPostgres(pool);
    await log.record(a, { connectionId: conn.id, operation: "status", effect: "x" }, now);
    const yesterday = new Date("2026-10-09T08:00:00Z");
    await log.record(a, { connectionId: conn.id, operation: "status", effect: "x" }, yesterday);
    expect(await log.countSince(a, conn.id, new Date("2026-10-10T00:00:00Z"))).toBe(1);
    expect(await log.countSince(b, conn.id, new Date("2026-10-01T00:00:00Z"))).toBe(0);
  });
});

describe("NFR-12 count for the daily limit with the index ai_log_connection_day", () => {
  it("NFR-12 the index covers account, connection and creation time in this order", async () => {
    const { rows } = await admin.query<{ indexdef: string }>(
      "select indexdef from pg_indexes where schemaname = 'public' and indexname = 'ai_log_connection_day'",
    );
    expect(rows[0]?.indexdef).toContain("(account_id, connection_id, created_at)");
  });

  it("NFR-12 the count of one connection ignores the calls of its sibling connections", async () => {
    const a = await newAccount();
    const connections = new ConnectionsPostgres(pool);
    const first = await connections.create(
      a,
      { clientId: "first", clientName: "First", rights: "read" },
      now,
    );
    const second = await connections.create(
      a,
      { clientId: "second", clientName: "Second", rights: "read" },
      now,
    );
    const log = new AiLogPostgres(pool);
    const day = new Date("2026-10-10T00:00:00Z");
    const at = (s: number) => new Date(day.getTime() + s * 1000);
    for (let s = 1; s <= 3; s++)
      await log.record(a, { connectionId: first.id, operation: "status", effect: "x" }, at(s));
    for (let s = 1; s <= 5; s++)
      await log.record(a, { connectionId: second.id, operation: "status", effect: "x" }, at(s));
    expect(await log.countSince(a, first.id, day)).toBe(3);
    expect(await log.countSince(a, second.id, day)).toBe(5);
  });
});

describe("US-KI-07 a rename keeps the client name of past log entries (DM-KI-04)", () => {
  it("US-KI-07 an entry keeps the name the client had at the call; an entry after the rename has the new name", async () => {
    const anna = await newAccount();
    const connections = new ConnectionsPostgres(pool);
    const log = new AiLogPostgres(pool);
    const c = await connections.create(
      anna,
      { clientId: "rename-log", clientName: "Unbenannter KI-Client", rights: "write" },
      now,
    );
    await log.record(anna, { connectionId: c.id, operation: "status", effect: "before" }, now);
    await connections.rename(anna, c.id, "Claude Code (pflanzendex)");
    await log.record(
      anna,
      { connectionId: c.id, operation: "status", effect: "after" },
      new Date(now.getTime() + 1000),
    );
    const rows = await log.list(anna, 10);
    expect(rows.map((r) => [r.effect, r.clientName])).toEqual([
      ["after", "Claude Code (pflanzendex)"],
      ["before", "Unbenannter KI-Client"],
    ]);
  });

  it("US-KI-07 an entry without a stored name (written before the column) shows the connection's current name", async () => {
    const anna = await newAccount();
    const connections = new ConnectionsPostgres(pool);
    const log = new AiLogPostgres(pool);
    const c = await connections.create(
      anna,
      { clientId: "rename-null", clientName: "Claude", rights: "read" },
      now,
    );
    // The previous app version inserts without `client_name`, so the row keeps no name of its own.
    await withAccount(pool, anna, (q) =>
      q.query(
        "insert into ai_log (account_id, connection_id, operation, effect, created_at) values ($1, $2, 'status', 'old', $3)",
        [anna, c.id, now],
      ),
    );
    expect(await log.list(anna, 10)).toMatchObject([{ effect: "old", clientName: "Claude" }]);
    await connections.rename(anna, c.id, "Claude Desktop");
    expect(await log.list(anna, 10)).toMatchObject([
      { effect: "old", clientName: "Claude Desktop" },
    ]);
  });

  it("US-KI-07 KI-R6 a foreign connection's name never reaches an entry: the insert is refused and a stranger's rename changes nothing", async () => {
    const [anna, ben] = [await newAccount(), await newAccount()];
    const connections = new ConnectionsPostgres(pool);
    const log = new AiLogPostgres(pool);
    const c = await connections.create(
      anna,
      { clientId: "rename-foreign", clientName: "Claude", rights: "write" },
      now,
    );
    await log.record(anna, { connectionId: c.id, operation: "status", effect: "mine" }, now);
    await expect(
      log.record(ben, { connectionId: c.id, operation: "status", effect: "theirs" }, now),
    ).rejects.toThrow();
    await connections.rename(ben, c.id, "Fremd");
    expect(await log.list(ben, 10)).toEqual([]);
    expect(await log.list(anna, 10)).toMatchObject([{ effect: "mine", clientName: "Claude" }]);
  });
});
