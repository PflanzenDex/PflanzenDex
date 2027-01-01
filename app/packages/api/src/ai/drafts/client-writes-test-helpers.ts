// The app with an AI client for the tests of the write tools (US-KI-14, US-KI-15): sign-in of the web app and of the AI
// client without a sign-in service, a call of a route, a call of an MCP tool and the right the keeper gives a client.
import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { createApp, type AppOptions } from "../../app";

export type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
export const WRITE = "pflanzen:write";
export const DRAFT = "pflanzen:draft";
/** The clock of the app in these tests. */
export const NOW = new Date("2026-11-02T10:00:00Z");
const CLIENT = "https://claude.ai/oauth/mcp-oauth-client-metadata";

export const web = (sub: string) => `valid:${sub}`;
export const ai = (sub: string, scope = WRITE) => `ai|${sub}|${CLIENT}|${scope}`;

type Extra = Pick<AppOptions, "features" | "media" | "phaseLocation"> & { aiClock?: () => Date };

const optionsOf = (pool: Pool, { aiClock, ...extra }: Extra): AppOptions => ({
  reviewer: async (t) =>
    t.startsWith("valid:")
      ? { sub: t.slice(6), email: "x@example.test", name: "T", email_verified: true }
      : null,
  pool,
  clock: () => NOW,
  ...extra,
  ai: {
    verifier: async (t) => {
      const [kind, sub, client, scope] = t.split("|");
      return kind === "ai"
        ? { sub, email: `${sub}@example.test`, name: "T", email_verified: true, azp: client, scope }
        : null;
    },
    resource: "https://pflanzendex.example/mcp",
    issuer: "https://login.example/realms/p",
    ...(aiClock ? { clock: aiClock } : {}),
  },
});

/** The app under test on `pool`, and the calls the tests make against it. */
export function clientApp(pool: Pool, extra: Extra = {}) {
  const options = optionsOf(pool, extra);
  const app = createApp(options);
  async function call(
    token: string,
    method: string,
    path: string,
    ...[body, key = randomUUID()]: [body?: unknown, key?: string]
  ) {
    // A client declares the length of its body; without it the upload gate reserves the largest body (NFR-12).
    const text = body === undefined ? undefined : JSON.stringify(body);
    const res = await app.request(path, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
        "idempotency-key": key,
        ...(text === undefined ? {} : { "content-length": String(Buffer.byteLength(text)) }),
      },
      ...(text === undefined ? {} : { body: text }),
    });
    return { status: res.status, body: (await res.json().catch(() => ({}))) as Json };
  }
  let rpcId = 1;
  async function tool(sub: string, name: string, args: Json, scope = WRITE) {
    const text = JSON.stringify({
      jsonrpc: "2.0",
      id: rpcId++,
      method: "tools/call",
      params: { name, arguments: { idempotencyKey: randomUUID(), ...args } },
    });
    const res = await app.request("/mcp", {
      method: "POST",
      headers: {
        authorization: `Bearer ${ai(sub, scope)}`,
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "content-length": String(Buffer.byteLength(text)),
      },
      body: text,
    });
    const result = ((await res.json()) as Json)["result"] as Json;
    return { error: result["isError"] as boolean, body: result["structuredContent"] as Json };
  }
  /** The keeper allows the right in the app; the token's scope then decides the effective right (US-KI-07). */
  async function allow(sub: string, rights: "drafts" | "write") {
    await tool(sub, "get_session", {}, WRITE);
    const [connection] = (await call(web(sub), "GET", "/ai/connections")).body["connections"];
    await call(web(sub), "PUT", `/ai/connections/${connection.id}/rights`, { rights });
  }
  return { options, call, tool, allow };
}
export type ClientApp = ReturnType<typeof clientApp>;
