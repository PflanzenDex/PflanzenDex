import { randomUUID } from "node:crypto";
import type { AccountData } from "@pflanzendex/core";
import { Hono, type Context } from "hono";
import { describe, expect, it } from "vitest";
import { createUploadGate, uploadGate, type UploadGate } from "../../kernel";
import type { AiEnv } from "../guard/client-auth";
import { callTool, type McpOptions } from "./tool-call";

// Budget 100, waits of 40 ms. The photo route of the client holds 80 bytes, the outer /mcp request holds 80 too.
const ARGS = {
  specimen: "Aloe vera – blau",
  timeZone: "Europe/Berlin",
  date: "2026-12-01",
  mimeType: "image/jpeg",
  data: Buffer.from([1, 2, 3]).toString("base64"),
  idempotencyKey: randomUUID(),
};

/** What the photo route of the harness answers: the length it got and the bytes it read. */
interface Sent {
  length: string | null;
  actual: number;
}

/** The same caller in every app: an account and an AI connection with the right to write. */
function withCaller(): (c: Context<AiEnv>, next: () => Promise<void>) => Promise<void> {
  return async (c, next) => {
    c.set("account", { id: "a", data: {} as AccountData });
    c.set("ai", { connection: { rights: "pflanzen:write" } } as never);
    await next();
  };
}

/**
 * The client routes (the tools call them) with a gated photo route, and an outer /mcp route that calls the tool.
 * `outerHolds` decides whether the outer request reserves its bytes before it calls the tool.
 */
function harness(gate: UploadGate, outerHolds: boolean) {
  const routes = new Hono<AiEnv>();
  routes.use("*", withCaller());
  routes.post(
    "*",
    uploadGate<AiEnv>(() => 80, { gate }),
    async (c) => {
      const text = await c.req.text();
      return c.json({
        length: c.req.header("content-length") ?? null,
        actual: Buffer.byteLength(text),
      });
    },
  );
  const opt: McpOptions = { routes, origins: [], version: "test", sources: false };

  const outer = new Hono<AiEnv>();
  outer.use("*", withCaller());
  const hold = outerHolds
    ? uploadGate<AiEnv>(() => 80, { gate })
    : async (_c: Context<AiEnv>, next: () => Promise<void>) => next();
  outer.post("/mcp", hold, async (c) => {
    const answer = await callTool(c, opt, { name: "attach_measurement_photo", arguments: ARGS });
    if (answer instanceof Response) return answer;
    return c.json("result" in answer ? answer.result : answer.error);
  });
  return outer;
}

describe("NFR-12 an in-process photo call skips the gate only while its outer request holds the reservation", () => {
  it("NFR-12 the photo call of a tool inside a holding /mcp request is not gated again, and it sends its content-length", async () => {
    const gate = createUploadGate({ budget: 100, accountShare: 100, waitMs: 40 });
    const res = await harness(gate, true).request("/mcp", { method: "POST" });
    const result = (await res.json()) as { isError: boolean; structuredContent: Sent };
    expect(result).toMatchObject({ isError: false });
    const sent = result.structuredContent;
    expect(sent.actual).toBeGreaterThan(0);
    expect(sent.length).toBe(String(sent.actual));
    expect(gate.held()).toBe(0);
  });

  it("NFR-12 the photo call of a tool inside a /mcp request that holds nothing is gated normally, and its refusal is a tool error with the code", async () => {
    const gate = createUploadGate({ budget: 100, accountShare: 100, waitMs: 40 });
    const holder = await gate.admit("someone-else", 90);
    expect(holder.admitted).toBe(true);
    const res = await harness(gate, false).request("/mcp", { method: "POST" });
    const result = await res.json();
    expect(result).toMatchObject({
      isError: true,
      structuredContent: { error: { code: "request.rate_limited" } },
    });
    expect(gate.held()).toBe(90);
    if (holder.admitted) holder.release();
  });
});
