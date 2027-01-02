import { Hono } from "hono";
import { generateKeyPair, SignJWT } from "jose";
import type { Pool } from "pg";
import { beforeAll, describe, expect, it } from "vitest";
import { createTokenVerifier } from "../../account";
import { failureAnswer } from "../../failure-answer";
import { clientAuthentication, type ClientGuardOptions } from "./client-auth";

// Issue 3343: an AI client's request whose sign-in keys cannot be loaded is answered 503 `account.token_check_unavailable`,
// never 401 (which would sign the keeper out). The token is judged before any query runs, so no database is needed.
const ISSUER = "http://idp.test/realms/pflanzendex";
const AUDIENCE = "pflanzendex-api";
const pool = {} as Pool;
let bearer: string;

beforeAll(async () => {
  const { privateKey } = await generateKeyPair("RS256");
  bearer = await new SignJWT({})
    .setProtectedHeader({ alg: "RS256", kid: "k1" })
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setSubject("abc")
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(privateKey);
});

describe("US-ACC-01 an AI client's request whose sign-in keys cannot be loaded gets 503, not 401 (issue 3343)", () => {
  it("US-ACC-01 answers 'cannot be checked' (503) too (issue 3343)", async () => {
    const verifier = createTokenVerifier({
      issuer: ISSUER,
      audience: AUDIENCE,
      key: async () => {
        throw new TypeError("the key set cannot be fetched");
      },
    });
    const guard = {
      verifier,
      pool,
      connections: {},
      metadataUrl: "http://api.test/.well-known/oauth-protected-resource",
    } as unknown as ClientGuardOptions;
    const app = new Hono();
    app.onError((error, c) => failureAnswer(error, c));
    app.get("/probe/ai", clientAuthentication(guard, "read"), (c) => c.text("ok"));
    const res = await app.request("/probe/ai", { headers: { Authorization: `Bearer ${bearer}` } });
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({
      error: { code: "account.token_check_unavailable" },
    });
  });
});
