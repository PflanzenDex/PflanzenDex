import { Hono } from "hono";
import { SignJWT, generateKeyPair } from "jose";
import { describe, expect, it } from "vitest";
import { isDemoBearer, refuseDemoWrites } from "./demo-guard";
import { createDemoTokens } from "./demo-tokens";

// US-ACC-07: a demo session writes no link to another account and nothing that ends its sign-in. The guard reads the
// issuer of the bearer token; the seed's callers and every other token pass.
describe("US-ACC-07 the demo session guard", () => {
  it("US-ACC-07 recognises a demo session token by its issuer and nothing else", async () => {
    const tokens = await createDemoTokens();
    const session = await tokens.issue();
    expect(isDemoBearer(`Bearer ${session.accessToken}`)).toBe(true);
    expect(isDemoBearer(undefined)).toBe(false);
    expect(isDemoBearer("Bearer valid:demo-anna")).toBe(false);
    expect(isDemoBearer("Bearer not.a.token")).toBe(false);
    const other = await generateKeyPair("ES256");
    const keycloak = await new SignJWT({})
      .setProtectedHeader({ alg: "ES256" })
      .setSubject("demo-anna")
      .setIssuer("http://auth/realm")
      .sign(other.privateKey);
    expect(isDemoBearer(`Bearer ${keycloak}`)).toBe(false);
  });

  it("US-ACC-07 refuses a write of a demo session with demo.not_available, passes its reads and passes other tokens", async () => {
    const tokens = await createDemoTokens();
    const { accessToken } = await tokens.issue();
    const app = new Hono();
    app.use("/link", refuseDemoWrites);
    app.get("/link", (c) => c.json({ read: true }));
    app.post("/link", (c) => c.json({ wrote: true }));

    const refused = await app.request("/link", {
      method: "POST",
      headers: { authorization: `Bearer ${accessToken}` },
    });
    expect(refused.status).toBe(403);
    expect(await refused.json()).toMatchObject({ error: { code: "demo.not_available" } });

    const read = await app.request("/link", {
      headers: { authorization: `Bearer ${accessToken}` },
    });
    expect(read.status).toBe(200);

    const other = await app.request("/link", {
      method: "POST",
      headers: { authorization: "Bearer valid:stranger" },
    });
    expect(other.status).toBe(200);
  });
});
