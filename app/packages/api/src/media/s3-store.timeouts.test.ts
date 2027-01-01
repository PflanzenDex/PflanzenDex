import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, describe, expect, it } from "vitest";
import { createS3Client, createS3ObjectStore, S3_TIMEOUTS } from "./index";
import type { S3Config, S3Timeouts } from "./index";

// NFR-12 (issue 3459): the object store with real local servers, not a scripted client. The limits are injected small so
// that the tests run in well under a second per case; the production values are S3_TIMEOUTS.
const A = "11111111-1111-4111-8111-111111111111";
const fast: S3Timeouts = { connectMs: 1_000, requestMs: 300, bodyMs: 300 };

const configFor = (port: number): S3Config => ({
  bucket: "b",
  region: "eu-central-1",
  accessKeyId: "id",
  secretAccessKey: "secret",
  endpoint: `http://127.0.0.1:${port}`,
  forcePathStyle: true,
});

async function listen(
  handler: (req: IncomingMessage, res: ServerResponse) => void,
): Promise<{ server: Server; port: number }> {
  const server = createServer(handler);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  return { server, port: (server.address() as AddressInfo).port };
}

/** Accepts every connection and never answers: the object store stalls. */
const stalled = await listen(() => undefined);

/** Answers each request in time: a GetObject with a small body, a PutObject and a DeleteObject with an empty answer. */
const answering = await listen((req, res) => {
  if (req.method === "GET") {
    res.writeHead(200, { "content-type": "image/webp", "content-length": "4" });
    res.end(Buffer.from([0x52, 0x49, 0x46, 0x46]));
    return;
  }
  res.writeHead(200, { etag: '"x"' });
  res.end();
});

/** Sends the headers of an object and then stalls the body; `gone` resolves when the client has closed the connection. */
let bodyGone: () => void = () => undefined;
const gone = new Promise<void>((resolve) => {
  bodyGone = resolve;
});
const stalling = await listen((_req, res) => {
  res.writeHead(200, { "content-type": "image/webp", "content-length": "100" });
  res.write(Buffer.alloc(10));
  res.once("close", () => bodyGone());
});

afterAll(() => {
  for (const { server } of [stalled, answering, stalling]) {
    server.closeAllConnections();
    server.close();
  }
});

describe("NFR-12 S3 timeouts against real servers", () => {
  it("NFR-12 the production limits are 5 s to connect and 15 s per request and per body read", () => {
    expect(S3_TIMEOUTS).toEqual({ connectMs: 5_000, requestMs: 15_000, bodyMs: 15_000 });
  });

  it("NFR-12 the SDK client connects with the connection limit of the store", async () => {
    const client = createS3Client(configFor(stalled.port), fast);
    // The handler resolves its config lazily; the config provider is the only place the limit is visible.
    const handler = client.config.requestHandler as unknown as {
      configProvider: Promise<{ connectionTimeout?: number }>;
    };
    expect((await handler.configProvider).connectionTimeout).toBe(fast.connectMs);
  });

  it("NFR-12 a store that accepts and never answers ends each request at the request limit as storage_unavailable", async () => {
    const store = createS3ObjectStore(
      configFor(stalled.port),
      createS3Client(configFor(stalled.port), fast),
      fast,
    );
    const calls = {
      put: () => store.put(A, "x.webp", new Uint8Array([1]), "image/webp"),
      get: () => store.get(A, "x.webp"),
      exists: () => store.exists(A, "x.webp"),
      delete: () => store.delete(A, "x.webp"),
      deleteAll: () => store.deleteAll(A),
    };
    for (const [name, call] of Object.entries(calls)) {
      const started = Date.now();
      const r = await call();
      const elapsed = Date.now() - started;
      expect(!r.ok && r.error.code, name).toBe("media.storage_unavailable");
      // The call waited for its limit: a refused connection would fail at once, and would not prove the timeout.
      expect(elapsed, name).toBeGreaterThanOrEqual(fast.requestMs);
      expect(elapsed, name).toBeLessThan(4_000);
    }
  });

  it("NFR-12 an object whose body stalls after its headers fails at the body limit and frees its connection", async () => {
    const store = createS3ObjectStore(
      configFor(stalling.port),
      createS3Client(configFor(stalling.port), fast),
      fast,
    );
    const started = Date.now();
    const got = await store.get(A, "x.webp");
    expect(!got.ok && got.error.code).toBe("media.storage_unavailable");
    expect(Date.now() - started).toBeGreaterThanOrEqual(fast.bodyMs);
    expect(Date.now() - started).toBeLessThan(4_000);
    await gone;
  });

  it("NFR-12 an answer in time passes the limits unchanged", async () => {
    const store = createS3ObjectStore(
      configFor(answering.port),
      createS3Client(configFor(answering.port), fast),
      fast,
    );
    const got = await store.get(A, "x.webp");
    expect(got.ok && [...got.value.bytes, got.value.contentType]).toEqual([
      0x52,
      0x49,
      0x46,
      0x46,
      "image/webp",
    ]);
    expect(await store.delete(A, "x.webp")).toEqual({ ok: true, value: undefined });
  });
});
