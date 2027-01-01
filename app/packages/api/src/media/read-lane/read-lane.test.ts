import { appError } from "@pflanzendex/core";
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { imageBody, imageFailure } from "../../kernel/route-helpers";
import {
  READ_ACCOUNT_SHARE_BYTES,
  READ_BUDGET_BYTES,
  READ_RETRY_AFTER_SECONDS,
} from "../../kernel/upload-limits";
import { createUploadGate, type UploadGate } from "../../kernel/upload-queue";
import {
  READ_GATE,
  READ_MCP_FACTOR,
  READ_RAW_FACTOR,
  holdRead,
  inReadScope,
  readLaneScope,
  readScope,
  readWeight,
} from "./read-lane";

// NFR-12 (issue 3459): the photo reads of a request are held in the read lane until the answer has been sent.
const MIB = 1024 * 1024;
const CHUNK = 64 * 1024;

/** A photo answer of `bytes` whose read is held in the lane of the request, as the store holds it. */
function photoApp(gate: UploadGate, bytes: number) {
  const app = new Hono();
  app.use("*", readLaneScope(gate));
  app.get("/photo", async (c) => {
    const held = await holdRead("owner", bytes);
    if (!held) return imageFailure(c, appError("request.rate_limited"));
    return imageBody(c, { bytes: new Uint8Array(bytes), contentType: "image/webp" }, "no-store");
  });
  return app;
}

describe("NFR-12 the read lane weighs and holds the stored photo reads", () => {
  it("NFR-12 a read weighs its bytes times the factor, and at most one account share", () => {
    expect(readWeight(1_000, READ_RAW_FACTOR)).toBe(3_000);
    expect(readWeight(5 * MIB, READ_RAW_FACTOR)).toBe(15 * MIB);
    expect(readWeight(5 * MIB, READ_MCP_FACTOR)).toBe(READ_ACCOUNT_SHARE_BYTES);
    expect(readWeight(1, READ_MCP_FACTOR)).toBe(8);
    expect([READ_BUDGET_BYTES, READ_ACCOUNT_SHARE_BYTES]).toEqual([24 * MIB, 18 * MIB]);
  });

  it("NFR-12 outside a request scope a read holds nothing and does not touch the lane", async () => {
    expect(READ_GATE.held()).toBe(0);
    const end = await holdRead("a", 5 * MIB);
    expect(end).toBeTypeOf("function");
    end?.();
    expect(READ_GATE.held()).toBe(0);
  });

  it("NFR-12 a scope without lane (no GET) holds nothing", async () => {
    const gate = createUploadGate({ budget: 2_000, accountShare: 2_000, waitMs: 20 });
    const scope = readScope(READ_RAW_FACTOR, false, gate);
    await inReadScope(scope, async () => {
      expect(await holdRead("a", 1_000)).toBeTypeOf("function");
    });
    expect(gate.held()).toBe(0);
    expect(scope.leases.size).toBe(0);
  });

  it("NFR-12 a read the lane cannot admit within its wait is refused and holds nothing", async () => {
    const gate = createUploadGate({ budget: 2_000, accountShare: 2_000, waitMs: 20 });
    const holder = readScope(1, true, gate);
    await inReadScope(holder, () => holdRead("other", 2_000));
    const scope = readScope(1, true, gate);
    const refused = await inReadScope(scope, () => holdRead("a", 1_000));
    expect(refused).toBeUndefined();
    expect(scope.leases.size).toBe(0);
    expect(gate.held()).toBe(2_000);
    holder.release();
    expect(gate.held()).toBe(0);
  });

  it("NFR-12 a held read is released when its scope ends", async () => {
    const gate = createUploadGate({ budget: 2_000, accountShare: 2_000, waitMs: 20 });
    const scope = readScope(1, true, gate);
    await inReadScope(scope, async () => {
      await holdRead("a", 500);
      expect(gate.held()).toBe(500);
    });
    scope.release();
    expect(gate.held()).toBe(0);
  });

  it("NFR-12 a photo answer holds its read until the client has taken the last slice", async () => {
    const gate = createUploadGate({ budget: 10 * MIB, accountShare: 10 * MIB, waitMs: 50 });
    const bytes = 200 * 1024;
    const weight = readWeight(bytes, READ_RAW_FACTOR);
    const res = await photoApp(gate, bytes).request("/photo");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-length")).toBe(String(bytes));
    expect(gate.held()).toBe(weight);
    const body = res.body;
    if (!body) throw new Error("no body");
    const reader = body.getReader();
    const first = await reader.read();
    expect(first.value?.byteLength).toBe(CHUNK);
    expect(gate.held()).toBe(weight);
    let total = first.value?.byteLength ?? 0;
    for (let next = await reader.read(); !next.done; next = await reader.read()) {
      total += next.value.byteLength;
    }
    expect(total).toBe(bytes);
    expect(gate.held()).toBe(0);
  });

  it("NFR-12 a refused photo read answers 429 with Retry-After and its code, never not found", async () => {
    const gate = createUploadGate({ budget: 2_000, accountShare: 2_000, waitMs: 20 });
    const holder = readScope(1, true, gate);
    await inReadScope(holder, () => holdRead("other", 2_000));
    const res = await photoApp(gate, 100).request("/photo");
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe(String(READ_RETRY_AFTER_SECONDS));
    expect(await res.json()).toMatchObject({ error: { code: "request.rate_limited" } });
    holder.release();
  });

  it("NFR-12 sixty reads of one account wait their turn in the lane, all answer 200, and the lane is empty after", async () => {
    const gate = createUploadGate({
      budget: READ_BUDGET_BYTES,
      accountShare: READ_ACCOUNT_SHARE_BYTES,
      waitMs: 5_000,
      queueMax: 64,
      queuePerAccount: 64,
    });
    const app = photoApp(gate, MIB);
    const sizes = await Promise.all(
      Array.from({ length: 60 }, async () => {
        const res = await app.request("/photo");
        expect(res.status).toBe(200);
        return (await res.arrayBuffer()).byteLength;
      }),
    );
    expect(sizes.every((size) => size === MIB)).toBe(true);
    expect(gate.held()).toBe(0);
  });

  it("NFR-12 a cancelled photo answer ends its lease", async () => {
    const gate = createUploadGate({ budget: 10 * MIB, accountShare: 10 * MIB, waitMs: 50 });
    const bytes = 200 * 1024;
    const res = await photoApp(gate, bytes).request("/photo");
    const body = res.body;
    if (!body) throw new Error("no body");
    const reader = body.getReader();
    await reader.read();
    expect(gate.held()).toBe(readWeight(bytes, READ_RAW_FACTOR));
    await reader.cancel();
    expect(gate.held()).toBe(0);
  });
});
