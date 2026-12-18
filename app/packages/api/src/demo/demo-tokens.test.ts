import { SignJWT, generateKeyPair } from "jose";
import { describe, expect, it } from "vitest";
import { accountFromClaims } from "@pflanzendex/core";
import { createTokenVerifier } from "../account";
import { acceptDemoTokens, createDemoTokens, demoVerifier } from "./demo-tokens";
import { DEMO_AUDIENCE, DEMO_ISSUER, DEMO_SESSION } from "./demo-subjects";

// US-ACC-07: the demo session token. Only the demo account passes; every other token is refused, and the sign-in
// service's verifier and the AI verifier never accept a demo token.
const SIGN_IN_ISSUER = "https://auth.example.test/realms/pflanzendex";
const AI_RESOURCE = "https://app.example.test/api/mcp";

/** A token signed with a key of the test, with the given claims (the server key is never exposed). */
async function signed(
  privateKey: CryptoKey,
  claims: { sub?: string; iss?: string; aud?: string; exp?: number },
) {
  const builder = new SignJWT({ email: "x@example.test", email_verified: true, name: "X" })
    .setProtectedHeader({ alg: "ES256" })
    .setSubject(claims.sub ?? DEMO_SESSION.subject)
    .setIssuer(claims.iss ?? DEMO_ISSUER)
    .setAudience(claims.aud ?? DEMO_AUDIENCE)
    .setIssuedAt();
  return (
    claims.exp === undefined
      ? builder.setExpirationTime("1h")
      : builder.setExpirationTime(claims.exp)
  ).sign(privateKey);
}

describe("US-ACC-07 the demo session token", () => {
  it("US-ACC-07 issues a token that the demo verifier accepts, for the demo account and nobody else", async () => {
    const tokens = await createDemoTokens();
    const session = await tokens.issue();
    expect(session.tokenType).toBe("Bearer");
    expect(session.profile).toEqual({
      sub: "demo-anna",
      email: "demo-anna@example.test",
      email_verified: true,
      name: "Anna",
    });
    const claims = await tokens.verify(session.accessToken);
    expect(claims).not.toBeNull();
    const account = accountFromClaims(claims ?? {});
    expect(account).toEqual({
      subject: "demo-anna",
      email: "demo-anna@example.test",
      displayName: "Anna",
      emailConfirmed: true,
    });
  });

  it("US-ACC-07 ends the session after 12 hours and refuses it then", async () => {
    const issuedThirteenHoursAgo = Date.now() - 13 * 60 * 60 * 1000;
    const tokens = await createDemoTokens(() => issuedThirteenHoursAgo);
    const session = await tokens.issue();
    expect(session.expiresAt).toBeLessThan(Date.now() / 1000);
    expect(await tokens.verify(session.accessToken)).toBeNull();
  });

  it("US-ACC-07 refuses a token of another subject, even when it has the demo issuer and audience", async () => {
    const key = await generateKeyPair("ES256");
    const verify = demoVerifier(key.publicKey);
    expect(await verify(await signed(key.privateKey, { sub: "demo-ben" }))).toBeNull();
    expect(await verify(await signed(key.privateKey, { sub: "a-real-person" }))).toBeNull();
    expect(await verify(await signed(key.privateKey, {}))).not.toBeNull();
  });

  it("US-ACC-07 refuses a forged token, a wrong issuer, a wrong audience and an expired one", async () => {
    const key = await generateKeyPair("ES256");
    const forger = await generateKeyPair("ES256");
    const verify = demoVerifier(key.publicKey);
    expect(await verify(await signed(forger.privateKey, {}))).toBeNull();
    expect(await verify(await signed(key.privateKey, { iss: SIGN_IN_ISSUER }))).toBeNull();
    expect(await verify(await signed(key.privateKey, { aud: AI_RESOURCE }))).toBeNull();
    const past = Math.floor(Date.now() / 1000) - 60;
    expect(await verify(await signed(key.privateKey, { exp: past }))).toBeNull();
    expect(await verify("not-a-token")).toBeNull();
  });

  it("US-ACC-07 routes a demo-issued token to the demo verifier only and every other token to the sign-in verifier", async () => {
    const calls: string[] = [];
    const signIn = async (token: string) => {
      calls.push(`sign-in:${token}`);
      return null;
    };
    const demo = async (token: string) => {
      calls.push(`demo:${token}`);
      return { sub: DEMO_SESSION.subject };
    };
    const reviewer = acceptDemoTokens(signIn, demo);
    const key = await generateKeyPair("ES256");
    const demoToken = await signed(key.privateKey, {});
    const keycloakToken = await signed(key.privateKey, { iss: SIGN_IN_ISSUER });
    expect(await reviewer(demoToken)).toEqual({ sub: DEMO_SESSION.subject });
    expect(await reviewer(keycloakToken)).toBeNull();
    expect(calls).toEqual([`demo:${demoToken}`, `sign-in:${keycloakToken}`]);
    expect(await reviewer("garbage")).toBeNull();
    expect(calls.at(-1)).toBe("sign-in:garbage");
  });

  it("US-ACC-07 refuses a demo session token at the AI interface, which takes sign-in tokens with its own audience", async () => {
    const tokens = await createDemoTokens();
    const session = await tokens.issue();
    const keys = await generateKeyPair("ES256");
    const aiVerifier = createTokenVerifier({
      issuer: SIGN_IN_ISSUER,
      audience: AI_RESOURCE,
      key: async () => keys.publicKey,
    });
    expect(await aiVerifier(session.accessToken)).toBeNull();
  });
});
