import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  InMemoryObjectStore,
  MEDIA_LIMITS,
  appError,
  failed,
  ok,
  type ImageDownload,
  type ImageProcessor,
  type SourceClient,
} from "@pflanzendex/core";
import { migrate, openFixturePool, openOwnerPool } from "@pflanzendex/db";
import { createApp, type AppOptions } from "../app";
import { createUploadGate, type UploadGate } from "../kernel";

// NFR-12 (issue 3459): the picture fetch of a wish holds its weight in the upload gate only while the picture is fetched,
// decoded and stored. Real PostgreSQL; the sources, the download and the processing are fakes (no network).
const MIB = 1024 * 1024;
const WEIGHT = 3 * MEDIA_LIMITS.uploadMaxBytes;
type TokenVerifier = NonNullable<AppOptions["reviewer"]>;

let pool: Pool;
let admin: Pool;
const subA = `nfr12-${randomUUID()}`;
const subB = `nfr12-${randomUUID()}`;
const reviewer: TokenVerifier = async (token) => {
  const [kind, sub] = token.split(":");
  return kind === "valid"
    ? { sub, email: `${sub}@example.test`, name: "Test", email_verified: true }
    : null;
};
const FILE = "https://commons.wikimedia.org/wiki/File:Gate_test.jpg";
const UPLOAD = "https://upload.wikimedia.org/wikipedia/commons/a/ab/Gate_test.jpg";
const store = new InMemoryObjectStore();

const commons: SourceClient = {
  get: async (request) =>
    ok({
      kind: "found" as const,
      data: {
        query: {
          pages: {
            "1": {
              imageinfo: [
                {
                  url: UPLOAD,
                  descriptionurl: FILE,
                  extmetadata: {
                    LicenseShortName: { value: "CC BY-SA 4.0" },
                    Artist: { value: "Anna Beispiel" },
                  },
                },
              ],
            },
          },
        },
      },
      provenance: { source: request.source, url: "u", retrievedAt: "2026-10-09T10:00:00Z" },
      cached: false,
    }),
};
const download: ImageDownload = {
  get: async (url) =>
    url === UPLOAD
      ? ok({ bytes: new Uint8Array([0xff, 0xd8, 1, 2]), contentType: "image/jpeg" })
      : failed(appError("wish.image_source_unsupported")),
};
const processor: ImageProcessor = {
  process: async (input) =>
    ok({
      bytes: input,
      contentType: MEDIA_LIMITS.storedType,
      width: 40,
      height: 30,
      thumbnail: { bytes: input, contentType: MEDIA_LIMITS.storedType, width: 20, height: 15 },
    }),
};
const media = { store, processor };
type Res = { status: number; headers: Headers; body: Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any

function appWith(
  gate: UploadGate,
  sources: SourceClient = commons,
  fetcher: ImageDownload = download,
): ReturnType<typeof createApp> {
  return createApp({ reviewer, pool, media, wishImage: { sources, download: fetcher, gate } });
}

async function create(
  target: ReturnType<typeof createApp>,
  sub: string,
  name: string,
): Promise<string> {
  const res = await target.request("/wishes", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer valid:${sub}`,
      "idempotency-key": randomUUID(),
    },
    body: JSON.stringify({
      name: `${name} ${randomUUID().slice(0, 8)}`,
      imageUrl: FILE,
      imageSource: "Wikipedia",
    }),
  });
  return ((await res.json()) as { wish: { id: string } }).wish.id;
}

/** Posts the picture of a wish with the given key; the key is the client's retry key (an idempotent write). */
async function storeImage(
  target: ReturnType<typeof createApp>,
  sub: string,
  wishId: string,
  key: string = randomUUID(),
): Promise<Res> {
  const res = await target.request(`/wishes/${wishId}/image`, {
    method: "POST",
    headers: { authorization: `Bearer valid:${sub}`, "idempotency-key": key },
  });
  const text = await res.text();
  return {
    status: res.status,
    headers: res.headers,
    body: text.startsWith("{") ? JSON.parse(text) : {},
  };
}

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  await migrate(pool);
});
afterAll(async () => {
  await admin.query(
    "delete from wish where account_id in (select id from account where subject = any($1))",
    [[subA, subB]],
  );
  await admin.query("delete from account where subject = any($1)", [[subA, subB]]);
  await pool.end();
  await admin.end();
});

describe("NFR-12 the picture fetch of a wish in the upload gate (issue 3459)", () => {
  it("NFR-12: an unknown wish answers 404 and reserves nothing, also while the gate is full", async () => {
    const gate = createUploadGate({ budget: 100 * MIB, accountShare: 45 * MIB, waitMs: 40 });
    const holder = await gate.admit("acc-other", 100 * MIB);
    expect(holder.admitted).toBe(true);
    const res = await storeImage(appWith(gate), subA, randomUUID());
    expect(res.status).toBe(404);
    // Only the other account's reservation is held: the unknown wish added none.
    expect(gate.held()).toBe(100 * MIB);
    if (holder.admitted) holder.release();
  });

  it("NFR-12: the Commons lookup runs without a reservation; the fetch holds the weight of a picture", async () => {
    const gate = createUploadGate({ budget: 120 * MIB, accountShare: 45 * MIB, waitMs: 40 });
    const heldAtLookup: number[] = [];
    const heldAtFetch: number[] = [];
    const probedCommons: SourceClient = {
      get: async (request) => {
        heldAtLookup.push(gate.held());
        return commons.get(request);
      },
    };
    const probedDownload: ImageDownload = {
      get: async (url) => {
        heldAtFetch.push(gate.held());
        return download.get(url);
      },
    };
    const id = await create(appWith(gate), subA, "Lookup");
    const res = await storeImage(appWith(gate, probedCommons, probedDownload), subA, id);
    expect(res.status).toBe(200);
    expect(heldAtLookup).toEqual([0]);
    expect(heldAtFetch).toEqual([WEIGHT]);
    // The reservation ends with the write: nothing stays held afterwards.
    expect(gate.held()).toBe(0);
  });

  it("NFR-12: a full gate answers the picture 429 with Retry-After and fetches nothing", async () => {
    const gate = createUploadGate({ budget: 100 * MIB, accountShare: 45 * MIB, waitMs: 40 });
    const holder = await gate.admit("acc-other", 100 * MIB);
    expect(holder.admitted).toBe(true);
    const id = await create(appWith(gate), subA, "Voll");
    let fetched = 0;
    const counting: ImageDownload = {
      get: async (url) => {
        fetched += 1;
        return download.get(url);
      },
    };
    const res = await storeImage(appWith(gate, commons, counting), subA, id);
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).not.toBeNull();
    expect(res.body["error"]["code"]).toBe("request.rate_limited");
    expect(fetched).toBe(0);
    if (holder.admitted) holder.release();
  });

  it("NFR-12: a refused picture is not a stored replay: the same key succeeds once the gate has room", async () => {
    const gate = createUploadGate({ budget: 100 * MIB, accountShare: 45 * MIB, waitMs: 40 });
    const holder = await gate.admit("acc-other", 100 * MIB);
    expect(holder.admitted).toBe(true);
    const target = appWith(gate);
    const id = await create(target, subB, "Wiederholung");
    const key = randomUUID();
    expect((await storeImage(target, subB, id, key)).status).toBe(429);
    if (holder.admitted) holder.release();
    const retried = await storeImage(target, subB, id, key);
    expect(retried.status).toBe(200);
    expect(retried.body["changed"]).toBe(true);
    expect(gate.held()).toBe(0);
  });
});
