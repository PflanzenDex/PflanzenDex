// @vitest-environment jsdom
// US-ACC-01 (issue 2274): the access token is renewed once per device, however many tabs or installed apps of this origin
// hold the sign-in. The sign-in library runs for real (oidc-client-ts). The token endpoint rotates the refresh token as the
// realm does (revokeRefreshToken, refreshTokenMaxReuse 0): each refresh token is accepted once, a reused one is refused
// with invalid_grant.
import { InMemoryWebStorage, User, UserManager, WebStorageStateStore } from "oidc-client-ts";
import { afterEach, describe, expect, it, vi } from "vitest";
import { oidcSettings } from "./account-api";
import { DEMO_END, endsSession, shareSilentSignin } from "./renewal";
import { newManager } from "./sign-in-client";
import { accessToken } from "../session/session-watch";
import { call } from "../../shared/data/api";

const AUTHORITY = "https://auth.example.test/realms/pflanzendex";
const CLIENT_ID = "pflanzendex-web";
const LIFETIME = 300; // seconds a renewed access token lives
const DUE = 30; // seconds left on the seeded token: below the library's 60 s window, so the renewal is due

type Realm = {
  calls: number;
  live: Set<string>;
  issued: number;
  lastForm: URLSearchParams | null;
  // Runs before a refusal is sent: a test uses it to let another tab store its user meanwhile.
  beforeRefusal?: () => Promise<void>;
  // Runs before a new token is sent: a test uses it to let something happen while the renewal is in flight.
  beforeGrant?: () => Promise<void>;
  // The answer times in milliseconds, and the grant types in the order they were asked.
  delay?: { refresh: number; code: number };
  grants: string[];
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// An unsigned ID token of the keeper `sub`: the library reads its claims, the realm's signature is not its part here.
function idToken(authority: string, sub: string): string {
  const now = Math.floor(Date.now() / 1000);
  const part = (value: unknown) => btoa(JSON.stringify(value)).replace(/=+$/, "");
  const claims = { iss: authority, sub, aud: CLIENT_ID, exp: now + LIFETIME, iat: now };
  return `${part({ alg: "none" })}.${part(claims)}.x`;
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

// A token endpoint that rotates like the realm: each refresh token is accepted once. A refusal comes back after a network
// delay, so a renewal that stored its user meanwhile is visible to the refused tab, as on a real network.
function rotatingRealm(authority = AUTHORITY): Realm {
  const tokenUrl = `${authority}/protocol/openid-connect/token`;
  const realm: Realm = { calls: 0, live: new Set(["r0"]), issued: 0, lastForm: null, grants: [] };
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url === `${authority}/.well-known/openid-configuration`)
      return json(200, {
        issuer: authority,
        token_endpoint: tokenUrl,
        authorization_endpoint: `${authority}/protocol/openid-connect/auth`,
      });
    if (url !== tokenUrl) throw new Error(`unexpected request to ${url}`);
    realm.calls += 1;
    realm.lastForm = new URLSearchParams(String(init?.body));
    realm.grants.push(realm.lastForm.get("grant_type") ?? "");
    // The code of a sign-in return: it signs in the keeper "b".
    if (realm.lastForm.get("grant_type") === "authorization_code") {
      await sleep(realm.delay?.code ?? 0);
      return json(200, {
        access_token: "ab",
        refresh_token: "rb",
        id_token: idToken(authority, "b"),
        token_type: "Bearer",
        expires_in: LIFETIME,
        scope: "openid profile email",
      });
    }
    await sleep(realm.delay?.refresh ?? 0);
    await realm.beforeGrant?.();
    const presented = realm.lastForm.get("refresh_token") ?? "";
    if (!realm.live.delete(presented)) {
      await realm.beforeRefusal?.();
      await new Promise((resolve) => setTimeout(resolve, 20));
      return json(400, { error: "invalid_grant" });
    }
    realm.issued += 1;
    realm.live.add(`r${realm.issued}`);
    return json(200, {
      access_token: `a${realm.issued}`,
      refresh_token: `r${realm.issued}`,
      token_type: "Bearer",
      expires_in: LIFETIME,
      scope: "openid profile email",
    });
  });
  return realm;
}

