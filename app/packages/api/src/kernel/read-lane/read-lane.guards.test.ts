import type { AccountData } from "@pflanzendex/core";
import { appError } from "@pflanzendex/core";
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import type { AuthEnv } from "../auth-env";
import { imageBody, imageFailure } from "../route-helpers";
import { createUploadGate, type UploadGate } from "../upload-queue";
import {
  handOverReads,
  holdRead,
  inReadScope,
  READ_MCP_FACTOR,
  readLaneScope,
  readScope,
  readWeight,
} from "./read-lane";

// NFR-12 (issue 3459), review round 3: the signed-in requester pays for a read, a HEAD read is held like a GET, a queued
// read leaves the lane when its request is gone, a read held after its scope has ended ends at once, and the reads of an
// MCP tool call last until the enclosing answer has been sent.
const MIB = 1024 * 1024;

/** A photo answer of `bytes` read for the owner; the signed-in requester comes from the header `x-account`. */
function photoApp(gate: UploadGate, bytes: number) {
  const app = new Hono<AuthEnv>();
  app.use("*", readLaneScope(gate));
  app.use("*", async (c, next) => {
    c.set("account", { id: c.req.header("x-account") ?? "anon", data: {} as AccountData });
    await next();
  });
  app.get("/photo", async (c) => {
    const held = await holdRead("owner", bytes);
    if (!held) return imageFailure(c, appError("request.rate_limited"));
    return imageBody(c, { bytes: new Uint8Array(bytes), contentType: "image/webp" }, "no-store");
  });
  return app;
}

describe("NFR-12 the read lane charges the requester and ends each lease at the right time", () => {
  it("NFR-12 a read is charged to the signed-in requester, not to the owner of the photo", async () => {
    const gate = createUploadGate({ budget: 10 * MIB, accountShare: 4 * MIB, waitMs: 20 });
    const res = await photoApp(gate, MIB).request("/photo", { headers: { "x-account": "friend" } });
    expect(res.status).toBe(200);
    expect(gate.heldBy("friend")).toBe(3 * MIB);
    expect(gate.heldBy("owner")).toBe(0);
    await res.arrayBuffer();
    expect(gate.held()).toBe(0);
  });

  it("NFR-12 a HEAD read is held like a GET: a refused HEAD answers 429, an admitted one holds nothing after its answer", async () => {
    const gate = createUploadGate({ budget: 2 * MIB, accountShare: 2 * MIB, waitMs: 20 });
    const holder = readScope(1, true, gate);
    await inReadScope(holder, () => holdRead("other", 2 * MIB));
    const refused = await photoApp(gate, MIB).request("/photo", { method: "HEAD" });
    expect(refused.status).toBe(429);
    holder.release();
    const admitted = await photoApp(gate, MIB).request("/photo", { method: "HEAD" });
    expect(admitted.status).toBe(200);
    expect(gate.held()).toBe(0);
  });

  it("NFR-12 a queued read whose request is aborted leaves the lane queue at once", async () => {
    const gate = createUploadGate({
      budget: 2 * MIB,
      accountShare: 2 * MIB,
      waitMs: 5_000,
      queueMax: 8,
      queuePerAccount: 8,
    });
    const holder = readScope(1, true, gate);
    await inReadScope(holder, () => holdRead("other", 2 * MIB));
    const abort = new AbortController();
    const scope = readScope(1, true, gate, { signal: abort.signal });
    const waiting = inReadScope(scope, () => holdRead("a", MIB));
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(gate.waiting()).toBe(1);
    abort.abort();
    expect(await waiting).toBeUndefined();
    expect(gate.waiting()).toBe(0);
    holder.release();
  });

  it("NFR-12 a read held after its scope has ended ends at once and holds nothing", async () => {
    const gate = createUploadGate({ budget: 2_000, accountShare: 2_000, waitMs: 20 });
    const scope = readScope(1, true, gate);
    scope.release();
    const end = await inReadScope(scope, () => holdRead("a", 500));
    expect(end).toBeTypeOf("function");
    expect(gate.held()).toBe(0);
    expect(scope.leases.size).toBe(0);
  });

  it("NFR-12 the reads of an MCP tool call stay held until the enclosing answer has been sent", async () => {
    const gate = createUploadGate({ budget: 10 * MIB, accountShare: 10 * MIB, waitMs: 50 });
    const bytes = 200 * 1024;
    const app = new Hono();
    app.use("*", readLaneScope(gate));
    app.get("/call", async (c) => {
      const inner = readScope(READ_MCP_FACTOR, true, gate);
      await inReadScope(inner, () => holdRead("owner", bytes));
      handOverReads(inner);
      return imageBody(c, { bytes: new Uint8Array(bytes), contentType: "image/webp" }, "no-store");
    });
    const res = await app.request("/call");
    expect(gate.held()).toBe(readWeight(bytes, READ_MCP_FACTOR));
    await res.arrayBuffer();
    expect(gate.held()).toBe(0);
  });

  it("NFR-12 outside a request, the reads of a finished tool call end at once", async () => {
    const gate = createUploadGate({ budget: 10 * MIB, accountShare: 10 * MIB, waitMs: 50 });
    const inner = readScope(READ_MCP_FACTOR, true, gate);
    await inReadScope(inner, () => holdRead("a", 1_000));
    handOverReads(inner);
    expect(gate.held()).toBe(0);
  });
});
