// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeIndexedDb } from "@/shared/testing/indexed-db-mock";
import { currentTimeZone, tabAccount } from "@/shared/data";

// The sign-in service is a foreign system: UserManager is replaced, the session logic of the app runs for real.
const mgr = vi.hoisted(() => {
  const handler: Record<string, ((error?: unknown) => void)[]> = {};
  return {
    handler,
    getUser: vi.fn(),
    signinSilent: vi.fn<(args?: unknown) => Promise<unknown>>(),
    removeUser: vi.fn<() => Promise<void>>(),
    signoutRedirect: vi.fn<() => Promise<void>>(),
    signinRedirect: vi.fn<(options: unknown) => Promise<void>>(),
  };
});
vi.mock("oidc-client-ts", () => ({
  WebStorageStateStore: vi.fn(),
  UserManager: class {
    settings = { authority: "http://auth/realm" };
    events = {
      addUserSignedOut: () => undefined,
      removeUserSignedOut: () => undefined,
      addSilentRenewError: (f: (error?: unknown) => void) => (mgr.handler["renew"] ??= []).push(f),
      removeSilentRenewError: () => undefined,
    };
    getUser = mgr.getUser;
    removeUser = mgr.removeUser;
    signinSilent = mgr.signinSilent;
    signoutRedirect = mgr.signoutRedirect;
    signinRedirect = mgr.signinRedirect;
    metadataService = { getMetadata: vi.fn(async () => ({})) };
  },
}));

import { storedPhotos } from "@/shared/request/stored-answers/photos";
import { rememberAccount } from "@/shared/request/stored-answers/stored-answers";
import { clearAnswers } from "@/shared/request/stored-answers/store";
import { useSession, type State } from "./session";

// One device for the file: the store keeps its connection.
const db = fakeIndexedDb();
const account = { id: "1", email: "lena@example.test", displayName: "Lena" };
const keeper = { access_token: "tok", expired: false, profile: { sub: "keeper" } };
const expired = { ...keeper, access_token: "old", expired: true };
const demo = { ...expired, profile: { sub: "demo-1", iss: "pflanzendex-demo" } };
const networkDown = new TypeError("Failed to fetch");
const USER_KEY = "oidc.user:http://auth/realm:pflanzendex-web";

const online = (state: boolean) => vi.spyOn(navigator, "onLine", "get").mockReturnValue(state);
const signIn = (sub: string) =>
  window.localStorage.setItem(USER_KEY, JSON.stringify({ profile: { sub } }));
const settled = () => new Promise((done) => setTimeout(done, 30));
const stored = () => db.rows().length;

/** The account and one page that `sub` loaded before. */
async function loadedBefore(sub = "keeper") {
  signIn(sub);
  rememberAccount(account);
  await settled();
  expect(stored()).toBeGreaterThan(0);
  signIn("keeper");
}
const noNetwork = () => vi.mocked(fetch).mockRejectedValue(networkDown);
const answers = (body: unknown, status = 200) =>
  vi.mocked(fetch).mockImplementation(async () => new Response(JSON.stringify(body), { status }));
function start() {
  const seen: State["kind"][] = [];
  const hook = renderHook(() => {
    const session = useSession();
    seen.push(session.state.kind);
    return session;
  });
  return { ...hook, seen };
}
async function signedIn() {
  const hook = start();
  await waitFor(() => expect(hook.result.current.state.kind).toBe("signedIn"));
  return hook;
}

