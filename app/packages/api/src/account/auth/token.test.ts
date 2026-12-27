import { createServer, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { exportJWK, generateKeyPair, SignJWT, createLocalJWKSet, type JWK } from "jose";
import { beforeAll, describe, expect, it } from "vitest";
import { createTokenVerifier, TokenCheckUnavailable } from "./token";

// Token verification against a locally generated key, without a running sign-in service (US-ACC-01, FR-ACC-03).
const ISSUER = "http://idp.test/realms/pflanzendex";
const AUDIENCE = "pflanzendex-api";
let privateKey: CryptoKey;
let reviewer: ReturnType<typeof createTokenVerifier>;

async function sign(
  claims: Record<string, unknown>,
  opt: { issuer?: string; audience?: string; expiry?: string; key?: CryptoKey } = {},
) {
  return new SignJWT(claims)
    .setProtectedHeader({ alg: "RS256", kid: "k1" })
    .setIssuer(opt.issuer ?? ISSUER)
    .setAudience(opt.audience ?? AUDIENCE)
    .setSubject("abc")
    .setIssuedAt()
    .setExpirationTime(opt.expiry ?? "5m")
    .sign(opt.key ?? privateKey);
}

beforeAll(async () => {
  const pair = await generateKeyPair("RS256");
  privateKey = pair.privateKey;
  const jwk: JWK = { ...(await exportJWK(pair.publicKey)), kid: "k1", alg: "RS256" };
  reviewer = createTokenVerifier({
    issuer: ISSUER,
    audience: AUDIENCE,
    key: createLocalJWKSet({ keys: [jwk] }),
  });
});

describe("verify token (US-ACC-01)", () => {
  it("accepts a valid token and returns the claims", async () => {
    const a = await reviewer(await sign({ email: "a@b.test" }));
    expect(a?.["sub"]).toBe("abc");
    expect(a?.["email"]).toBe("a@b.test");
  });

  it("rejects a token with the wrong issuer", async () => {
    expect(await reviewer(await sign({}, { issuer: "http://evil.test" }))).toBeNull();
  });

  it("rejects a token for another audience", async () => {
    expect(await reviewer(await sign({}, { audience: "other-api" }))).toBeNull();
  });

  it("rejects an expired token", async () => {
    const t = await sign({}, { expiry: "-1m" });
    expect(await reviewer(t)).toBeNull();
  });

  it("rejects a token signed with a foreign key", async () => {
    const foreign = await generateKeyPair("RS256");
    expect(await reviewer(await sign({}, { key: foreign.privateKey }))).toBeNull();
  });

  it("rejects a valid token whose payload was changed after signing (forged signature)", async () => {
    const token = await sign({ email: "a@b.test" });
    const [header, payload, signature] = token.split(".");
    const claims = JSON.parse(Buffer.from(payload ?? "", "base64url").toString()) as Record<
      string,
      unknown
    >;
    // Same signature, another subject: only the changed payload differs from the accepted token.
    const forged = Buffer.from(JSON.stringify({ ...claims, sub: "someone-else" })).toString(
      "base64url",
    );
    expect((await reviewer(token))?.["sub"]).toBe("abc");
    expect(await reviewer(`${header}.${forged}.${signature}`)).toBeNull();
  });

  it("rejects nonsense and unsigned tokens", async () => {
    expect(await reviewer("no-token")).toBeNull();
    const without = `${btoa('{"alg":"none"}')}.${btoa(`{"iss":"${ISSUER}","aud":"${AUDIENCE}","sub":"x"}`)}.`;
    expect(await reviewer(without)).toBeNull();
  });
});

describe("keys from a separate address (TE-03)", () => {
  it("TE-03 fetches the keys from jwksUrl while the issuer stays the public address", async () => {
    const pair = await generateKeyPair("RS256");
    const jwk: JWK = { ...(await exportJWK(pair.publicKey)), kid: "k1", alg: "RS256" };
    const requested: string[] = [];
    const server: Server = createServer((req, res) => {
      requested.push(req.url ?? "");
      res.setHeader("content-type", "application/json").end(JSON.stringify({ keys: [jwk] }));
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    try {
      const { port } = server.address() as AddressInfo;
      const verify = createTokenVerifier({
        issuer: ISSUER,
        audience: AUDIENCE,
        jwksUrl: `http://127.0.0.1:${port}/internal/certs`,
      });
      const good = await sign({}, { key: pair.privateKey });
      expect((await verify(good))?.["sub"]).toBe("abc");
      expect(requested).toEqual(["/internal/certs"]);
      // The issuer check still uses the public address.
      expect(
        await verify(await sign({}, { key: pair.privateKey, issuer: "http://evil.test" })),
      ).toBeNull();
    } finally {
      await new Promise((done) => server.close(done));
    }
  });
});

// Issue 3343: when the sign-in service's keys cannot be loaded, the verifier cannot judge the token. It says so
// (TokenCheckUnavailable, answered as 503) and never "not signed in": a keeper whose token is fine stays signed in.
describe("US-ACC-01 a token whose keys cannot be loaded is not refused (issue 3343)", () => {
  /** A key set served by `answer` on a free local port; `close` stops it, so the address then answers nothing. */
  async function keySetAt(answer: (res: ServerResponse) => void) {
    const server: Server = createServer((_req, res) => answer(res));
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const { port } = server.address() as AddressInfo;
    return {
      url: `http://127.0.0.1:${port}/certs`,
      close: () => new Promise<void>((done) => server.close(() => done())),
    };
  }
  const verifierAt = (jwksUrl: string) =>
    createTokenVerifier({ issuer: ISSUER, audience: AUDIENCE, jwksUrl });

  it.each([
    [
      "no answer",
      async () => {
        const down = await keySetAt(() => undefined);
        await down.close();
        return down.url;
      },
    ],
    [
      "a server failure",
      async () =>
        (
          await keySetAt((res) => {
            res.statusCode = 500;
            res.end("boom");
          })
        ).url,
    ],
    [
      "an answer that is no key set",
      async () =>
        (
          await keySetAt((res) => {
            res.setHeader("content-type", "application/json").end("{ not json");
          })
        ).url,
    ],
    [
      "a key set without keys",
      async () =>
        (
          await keySetAt((res) => {
            res.setHeader("content-type", "application/json").end(JSON.stringify({ nothing: 1 }));
          })
        ).url,
    ],
  ])(
    "US-ACC-01 keys that come with %s answer 'cannot be checked', never a refusal (issue 3343)",
    async (_, keysUrl) => {
      const verify = verifierAt(await keysUrl());
      await expect(verify(await sign({}))).rejects.toBeInstanceOf(TokenCheckUnavailable);
    },
  );

  it("US-ACC-01 a key set at hand that does not know the token's key id still refuses it (issue 3343)", async () => {
    const token = await new SignJWT({})
      .setProtectedHeader({ alg: "RS256", kid: "unknown" })
      .setIssuer(ISSUER)
      .setAudience(AUDIENCE)
      .setSubject("abc")
      .setExpirationTime("5m")
      .sign(privateKey);
    expect(await reviewer(token)).toBeNull();
  });

  it("US-ACC-01 an algorithm that is not allowed still refuses the token (issue 3343)", async () => {
    const token = await new SignJWT({})
      .setProtectedHeader({ alg: "HS256", kid: "k1" })
      .setIssuer(ISSUER)
      .setAudience(AUDIENCE)
      .setSubject("abc")
      .setExpirationTime("5m")
      .sign(new TextEncoder().encode("a-shared-secret-of-enough-length-for-hs256"));
    expect(await reviewer(token)).toBeNull();
  });
});