// Web Locks as the browser grants them: one queue per lock name, in request order, released when the callback settles.
function webLocks() {
  const queues = new Map<string, Promise<unknown>>();
  return {
    request: (name: string, callback: () => unknown) => {
      const run = (queues.get(name) ?? Promise.resolve()).then(
        () => callback(),
        () => callback(),
      );
      queues.set(
        name,
        run.catch(() => undefined),
      );
      return run;
    },
  };
}

function withWebLocks(): void {
  Object.defineProperty(navigator, "locks", { value: webLocks(), configurable: true });
}

// The renewal without Web Locks is set explicitly, so it keeps its coverage whatever the test environment provides (issue 2274).
function withoutWebLocks(): void {
  Object.defineProperty(navigator, "locks", { value: undefined, configurable: true });
}

const tabs: UserManager[] = [];

// A sign-in manager as the app holds one, on the storage the other tabs share. Metadata is given, so no discovery request.
function tab(store: InMemoryWebStorage): UserManager {
  const mgr = new UserManager({
    authority: AUTHORITY,
    client_id: CLIENT_ID,
    redirect_uri: "https://app.example.test/",
    response_type: "code",
    scope: "openid profile email",
    metadata: { issuer: AUTHORITY, token_endpoint: `${AUTHORITY}/protocol/openid-connect/token` },
    userStore: new WebStorageStateStore({ store }),
  });
  mgr.signinSilent = shareSilentSignin(mgr);
  tabs.push(mgr);
  return mgr;
}

// The user a tab keeps for this sign-in: the refresh token r0 and an access token with `secondsLeft` seconds left. `as`
// changes the keeper (the `sub` claim) and the tokens, for a user stored by another keeper.
async function seed(
  mgr: UserManager,
  secondsLeft: number,
  as: { sub?: string; refresh?: string; access?: string } = {},
): Promise<void> {
  const now = Math.floor(Date.now() / 1000);
  await mgr.storeUser(
    new User({
      access_token: as.access ?? "a0",
      refresh_token: as.refresh ?? "r0",
      token_type: "Bearer",
      scope: "openid profile email",
      profile: {
        iss: AUTHORITY,
        sub: as.sub ?? "keeper",
        aud: CLIENT_ID,
        exp: now + secondsLeft,
        iat: now,
      },
      expires_at: now + secondsLeft,
    }),
  );
}

afterEach(async () => {
  await Promise.all(tabs.splice(0).map((mgr) => mgr.removeUser())); // also stops the timers the managers started
  vi.unstubAllGlobals();
  delete (navigator as unknown as { locks?: unknown }).locks;
  window.localStorage.clear();
});

