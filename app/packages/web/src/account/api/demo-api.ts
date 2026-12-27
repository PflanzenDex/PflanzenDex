import { useEffect, useState } from "react";
import type { UserManager } from "oidc-client-ts";
import { apiUrl } from "./account-api";
import { DEMO_END } from "./renewal";

// The demo account of the test host (US-ACC-07). The server offers it on `GET /demo` (only while its switch is on) and
// starts a session on `POST /demo/session`. The session is kept the way the sign-in library keeps a sign-in, so the app
// opens as signed in after a reload. A demo session has no refresh token: it ends with its token (12 hours), and it never
// renews at the sign-in service, where this device could hold a sign-in of another account.

const env = import.meta.env as Record<string, string | undefined>;

/** The issuer the server gives a demo session. A stored sign-in with this issuer is a demo session (US-ACC-07). */
export const DEMO_ISSUER = "pflanzendex-demo";
const DEMO_AUDIENCE = "pflanzendex-api";

/** What `POST /demo/session` answers: the token, its end in epoch seconds and the profile of the demo account. */
export type DemoSession = {
  accessToken: string;
  tokenType: string;
  expiresAt: number;
  profile: { sub: string; email: string; email_verified: boolean; name: string };
};

/** Whether the server offers the demo account. Any failure counts as "not offered": the button simply does not show. */
export async function demoOffered(api: string, fetchFn: typeof fetch = fetch): Promise<boolean> {
  try {
    const res = await fetchFn(`${api}/demo`);
    if (!res.ok) return false;
    const body = (await res.json()) as { enabled?: unknown };
    return body.enabled === true;
  } catch {
    return false;
  }
}

/**
 * Whether the welcome page offers "Demo ausprobieren" (US-ACC-07). Asked once per mount, and only by the welcome page, so
 * a signed-in start does not ask the server.
 */
export function useDemoOffered(): boolean {
  const [offered, setOffered] = useState(false);
  useEffect(() => {
    let live = true;
    void demoOffered(apiUrl(env)).then((answer) => {
      if (live) setOffered(answer);
    });
    return () => {
      live = false;
    };
  }, []);
  return offered;
}

/** Starts a demo session. A refusal or a failed call throws; the caller shows the German text of the failure. */
export async function startDemo(api: string, fetchFn: typeof fetch = fetch): Promise<DemoSession> {
  const res = await fetchFn(`${api}/demo/session`, { method: "POST" });
  if (!res.ok) throw new Error(`demo session refused: ${res.status}`);
  return (await res.json()) as DemoSession;
}

/**
 * Keeps a demo session as the sign-in of this device, in the library's own storage. The library loads as its own chunk
 * (sign-in-client.ts), so it is imported here, when the person taps the button, and not with the entry chunk.
 */
export async function keepDemoSession(mgr: UserManager, session: DemoSession): Promise<void> {
  const { User: UserClass } = await import("oidc-client-ts");
  const { sub, email, email_verified, name } = session.profile;
  const user = new UserClass({
    access_token: session.accessToken,
    token_type: session.tokenType,
    expires_at: session.expiresAt,
    profile: {
      iss: DEMO_ISSUER,
      sub,
      aud: DEMO_AUDIENCE,
      exp: session.expiresAt,
      iat: Math.floor(Date.now() / 1000),
      email,
      email_verified,
      name,
    },
  });
  await mgr.storeUser(user);
}

/** Whether a stored sign-in is a demo session (US-ACC-07). */
export const isDemoUser = (user: { profile?: { iss?: unknown } }): boolean =>
  user.profile?.iss === DEMO_ISSUER;

/**
 * The demo ends with its account, so what waited for it on this device goes (US-QS-30). The store is loaded here only,
 * never with the entry chunk (DS-08).
 */
export function dropDemoEntries(sub: string): void {
  void import("../../shared/platform/outbox/store").then(
    (m) => m.dropAll(sub),
    () => undefined,
  );
}

/**
 * Wraps the renewal of a sign-in manager (US-ACC-07): a stored demo session is not renewed at the sign-in service. The
 * demo sign-in goes from this device and the renewal fails, so the session ends like any other ended session.
 */
export function refuseDemoRenewal(
  mgr: UserManager,
  renew: UserManager["signinSilent"],
): UserManager["signinSilent"] {
  return async (args) => {
    const stored = await mgr.getUser();
    if (stored && isDemoUser(stored)) {
      await mgr.removeUser();
      dropDemoEntries(stored.profile.sub);
      // Named as the demo end, so that the session ends with it (endsSession, issue 3343).
      throw Object.assign(new Error("demo_session_ends"), { name: DEMO_END });
    }
    return renew(args);
  };
}
