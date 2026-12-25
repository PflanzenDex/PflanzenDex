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
    removeUser = vi.fn(async () => undefined);
    signinSilent = vi.fn();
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
