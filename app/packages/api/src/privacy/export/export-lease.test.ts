import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { migrate, openFixturePool, openOwnerPool } from "@pflanzendex/db";
import { createApp, type AppOptions } from "../../app";
import { createUploadGate } from "../../kernel";
import type { ExportOptions } from "./export-routes";
import { EXPORT_WEIGHT } from "./export-routes";

type TokenVerifier = NonNullable<AppOptions["reviewer"]>;

// US-ACC-04 and NFR-12: one export per account at a time, the export's weight in the upload gate, and the idle and
// total limits of an archive (real PostgreSQL, the gate and the limits injected).
let pool: Pool;
let admin: Pool;
const subA = `exl-${randomUUID()}`;
const subB = `exl-${randomUUID()}`;
const reviewer: TokenVerifier = async (token) => {
  const [kind, sub] = token.split(":");
  return kind === "valid"
    ? { sub, email: `${sub}@example.test`, name: "Test", email_verified: true }
    : null;
};

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  await migrate(pool);
  const setup = createApp({ reviewer, pool });
  for (const sub of [subA, subB]) {
    const res = await setup.request("/account", {
      headers: { authorization: `Bearer valid:${sub}` },
    });
    expect(res.status).toBe(200);
  }
});
afterAll(async () => {
  await admin.query("delete from account where subject = any($1)", [[subA, subB]]);
  await admin.end();
  await pool.end();
});

/** An app whose export holds `gate` and runs with `limits`; the other routes are the default ones. */
function exportApp(accountExport: ExportOptions) {
  return createApp({ reviewer, pool, accountExport });
}
const get = (app: ReturnType<typeof exportApp>, sub: string) =>
  app.request("/account/export", { headers: { authorization: `Bearer valid:${sub}` } });

describe("US-ACC-04 one export per account at a time", () => {
  it("US-ACC-04 a second export of the same account answers 429 while the first archive is unsent", async () => {
    const app = exportApp({ gate: createUploadGate() });
    const first = await get(app, subA);
    expect(first.status).toBe(200);
    const second = await get(app, subA);
    expect(second.status).toBe(429);
    expect(second.headers.get("retry-after")).toBe("30");
    expect(await second.json()).toMatchObject({ error: { code: "request.rate_limited" } });
    await first.body?.cancel();
    const third = await get(app, subA);
    expect(third.status).toBe(200);
    await third.arrayBuffer();
  });

  it("US-ACC-04 another account's export is not held up by the first", async () => {
    const app = exportApp({ gate: createUploadGate() });
    const first = await get(app, subA);
    const other = await get(app, subB);
    expect(other.status).toBe(200);
    await first.body?.cancel();
    await other.arrayBuffer();
  });
});

describe("NFR-12 US-ACC-04 the export's weight in the upload gate", () => {
  it("NFR-12 US-ACC-04 the export holds its weight until the archive has been read to its end", async () => {
    const gate = createUploadGate();
    const app = exportApp({ gate });
    const res = await get(app, subA);
    expect(gate.held()).toBe(EXPORT_WEIGHT);
    await res.arrayBuffer();
    expect(gate.held()).toBe(0);
  });

  it("NFR-12 US-ACC-04 a stalled reader loses the archive after the idle limit and gives its weight back", async () => {
    const gate = createUploadGate();
    // The idle limit starts when the export opens, so it must outlast the planning of the archive (DB reads).
    const app = exportApp({ gate, limits: { idleMs: 1000, totalMs: 60_000 } });
    const res = await get(app, subA);
    expect(gate.held()).toBe(EXPORT_WEIGHT);
    await vi.waitFor(() => expect(gate.held()).toBe(0), { timeout: 5000 });
    await expect(res.arrayBuffer()).rejects.toThrow();
    const again = await get(app, subA);
    expect(again.status).toBe(200);
    await again.arrayBuffer();
  });

  it("NFR-12 US-ACC-04 an archive ends at its total limit even while the reader keeps reading", async () => {
    const gate = createUploadGate();
    const app = exportApp({ gate, limits: { idleMs: 10_000, totalMs: 500 } });
    const res = await get(app, subA);
    if (res.body === null) throw new Error("expected a streamed body");
    const reader = res.body.getReader();
    // Each read resets the idle limit, so only the total limit can end the archive (the archive has four parts).
    const readSlowly = async (): Promise<void> => {
      for (;;) {
        const next = await reader.read();
        if (next.done) return;
        await new Promise((done) => setTimeout(done, 300));
      }
    };
    await expect(readSlowly()).rejects.toThrow();
    await vi.waitFor(() => expect(gate.held()).toBe(0), { timeout: 2000 });
  });

  it("NFR-12 US-ACC-04 a full gate refuses the export with 429 and Retry-After before any data is read", async () => {
    const gate = createUploadGate({ budget: 1024 * 1024, waitMs: 20 });
    const held = await gate.admit("other-account", 2 * 1024 * 1024);
    if (!held.admitted) throw new Error("expected the other account to be admitted");
    const app = exportApp({ gate });
    const res = await get(app, subA);
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("10");
    expect(await res.json()).toMatchObject({ error: { code: "request.rate_limited" } });
    held.release();
    const after = await get(app, subA);
    expect(after.status).toBe(200);
    await after.arrayBuffer();
  });
});