describe("US-ACC-01 a second tab's renewal does not end the session (issue 2274)", () => {
  it("US-ACC-01 a second tab renewing with an already rotated refresh token keeps the session (issue 2274)", async () => {
    withoutWebLocks(); // both renewals reach the token endpoint, and the second one is refused and recovered from the store
    const store = new InMemoryWebStorage();
    const realm = rotatingRealm();
    const first = tab(store);
    const second = tab(store);
    await seed(first, DUE);
    const [a, b] = await Promise.all([first.signinSilent(), second.signinSilent()]);
    expect(a?.access_token).toBe("a1");
    expect(b?.access_token).toBe("a1");
    expect((await first.getUser())?.refresh_token).toBe("r1");
    expect(realm.calls).toBe(2);
  });

  it("US-ACC-01 with Web Locks the renewal runs once across tabs, and both tabs get the new token (issue 2274)", async () => {
    withWebLocks();
    const store = new InMemoryWebStorage();
    const realm = rotatingRealm();
    const first = tab(store);
    const second = tab(store);
    await seed(first, DUE);
    const [a, b] = await Promise.all([first.signinSilent(), second.signinSilent()]);
    expect(realm.calls).toBe(1);
    expect(a?.access_token).toBe("a1");
    expect(b?.access_token).toBe("a1");
  });

  it("US-ACC-01 a tab whose renewal comes after another tab's makes no request of its own (issue 2274)", async () => {
    // A background tab's timers run late: by then the other tab has renewed, and the stored token is not due any more.
    const store = new InMemoryWebStorage();
    const realm = rotatingRealm();
    const first = tab(store);
    const second = tab(store);
    await seed(first, DUE);
    await first.signinSilent();
    const late = await second.signinSilent();
    expect(realm.calls).toBe(1);
    expect(late?.access_token).toBe("a1");
  });

  it("US-ACC-01 a renewal with arguments takes the lock but always asks the token endpoint (issue 2274)", async () => {
    // The shortcut answers the plain renewal of the timers only: a call with arguments asks for its own token, so the
    // stored one (still fresh here) is not handed back for it.
    withWebLocks();
    const store = new InMemoryWebStorage();
    const realm = rotatingRealm();
    const mgr = tab(store);
    await seed(mgr, LIFETIME);
    const renewed = await mgr.signinSilent({ extraTokenParams: { audience: "pflanzendex-api" } });
    expect(realm.calls).toBe(1);
    expect(realm.lastForm?.get("audience")).toBe("pflanzendex-api");
    expect(renewed?.access_token).toBe("a1");
  });

  it("US-ACC-01 a refused renewal does not take over another keeper's user stored meanwhile (P-10, issue 2274)", async () => {
    // Only the same keeper's renewed token counts as renewed by another tab: a user another keeper signed in with is not
    // the session that ended here, so this tab's session still ends.
    withoutWebLocks();
    const store = new InMemoryWebStorage();
    const realm = rotatingRealm();
    realm.live.clear(); // this keeper's refresh token is refused
    const mgr = tab(store);
    const other = tab(store);
    await seed(mgr, DUE);
    realm.beforeRefusal = () =>
      seed(other, LIFETIME, { sub: "someone-else", refresh: "r9", access: "a9" });
    await expect(mgr.signinSilent()).rejects.toMatchObject({ error: "invalid_grant" });
    expect(realm.calls).toBe(1);
  });

  it("US-ACC-01 a real end stays an end: a refused renewal with the stored token unchanged still rejects (P-10, issue 2274)", async () => {
    const store = new InMemoryWebStorage();
    const realm = rotatingRealm();
    realm.live.clear(); // the realm no longer knows the stored refresh token: nobody renewed it
    const mgr = tab(store);
    await seed(mgr, DUE);
    await expect(mgr.signinSilent()).rejects.toMatchObject({ error: "invalid_grant" });
    expect(realm.calls).toBe(1);
  });
});

// Issue 3343: only a refusal of the sign-in service ends a session. The answers of a server failure, a missing answer and a
// page that is no OAuth answer keep it, as the library gives them; the demo end stays an end (US-ACC-07).
describe("US-ACC-01 a silent renewal ends the session only on a refusal (issue 3343)", () => {
  const refusedBy = (error: string) =>
    Object.assign(new Error(error), { name: "ErrorResponse", error });

  it.each([
    ["invalid_grant", refusedBy("invalid_grant")],
    ["invalid_client", refusedBy("invalid_client")],
    ["unauthorized_client", refusedBy("unauthorized_client")],
    ["login_required", refusedBy("login_required")],
    ["the end of the demo", Object.assign(new Error("demo_session_ends"), { name: DEMO_END })],
  ])("US-ACC-01 a refusal (%s) ends the session (P-10, issue 3343)", (_, error) => {
    expect(endsSession(error)).toBe(true);
  });

  it.each([
    ["temporarily_unavailable", refusedBy("temporarily_unavailable")],
    ["server_error", refusedBy("server_error")],
    ["unknown_error", refusedBy("unknown_error")],
    ["an error code that the list does not know", refusedBy("made_up_code")],
    ["invalid_request", refusedBy("invalid_request")],
    ["no answer", new TypeError("Failed to fetch")],
    ["a timeout", Object.assign(new Error("Timeout"), { name: "ErrorTimeout" })],
    ["a page that is no OAuth answer", new Error("Unexpected token '<'")],
  ])("US-ACC-01 %s keeps the session (issue 3343)", (_, error) => {
    expect(endsSession(error)).toBe(false);
  });

  it("US-ACC-01 the library's answer of a failing token endpoint keeps the session, its refusal still ends it (issue 3343)", async () => {
    withoutWebLocks();
    tokenEndpointAnswers(() => json(503, { error: "temporarily_unavailable" }));
    const mgr = tab(new InMemoryWebStorage());
    await seed(mgr, DUE);
    const failure = await mgr.signinSilent().then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(failure).toMatchObject({ name: "ErrorResponse", error: "temporarily_unavailable" });
    expect(endsSession(failure)).toBe(false);
  });

  it("US-ACC-01 the library's page that is no OAuth answer keeps the session (issue 3343)", async () => {
    withoutWebLocks();
    tokenEndpointAnswers(() => new Response("<html>Bad Gateway</html>", { status: 502 }));
    const mgr = tab(new InMemoryWebStorage());
    await seed(mgr, DUE);
    const failure = await mgr.signinSilent().then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(endsSession(failure)).toBe(false);
  });
});

