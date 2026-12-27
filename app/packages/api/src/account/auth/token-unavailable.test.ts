import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { Pool } from "pg";
import { createLocalJWKSet, generateKeyPair, SignJWT } from "jose";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../../app";
import { createTokenVerifier, TokenCheckUnavailable, type TokenVerifier } from "./token";

// Issue 3343: a request whose sign-in keys cannot be loaded is answered 503 `account.token_check_unavailable` at every
// caller that checks a token, never 401 (which would sign the keeper out). No database is needed: the token is judged
// before any query runs.
const ISSUER = "http://idp.test/realms/pflanzendex";
const AUDIENCE = "pflanzendex-api";
const pool = {} as Pool;
let privateKey: CryptoKey;
let bearer: string;

beforeAll(async () => {
  privateKey = (await generateKeyPair("RS256")).privateKey;
  bearer = await new SignJWT({})
    .setProtectedHeader({ alg: "RS256", kid: "k1" })
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setSubject("abc")
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(privateKey);
});

/** An address that answers nothing: the key set cannot be fetched from it. */
async function closedKeyUrl(): Promise<string> {
  const server: Server = createServer();
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const { port } = server.address() as AddressInfo;
  await new Promise<void>((done) => server.close(() => done()));
  return `http://127.0.0.1:${port}/certs`;
}

const keysDown = async (): Promise<TokenVerifier> =>
  createTokenVerifier({ issuer: ISSUER, audience: AUDIENCE, jwksUrl: await closedKeyUrl() });

const headers = () => ({ Authorization: `Bearer ${bearer}`, "Content-Type": "application/json" });

describe("US-ACC-01 a request whose sign-in keys cannot be loaded gets 503, not 401 (issue 3343)", () => {
  it.each([
    ["the account", "GET", "/account", undefined],
    ["the registration with an invitation", "POST", "/registration/invitation", '{"code":"x"}'],
  ])(
    "US-ACC-01 %s answers 'cannot be checked' (503) (issue 3343)",
    async (_, method, path, body) => {
      const app = createApp({ reviewer: await keysDown(), pool });
      const res = await app.request(path, { method, headers: headers(), body: body ?? null });
      expect(res.status).toBe(503);
      expect(await res.json()).toMatchObject({
        error: { code: "account.token_check_unavailable" },
      });
    },
  );

  it("US-ACC-01 a token whose key is not in a key set that answers is still refused with 401 (issue 3343)", async () => {
    const reviewer = createTokenVerifier({
      issuer: ISSUER,
      audience: AUDIENCE,
      key: createLocalJWKSet({ keys: [] }),
    });
    const res = await createApp({ reviewer, pool }).request("/account", { headers: headers() });
    expect(res.status).toBe(401);
  });

  it("US-ACC-01 the unavailable verdict is the thrown class, not a null answer (issue 3343)", async () => {
    await expect((await keysDown())(bearer)).rejects.toBeInstanceOf(TokenCheckUnavailable);
  });
});
