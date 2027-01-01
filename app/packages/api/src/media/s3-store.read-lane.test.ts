import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, describe, expect, it } from "vitest";
import { createS3Client, createS3ObjectStore, type S3Config, type S3Timeouts } from "./index";
import {
  createUploadGate,
  holdRead,
  inReadScope,
  READ_GATE,
  READ_RAW_FACTOR,
  readScope,
} from "../kernel";

// NFR-12 (issue 3459): a stored photo read through the object store holds its bytes in the read lane of the request.
// The servers are real local HTTP servers, as in s3-store.timeouts.test.ts.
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

/** Answers a photo of four bytes in time. */
const answering = await listen((_req, res) => {
  res.writeHead(200, { "content-type": "image/webp", "content-length": "4" });
  res.end(Buffer.from([0x52, 0x49, 0x46, 0x46]));
});

/** Sends the headers of a 100-byte photo, then ten bytes; `gone` resolves when the client has closed the connection. */
let bodyGone: () => void = () => undefined;
const gone = new Promise<void>((resolve) => {
  bodyGone = resolve;
});
const stalling = await listen((_req, res) => {
  res.writeHead(200, { "content-type": "image/webp", "content-length": "100" });
  res.write(Buffer.alloc(10));
  res.once("close", () => bodyGone());
});

/** Like `stalling`, with a response checksum: the SDK then wraps the body in a checksum stream of its own (review round 3). */
let checksumBodyGone: () => void = () => undefined;
const checksumGone = new Promise<void>((resolve) => {
  checksumBodyGone = resolve;
});
const checksummed = await listen((_req, res) => {
  res.writeHead(200, {
    "content-type": "image/webp",
    "content-length": "100",
    "x-amz-checksum-crc32": "AAAAAA==",
  });
  res.write(Buffer.alloc(10));
  res.once("close", () => checksumBodyGone());
});

afterAll(() => {
  for (const { server } of [answering, stalling, checksummed]) {
    server.closeAllConnections();
    server.close();
  }
});

describe("NFR-12 a stored photo read is held in the read lane of its request", () => {
  it("NFR-12 a photo read inside a request scope holds three times its length until the scope ends", async () => {
    const gate = createUploadGate({ budget: 1_000, accountShare: 1_000, waitMs: 500 });
    const store = createS3ObjectStore(
      configFor(answering.port),
      createS3Client(configFor(answering.port), fast),
      fast,
    );
    const scope = readScope(READ_RAW_FACTOR, true, gate);
    const got = await inReadScope(scope, () => store.get(A, "x.webp"));
    expect(got.ok && got.value.bytes.byteLength).toBe(4);
    expect(gate.held()).toBe(12);
    scope.release();
    expect(gate.held()).toBe(0);
  });

  it("NFR-12 a photo read the lane refuses answers request.rate_limited, never not found, and closes the body", async () => {
    const gate = createUploadGate({ budget: 20, accountShare: 20, waitMs: 20 });
    const holder = readScope(1, true, gate);
    await inReadScope(holder, () => holdRead("other", 20));
    const store = createS3ObjectStore(
      configFor(stalling.port),
      createS3Client(configFor(stalling.port), fast),
      fast,
    );
    const scope = readScope(READ_RAW_FACTOR, true, gate);
    const got = await inReadScope(scope, () => store.get(A, "x.webp"));
    expect(!got.ok && got.error.code).toBe("request.rate_limited");
    await gone;
    expect(gate.held()).toBe(20);
    holder.release();
  });

  it("NFR-12 a refused read of a body with a response checksum ends no process and closes the socket", async () => {
    const gate = createUploadGate({ budget: 20, accountShare: 20, waitMs: 20 });
    const holder = readScope(1, true, gate);
    await inReadScope(holder, () => holdRead("other", 20));
    const store = createS3ObjectStore(
      configFor(checksummed.port),
      createS3Client(configFor(checksummed.port), fast),
      fast,
    );
    const scope = readScope(READ_RAW_FACTOR, true, gate);
    const got = await inReadScope(scope, () => store.get(A, "x.webp"));
    expect(!got.ok && got.error.code).toBe("request.rate_limited");
    await checksumGone;
    holder.release();
  });

  it("NFR-12 a photo read outside a request scope returns the bytes and holds nothing", async () => {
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
    expect(READ_GATE.held()).toBe(0);
  });
});
