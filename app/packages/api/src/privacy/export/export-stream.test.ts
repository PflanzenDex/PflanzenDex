import { randomUUID } from "node:crypto";
import { serve } from "@hono/node-server";
import type { Pool } from "pg";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { appError, failed, InMemoryObjectStore, type ObjectStore } from "@pflanzendex/core";
import { migrate, openFixturePool, openOwnerPool } from "@pflanzendex/db";
import { createApp, type AppOptions } from "../../app";
import { createUploadGate } from "../../kernel";
import { createSharpProcessor } from "../../media";

type TokenVerifier = NonNullable<AppOptions["reviewer"]>;

// NFR-12 and US-ACC-04: the export over a real HTTP server (@hono/node-server). The archive streams, so a photo that
// breaks while it is sent cannot change the status any more: the client's download must fail, never end as an archive
// that lacks the photo. The weight of the export comes back when the download breaks.
let pool: Pool;
let admin: Pool;
const sub = `exs-${randomUUID()}`;
const reviewer: TokenVerifier = async (token) => {
  const [kind, subject] = token.split(":");
  return kind === "valid"
    ? { sub: subject, email: `${subject}@example.test`, name: "Test", email_verified: true }
    : null;
};

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  await migrate(pool);
});
afterAll(async () => {
  await admin.query("delete from account where subject = $1", [sub]);
  await admin.end();
  await pool.end();
});

/** A measurement with one photo of the keeper, uploaded through `app` (the store keeps the photo). */
async function addMeasurementPhoto(app: ReturnType<typeof createApp>): Promise<void> {
  const req = (method: string, path: string, body?: string, type = "application/json") =>
    app.request(path, {
      method,
      headers: {
        authorization: `Bearer valid:${sub}`,
        "content-type": type,
        ...(method === "GET" ? {} : { "idempotency-key": randomUUID() }),
      },
      ...(body === undefined ? {} : { body }),
    });
  // Latin names take letters only, so the tag is letters too (as in export.test.ts).
  const tag = randomUUID()
    .replace(/[0-9]/g, (z) => "ghijklmnop"[Number(z)] ?? "x")
    .replace(/-/g, "")
    .slice(0, 10);
  const species = await req(
    "POST",
    "/species",
    JSON.stringify({
      latinName: `Streamfoto${tag} test`,
      germanName: "Streamfoto",
      difficulty: 2,
      standardLevel: 3,
      lightDemandLux: 40000,
      growthMeasure: "rosette_diameter",
      etiolationSigns: "Rosette streckt sich.",
      successCriteria: "Dichte, flache Rosette.",
    }),
  );
  expect(species.status).toBe(201);
  const speciesId = ((await species.json()) as { id: string }).id;
  const specimen = await req(
    "POST",
    "/specimens",
    JSON.stringify({ speciesId, timeZone: "Europe/Berlin" }),
  );
  expect(specimen.status).toBe(201);
  const specimenId = ((await specimen.json()) as { id: string }).id;
  const measurement = await req(
    "POST",
    `/specimens/${specimenId}/measurements`,
    JSON.stringify({ timeZone: "Europe/Berlin", value: 10 }),
  );
  expect(measurement.status).toBe(201);
  const jpeg = await sharp({
    create: { width: 640, height: 480, channels: 3, background: "#2a7a3a" },
  })
    .jpeg()
    .toBuffer();
  const up = await app.request(
    `/specimens/${specimenId}/measurements/photo?timeZone=Europe/Berlin`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer valid:${sub}`,
        "content-type": "image/jpeg",
        "idempotency-key": randomUUID(),
      },
      body: jpeg,
    },
  );
  expect(up.status).toBe(201);
}

describe("NFR-12 US-ACC-04 the export over HTTP when a photo breaks while the archive is sent", () => {
  it("NFR-12 US-ACC-04 the client's download fails, the weight comes back, and no complete archive arrives", async () => {
    const photos = new InMemoryObjectStore();
    const writer = createApp({
      reviewer,
      pool,
      media: { store: photos, processor: createSharpProcessor() },
    });
    await writer.request("/account", { headers: { authorization: `Bearer valid:${sub}` } });
    await addMeasurementPhoto(writer);

    // The store still reports the photo (`exists`), but reading it fails: the break comes while the archive is sent.
    const broken: ObjectStore = {
      put: (a, n, b, t) => photos.put(a, n, b, t),
      get: async () => failed(appError("media.storage_unavailable")),
      delete: (a, n) => photos.delete(a, n),
      exists: (a, n) => photos.exists(a, n),
      deleteAll: (a) => photos.deleteAll(a),
    };
    const gate = createUploadGate();
    const reader = createApp({
      reviewer,
      pool,
      media: { store: broken, processor: createSharpProcessor() },
      accountExport: { gate },
    });
    let server: ReturnType<typeof serve> | undefined;
    const port = await new Promise<number>((resolve) => {
      server = serve(
        { fetch: (req) => reader.fetch(req), port: 0, hostname: "127.0.0.1" },
        (info) => resolve(info.port),
      );
    });
    try {
      const res = await fetch(`http://127.0.0.1:${port}/account/export`, {
        headers: { authorization: `Bearer valid:${sub}` },
      });
      expect(res.status).toBe(200);
      expect(res.headers.get("x-photo-count")).toBe("1");
      const body = res.body;
      if (body === null) throw new Error("expected a streamed body");
      const part = body.getReader();
      const drain = async (): Promise<void> => {
        for (;;) {
          const next = await part.read();
          if (next.done) return;
        }
      };
      // The client never gets a complete archive: its read fails. How many bytes arrive first is a race with the
      // server's destroy of the socket, so the test does not count them.
      await expect(drain()).rejects.toThrow();
      await vi.waitFor(() => expect(gate.held()).toBe(0), { timeout: 5000 });
    } finally {
      server?.close();
    }
  });
});