/** The token endpoint answers `answer`; the discovery document of the sign-in service is the one the realm serves. */
function tokenEndpointAnswers(answer: () => Response): void {
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url === `${AUTHORITY}/.well-known/openid-configuration`)
      return json(200, {
        issuer: AUTHORITY,
        token_endpoint: `${AUTHORITY}/protocol/openid-connect/token`,
        authorization_endpoint: `${AUTHORITY}/protocol/openid-connect/auth`,
      });
    return answer();
  });
}

describe("US-ACC-01 the app's sign-in managers share the renewal (issue 2274)", () => {
  it("US-ACC-01 two sign-in managers of the app renewing at once make one token request under Web Locks (issue 2274)", async () => {
    withWebLocks();
    const authority = String(
      oidcSettings(import.meta.env as Record<string, string | undefined>, window.location.origin)
        .authority,
    );
    const realm = rotatingRealm(authority);
    const first = await newManager();
    const second = await newManager();
    tabs.push(first, second);
    await seed(first, DUE);
    const [a, b] = await Promise.all([first.signinSilent(), second.signinSilent()]);
    expect(realm.calls).toBe(1);
    expect(a?.access_token).toBe("a1");
    expect(b?.access_token).toBe("a1");
  });

  it("US-ACC-01 the library's own automatic renewal of two app managers makes one token request and ends nothing (issue 2274)", async () => {
    // No direct call: the stored token is due, the app loads it (getUser), and the library's expiring timers fire and call
    // signinSilent by name. A library upgrade that stops doing so fails here, not in production.
    withWebLocks();
    const authority = String(
      oidcSettings(import.meta.env as Record<string, string | undefined>, window.location.origin)
        .authority,
    );
    const realm = rotatingRealm(authority);
    const first = await newManager();
    const second = await newManager();
    tabs.push(first, second);
    const ended = vi.fn();
    first.events.addSilentRenewError(ended);
    second.events.addSilentRenewError(ended);
    // Counted after the library's own renewal handler: the events raise their handlers in order, so a count means that
    // tab's renewal has finished.
    const expiring = { first: 0, second: 0 };
    first.events.addAccessTokenExpiring(() => {
      expiring.first += 1;
    });
    second.events.addAccessTokenExpiring(() => {
      expiring.second += 1;
    });
    await seed(first, DUE);
    await first.getUser();
    await second.getUser();
    await vi.waitFor(() => expect(expiring).toEqual({ first: 1, second: 1 }), { timeout: 5000 });
    expect(realm.calls).toBe(1);
    expect(ended).not.toHaveBeenCalled();
  });
});

const appAuthority = () =>
  String(
    oidcSettings(import.meta.env as Record<string, string | undefined>, window.location.origin)
      .authority,
  );

// The address as the sign-in service sends the browser back after another keeper signed in: the state the library holds.
async function returnOfAnotherKeeper(mgr: UserManager): Promise<void> {
  const { _client } = mgr as unknown as {
    _client: { createSigninRequest(args: object): Promise<{ url: string }> };
  };
  const { url } = await _client.createSigninRequest({
    request_type: "si:r",
    redirect_uri: `${window.location.origin}/`,
  });
  window.history.replaceState(null, "", `/?code=c&state=${new URL(url).searchParams.get("state")}`);
}

const keptSubOf = async (mgr: UserManager) => (await mgr.getUser())?.profile.sub;