beforeEach(async () => {
  vi.stubGlobal("indexedDB", db.factory);
  vi.stubGlobal("fetch", vi.fn<typeof fetch>());
  answers(account);
  mgr.getUser.mockReset().mockResolvedValue(keeper);
  mgr.signinSilent.mockReset().mockResolvedValue(undefined);
  mgr.removeUser.mockReset().mockResolvedValue(undefined);
  mgr.signoutRedirect.mockReset().mockResolvedValue(undefined);
  mgr.signinRedirect.mockReset().mockResolvedValue(undefined);
  mgr.handler["renew"] = [];
  window.sessionStorage.clear();
  window.sessionStorage.setItem("pflanzendex.silent_tried", "1");
  signIn("keeper");
  // Each test starts as a fresh tab, which has loaded no account yet.
  tabAccount.sub = undefined;
  await clearAnswers();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe("US-QS-30 a start without network after the app was used before", () => {
  it("US-QS-30 starts signed in with the stored account", async () => {
    await loadedBefore();
    noNetwork();
    const { result } = await signedIn();
    expect(result.current.state).toMatchObject({ kind: "signedIn", account });
  });

  it("US-QS-30 starts so with a sign-in whose token ran out while offline", async () => {
    await loadedBefore();
    online(false);
    mgr.getUser.mockResolvedValue(expired);
    await signedIn();
    expect(mgr.signinRedirect).not.toHaveBeenCalled();
  });

  it("US-QS-30 fails for the network as before without a stored account", async () => {
    noNetwork();
    const { result } = start();
    await waitFor(() => expect(result.current.state.kind).toBe("error"));
  });

  it("US-QS-30 never starts with the stored account of another sign-in", async () => {
    await loadedBefore("other");
    noNetwork();
    const { result } = start();
    await waitFor(() => expect(result.current.state.kind).toBe("error"));
    expect(result.current.state).not.toHaveProperty("account");
  });

  it("US-QS-30 shows no stored account when the server answers with a failure", async () => {
    await loadedBefore();
    answers({}, 500);
    const { result } = start();
    await waitFor(() => expect(result.current.state.kind).toBe("error"));
  });

  it("US-QS-30 reads the account anew once the network returns, without starting the app again", async () => {
    await loadedBefore();
    noNetwork();
    const { result, seen } = await signedIn();
    const before = seen.length;
    answers({ ...account, displayName: "Lena Neu" });
    online(true);
    act(() => void window.dispatchEvent(new Event("online")));
    await waitFor(() =>
      expect(result.current.state).toMatchObject({ account: { displayName: "Lena Neu" } }),
    );
    expect(seen.slice(before)).not.toContain("loading");
  });
});

describe("US-QS-30 the stored data stays until sign-out", () => {
  it.each([
    ["a sign-out", "signOut"],
    ["Konto wechseln", "switchAccount"],
  ] as const)("US-QS-30 %s deletes it before the app is left", async (_, action) => {
    await loadedBefore();
    let left: number | undefined;
    mgr.signoutRedirect.mockImplementation(async () => void (left = stored()));
    const { result } = await signedIn();
    act(() => result.current[action]());
    await waitFor(() => expect(left).toBe(0));
  });

  it("US-QS-30 signing out everywhere deletes it", async () => {
    await loadedBefore();
    const { result } = await signedIn();
    await act(() => result.current.everywhereSignOut());
    expect(result.current.state.kind).toBe("signedOut");
    await waitFor(() => expect(stored()).toBe(0));
  });

  it("US-QS-30 an ended session deletes it", async () => {
    await loadedBefore();
    await signedIn();
    const refused = Object.assign(new Error("Token is not active"), {
      name: "ErrorResponse",
      error: "invalid_grant",
    });
    act(() => mgr.handler["renew"]?.forEach((f) => f(refused)));
    await waitFor(() => expect(stored()).toBe(0));
  });

  it("US-QS-30 a sign-in without an invitation deletes what an earlier account left", async () => {
    await loadedBefore("other");
    answers({ error: { code: "invitation.required" } }, 403);
    const { result } = start();
    await waitFor(() => expect(result.current.state.kind).toBe("invitationNeeded"));
    await waitFor(() => expect(stored()).toBe(0));
  });

  it("US-QS-30 a sign-in without an invitation deletes the kept pictures of an earlier account", async () => {
    await loadedBefore("other");
    signIn("other");
    await storedPhotos
      .begin()
      ?.keep("/wishes/w1/image", { size: 10, type: "image/webp" } as unknown as Blob);
    signIn("keeper");
    expect(db.rows("pictures")).toHaveLength(1);
    answers({ error: { code: "invitation.required" } }, 403);
    const { result } = start();
    await waitFor(() => expect(result.current.state.kind).toBe("invitationNeeded"));
    await waitFor(() => expect(db.rows("pictures")).toHaveLength(0));
  });

  it("US-QS-30 the end of the demo deletes it", async () => {
    await loadedBefore();
    mgr.getUser.mockResolvedValue(demo);
    const { result } = start();
    await waitFor(() => expect(result.current.state.kind).toBe("signedOut"));
    await waitFor(() => expect(stored()).toBe(0));
  });

  it("US-QS-30 a sign-in service that cannot be reached deletes nothing", async () => {
    await loadedBefore();
    window.sessionStorage.clear();
    mgr.getUser.mockResolvedValue(null);
    mgr.signinRedirect.mockRejectedValue(networkDown);
    const { result } = start();
    await waitFor(() => expect(result.current.state).toHaveProperty("error"));
    await settled();
    expect(stored()).toBeGreaterThan(0);
  });
});

describe("US-QS-30 a tab whose device another account signed in on", () => {
  const otherAnswer = { ...account, displayName: "Otto", timeZone: "Pacific/Auckland" };
  const respond = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

  /** The app as it opened without a network, then the network returns with `server` answering. */
  async function back(server: () => Response, before: () => void = () => undefined) {
    await loadedBefore();
    noNetwork();
    const { result } = await signedIn();
    vi.mocked(fetch)
      .mockReset()
      .mockImplementation(async () => server());
    before();
    online(true);
    act(() => void window.dispatchEvent(new Event("online")));
    await act(settled);
    return result;
  }
  const keptAsItWas = (result: { current: { state: State } }) => {
    expect(result.current.state).toMatchObject({ kind: "signedIn", account });
    expect(currentTimeZone()).not.toBe("Pacific/Auckland");
  };

  it("US-QS-30 does not ask for the account when the network returns", async () => {
    const result = await back(
      () => respond(otherAnswer),
      () => signIn("other"),
    );
    expect(fetch).not.toHaveBeenCalled();
    keptAsItWas(result);
  });

  it.each([
    ["an account", () => respond(otherAnswer)],
    ["a missing invitation", () => respond({ error: { code: "invitation.required" } }, 403)],
    ["a refused sign-in", () => respond({}, 401)],
  ])("US-QS-30 takes nothing from %s answered after the account changed", async (_, answer) => {
    const result = await back(() => {
      signIn("other");
      return answer();
    });
    expect(fetch).toHaveBeenCalled();
    keptAsItWas(result);
    expect(stored()).toBeGreaterThan(0);
  });
});

// Issue 3343: the sign-in of a keeper whose token ran out is renewed with the kept refresh token, and only a refusal of
// the sign-in service ends it. A renewal that reaches nothing or fails without an OAuth answer keeps the kept sign-in.
const renewable = { ...expired, refresh_token: "r0" };
const renewed = { ...keeper, access_token: "fresh", refresh_token: "r1" };
const refusal = () =>
  Object.assign(new Error("Token is not active"), {
    name: "ErrorResponse",
    error: "invalid_grant",
  });
const unanswered = () => new Error("Unexpected token '<' in the answer");
const timedOut = () => Object.assign(new Error("Timeout"), { name: "ErrorTimeout" });
const askedSilently = () => window.sessionStorage.removeItem("pflanzendex.silent_tried");

describe("US-ACC-01 a kept sign-in whose token ran out is renewed when the app opens (issue 3343)", () => {
  it("US-ACC-01 renews it with the kept refresh token and starts signed in, without the sign-in service's page (issue 3343)", async () => {
    mgr.getUser.mockResolvedValue(renewable);
    mgr.signinSilent.mockResolvedValue(renewed);
    const { result } = await signedIn();
    expect(mgr.signinSilent).toHaveBeenCalledTimes(1);
    expect(mgr.signinRedirect).not.toHaveBeenCalled();
    expect(result.current.state).toMatchObject({ kind: "signedIn", account });
  });

  it("US-ACC-01 a refused renewal removes the kept sign-in and asks the sign-in service once (P-04, issue 3343)", async () => {
    askedSilently();
    mgr.getUser.mockResolvedValue(renewable);
    mgr.signinSilent.mockRejectedValue(refusal());
    start();
    await waitFor(() =>
      expect(mgr.signinRedirect).toHaveBeenCalledWith(expect.objectContaining({ prompt: "none" })),
    );
    expect(mgr.removeUser).toHaveBeenCalledTimes(1);
  });

  it("US-ACC-01 a renewal that resolves to nothing, with no kept sign-in left (another tab signed out), starts the welcome path (issue 3343)", async () => {
    askedSilently();
    // Another tab signed out meanwhile: the renewal answers nothing, and no user is kept any more.
    let kept: unknown = renewable;
    mgr.getUser.mockImplementation(async () => kept);
    mgr.signinSilent.mockImplementation(async () => {
      kept = null;
      return null;
    });
    const { result } = start();
    await waitFor(() =>
      expect(mgr.signinRedirect).toHaveBeenCalledWith(expect.objectContaining({ prompt: "none" })),
    );
    expect(result.current.state.kind).not.toBe("error");
  });

  it.each([
    ["no answer", networkDown],
    ["a timeout", timedOut()],
    ["a server failure without an OAuth answer", unanswered()],
  ])(
    "US-ACC-01 a renewal with %s keeps the kept sign-in and opens the stored account (issue 3343)",
    async (_, failure) => {
      await loadedBefore();
      askedSilently();
      mgr.getUser.mockResolvedValue(renewable);
      mgr.signinSilent.mockRejectedValue(failure);
      const { result } = await signedIn();
      expect(result.current.state).toMatchObject({ kind: "signedIn", account });
      expect(mgr.signinRedirect).not.toHaveBeenCalled();
      expect(mgr.removeUser).not.toHaveBeenCalled();
      expect(stored()).toBeGreaterThan(0);
    },
  );

  it("US-ACC-01 a sign-in without a refresh token is never renewed and asks the sign-in service silently (issue 3343)", async () => {
    askedSilently();
    mgr.getUser.mockResolvedValue(expired);
    start();
    await waitFor(() =>
      expect(mgr.signinRedirect).toHaveBeenCalledWith(expect.objectContaining({ prompt: "none" })),
    );
    expect(mgr.signinSilent).not.toHaveBeenCalled();
  });

  it("US-ACC-01 a demo sign-in that ran out is not renewed (US-ACC-07, issue 3343)", async () => {
    await loadedBefore();
    mgr.getUser.mockResolvedValue({ ...demo, refresh_token: "r0" });
    const { result } = start();
    await waitFor(() => expect(result.current.state.kind).toBe("signedOut"));
    expect(mgr.signinSilent).not.toHaveBeenCalled();
  });
});

describe("US-ACC-01 a session end needs a refusal, not any failure (issue 3343)", () => {
  it("US-ACC-01 a silent renewal that fails without an OAuth answer keeps the session (issue 3343)", async () => {
    await loadedBefore();
    const { result } = await signedIn();
    act(() => mgr.handler["renew"]?.forEach((f) => f(unanswered())));
    await act(settled);
    expect(result.current.state.kind).toBe("signedIn");
    expect(stored()).toBeGreaterThan(0);
  });

  it("US-ACC-01 the account is not read with an expired token when the network returns (issue 3343)", async () => {
    await loadedBefore();
    mgr.getUser.mockResolvedValue(renewable);
    online(false);
    const { result } = await signedIn();
    mgr.signinSilent.mockRejectedValue(unanswered());
    answers({ error: { code: "not_signed_in" } }, 401);
    online(true);
    act(() => void window.dispatchEvent(new Event("online")));
    await act(settled);
    expect(JSON.stringify(vi.mocked(fetch).mock.calls)).not.toContain("Bearer old");
    expect(mgr.removeUser).not.toHaveBeenCalled();
    expect(result.current.state).toMatchObject({ kind: "signedIn", account });
  });

  it("US-ACC-01 a start answered 'cannot be checked' (503) keeps the kept sign-in and its data (issue 3343)", async () => {
    await loadedBefore();
    answers({ error: { code: "account.token_check_unavailable", text: "x" } }, 503);
    const { result } = start();
    await waitFor(() => expect(result.current.state.kind).toBe("error"));
    expect(result.current.state).toMatchObject({
      kind: "error",
      code: "account.token_check_unavailable",
    });
    expect(mgr.removeUser).not.toHaveBeenCalled();
    expect(stored()).toBeGreaterThan(0);
  });
});
