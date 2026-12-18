import { SignJWT, decodeJwt, generateKeyPair, jwtVerify } from "jose";
import { MS_PER_SECOND } from "@pflanzendex/core";
import type { TokenVerifier } from "../account";
import { DEMO_AUDIENCE, DEMO_ISSUER, DEMO_SESSION, DEMO_SESSION_SECONDS } from "./demo-subjects";

// Demo session tokens (US-ACC-07). The server signs them with an ES256 key that exists only in memory: a restart ends every
// demo session, and no other server or key can mint one. A demo token is accepted for the API routes only, as the demo
// account and nothing else; the Keycloak verifier and the AI verifier never see a demo token as valid.

type PublicKey = Awaited<ReturnType<typeof generateKeyPair>>["publicKey"];

/** What the web app needs to start a demo session: the token, its end (epoch seconds) and the profile of the account. */
export type DemoSession = {
  accessToken: string;
  tokenType: "Bearer";
  expiresAt: number;
  profile: { sub: string; email: string; email_verified: true; name: string };
};

export type DemoTokens = {
  /** Issues a session token for the demo account, valid for `DEMO_SESSION_SECONDS`. */
  issue(): Promise<DemoSession>;
  /** Verifies a demo session token: signature, issuer, audience, expiry and the demo subject. */
  verify: TokenVerifier;
};

/** The verifier of demo session tokens for one public key: only the demo account's subject passes. */
export function demoVerifier(publicKey: PublicKey): TokenVerifier {
  return async (token) => {
    try {
      const { payload } = await jwtVerify(token, publicKey, {
        issuer: DEMO_ISSUER,
        audience: DEMO_AUDIENCE,
        algorithms: ["ES256"],
      });
      return payload.sub === DEMO_SESSION.subject ? payload : null;
    } catch {
      return null;
    }
  };
}

/**
 * The demo tokens of this server: a new key pair in memory, issuing with `now` as the clock (tests inject it). The
 * verifier is the one of the key.
 */
export async function createDemoTokens(now: () => number = Date.now): Promise<DemoTokens> {
  const { privateKey, publicKey } = await generateKeyPair("ES256");
  return {
    verify: demoVerifier(publicKey),
    async issue() {
      const issuedAt = Math.floor(now() / MS_PER_SECOND);
      const expiresAt = issuedAt + DEMO_SESSION_SECONDS;
      const accessToken = await new SignJWT({
        email: DEMO_SESSION.email,
        email_verified: true,
        name: DEMO_SESSION.name,
      })
        .setProtectedHeader({ alg: "ES256", typ: "JWT" })
        .setSubject(DEMO_SESSION.subject)
        .setIssuer(DEMO_ISSUER)
        .setAudience(DEMO_AUDIENCE)
        .setIssuedAt(issuedAt)
        .setExpirationTime(expiresAt)
        .sign(privateKey);
      return {
        accessToken,
        tokenType: "Bearer",
        expiresAt,
        profile: {
          sub: DEMO_SESSION.subject,
          email: DEMO_SESSION.email,
          email_verified: true,
          name: DEMO_SESSION.name,
        },
      };
    },
  };
}

/** The issuer a token names, read without verifying it: it only chooses the verifier, which checks everything. */
function issuerOf(token: string): unknown {
  try {
    return decodeJwt(token).iss;
  } catch {
    return undefined;
  }
}

/**
 * The reviewer of the API: a token of the demo issuer goes to the demo verifier only, every other token goes to the
 * sign-in service's verifier unchanged. A demo-issued token that fails the demo check gets no second chance at the
 * sign-in service's keys.
 */
export function acceptDemoTokens(signIn: TokenVerifier, demo: TokenVerifier): TokenVerifier {
  return (token) => (issuerOf(token) === DEMO_ISSUER ? demo(token) : signIn(token));
}

/** The reviewer of the API with the demo on (`demo` set), otherwise the sign-in verifier unchanged. */
export function reviewerWithDemo(
  signIn: TokenVerifier,
  demo: { tokens: DemoTokens } | undefined,
): TokenVerifier {
  return demo ? acceptDemoTokens(signIn, demo.tokens.verify) : signIn;
}