describe("US-QS-30 a late renewal never stores over the sign-in that is kept now (P-04)", () => {
  afterEach(() => window.history.replaceState(null, "", "/"));

  it.each([
    ["the code is answered first", { refresh: 40, code: 5 }],
    ["a renewal would be answered first", { refresh: 5, code: 40 }],
  ])(
    "US-QS-30 while a sign-in returns, the start asks for no renewal of the expired sign-in (%s)",
    async (_name, delay) => {
      // A fresh module graph: a page processes one return (the once-guard of processReturn lives at module level).
      vi.resetModules();
      const { newManager, processReturn } = await import("./sign-in-client");
      const authority = appAuthority();
      const realm = rotatingRealm(authority);
      realm.delay = delay;
      const mgr = await newManager();
      tabs.push(mgr);
      await seed(mgr, -60);
      await returnOfAnotherKeeper(mgr);
      const ended = vi.fn();
      await Promise.all([processReturn(mgr), accessToken(Promise.resolve(mgr), ended)]);
      expect(await keptSubOf(mgr)).toBe("b");
      expect(realm.grants).toEqual(["authorization_code"]);
      expect(ended).not.toHaveBeenCalled();
    },
  );

  it("US-QS-30 a renewal answered after another keeper signed in is dropped, the sign-in of that keeper stays", async () => {
    const realm = rotatingRealm();
    const store = new InMemoryWebStorage();
    const mgr = tab(store);
    const other = tab(store);
    await seed(mgr, DUE);
    realm.beforeGrant = () => seed(other, LIFETIME, { sub: "b", refresh: "r9", access: "a9" });
    const renewed = await mgr.signinSilent();
    expect(await keptSubOf(mgr)).toBe("b");
    expect(renewed?.access_token).toBe("a9");
  });

  it("US-QS-30 a renewal answered before another keeper signs in leaves that sign-in in place", async () => {
    rotatingRealm();
    const store = new InMemoryWebStorage();
    const mgr = tab(store);
    await seed(mgr, DUE);
    expect((await mgr.signinSilent())?.access_token).toBe("a1");
    await seed(tab(store), LIFETIME, { sub: "b", refresh: "r9", access: "a9" });
    expect(await keptSubOf(mgr)).toBe("b");
  });

  it("US-QS-30 a renewal answered after a sign-out does not bring the sign-in back", async () => {
    const realm = rotatingRealm();
    const store = new InMemoryWebStorage();
    const mgr = tab(store);
    const other = tab(store);
    await seed(mgr, DUE);
    realm.beforeGrant = () => other.removeUser();
    await mgr.signinSilent();
    expect(await mgr.getUser()).toBeNull();
  });
});

// Issue 3343: a renewal that got no answer hands out the expired token it kept. The API refuses that token with 401, and the
// refusal is the network (the stored copy stays, the writes wait), not a sign-in to renew. A refused renewal still ends it.
describe("US-ACC-01 a token that ran out during an unanswered renewal is no sign-in refusal (issue 3343)", () => {
  const expired = { access_token: "expired-token", expired: true };
  const unauthorized = (() => Promise.resolve(new Response("{}", { status: 401 }))) as typeof fetch;
  const managerWith = (
    user: { access_token: string; expired: boolean },
    signinSilent: () => Promise<unknown>,
  ) =>
    Promise.resolve({ getUser: async () => user, signinSilent }) as unknown as Promise<UserManager>;

  it("US-ACC-01 the 401 of the kept expired token is the network, and the session stays (issue 3343)", async () => {
    const ended = vi.fn();
    const token = await accessToken(
      managerWith(expired, () => Promise.reject(new TypeError("Failed to fetch"))),
      ended,
    );
    expect(token).toBe("expired-token");
    expect(ended).not.toHaveBeenCalled();
    const r = await call(unauthorized, "http://api/x", token ?? "");
    expect(r).toMatchObject({ ok: false, error: { code: "network.not_reachable" } });
  });

  it("US-ACC-01 a live token the API refuses stays a sign-in refusal (issue 3343)", async () => {
    const r = await call(unauthorized, "http://api/x", "live-token");
    expect(r).toMatchObject({ ok: false, error: { code: "access.not_signed_in" } });
  });

  it("US-ACC-01 a refused renewal ends the session and hands out no token (issue 3343)", async () => {
    const ended = vi.fn();
    const refused = Object.assign(new Error("Invalid refresh token"), {
      name: "ErrorResponse",
      error: "invalid_grant",
    });
    const token = await accessToken(
      managerWith(expired, () => Promise.reject(refused)),
      ended,
    );
    expect(token).toBeUndefined();
    expect(ended).toHaveBeenCalledTimes(1);
  });
});
