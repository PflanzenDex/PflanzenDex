import { createRemoteJWKSet, errors, jwtVerify, type JWTVerifyGetKey } from "jose";

export type TokenVerifier = (token: string) => Promise<Record<string, unknown> | null>;

export type VerifierOptions = {
  issuer: string;
  audience: string;
  /**
   * Where to fetch the keys when that differs from the issuer's address, e.g. inside a container network while the
   * issuer is the public address (TE-03). The `iss` claim is still checked against `issuer`.
   */
  jwksUrl?: string;
  /** Key source; otherwise the sign-in service's keys (JWKS) are loaded and cached. */
  key?: JWTVerifyGetKey;
};

/**
 * The sign-in service's keys cannot be loaded now (no answer, a failure, a timeout, or an answer that is no key set), so the
 * token cannot be judged. The caller answers "cannot be checked" (503, `account.token_check_unavailable`), never "not signed
 * in": a failure of the keys ends no session (US-ACC-01, issue 3343).
 */
export class TokenCheckUnavailable extends Error {
  constructor() {
    super("The sign-in service's keys cannot be loaded");
    this.name = "TokenCheckUnavailable";
  }
}

// The errors of the key lookup that judge the token itself: no key of its id, several keys of its id, or an algorithm the
// key cannot carry. Any other failure of the lookup says that the keys are not there.
const TOKEN_VERDICTS = [
  errors.JWKSNoMatchingKey,
  errors.JWKSMultipleMatchingKeys,
  errors.JOSENotSupported,
];

function keyOrUnavailable(key: JWTVerifyGetKey): JWTVerifyGetKey {
  return async (header, token) => {
    try {
      return await key(header, token);
    } catch (error) {
      if (TOKEN_VERDICTS.some((verdict) => error instanceof verdict)) throw error;
      throw new TokenCheckUnavailable();
    }
  };
}

/**
 * Verifies signature, issuer, audience and expiry of an access token of the sign-in service (E-03, FR-ACC-03).
 * Only asymmetric algorithms are allowed, so `alg: none` and shared secrets are ruled out.
 * A token that fails the checks yields `null`; the reason is deliberately not passed on to callers. When the keys cannot be
 * loaded the verifier throws `TokenCheckUnavailable` instead: it never answers "not signed in" for a failure of the keys
 * (US-ACC-01, issue 3343).
 */
export function createTokenVerifier(opt: VerifierOptions): TokenVerifier {
  const key = keyOrUnavailable(
    opt.key ??
      createRemoteJWKSet(
        new URL(opt.jwksUrl ?? `${opt.issuer.replace(/\/$/, "")}/protocol/openid-connect/certs`),
      ),
  );
  return async (token) => {
    try {
      const { payload } = await jwtVerify(token, key, {
        issuer: opt.issuer,
        audience: opt.audience,
        algorithms: ["RS256", "ES256", "PS256"],
      });
      return payload;
    } catch (error) {
      if (error instanceof TokenCheckUnavailable) throw error;
      return null;
    }
  };
}
