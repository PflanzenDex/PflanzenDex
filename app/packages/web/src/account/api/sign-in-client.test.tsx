// @vitest-environment jsdom
// US-BES-17 (issue 1823): after the return from the sign-in the router shows the address the person was at, with the
// layer or form of its query, and not the callback's address with the sign-in parameters.
import { render, screen, waitFor } from "@testing-library/react";
import {
  User,
  UserManager as RealUserManager,
  WebStorageStateStore,
  type UserManager,
} from "oidc-client-ts";
import { useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TransitionRouter } from "@/shared/platform/routing/route-transition/transition-router/transition-router";
import { keptSub, processReturn } from "./sign-in-client";
import { SIGN_IN_ENTRY_KEY } from "./sign-in-history";

// The transition logic loads lazily (DS-08). Loaded before the tests, no load is still running when a test ends and reaches
// the teardown of the file (issue 3099).
await import("@/shared/platform/routing/route-transition/view-transitions");

function Probe() {
  const location = useLocation();
  return <p data-testid="router-address">{location.pathname + location.search}</p>;
}

// A page load reads its return once, so each test is a new load of the module.
const freshReturn = async (address = "/?state=s&code=c") => {
  vi.resetModules();
  window.history.replaceState({}, "", address);
  return (await import("./sign-in-client")).processReturn;
};

describe("US-BES-17 the router follows the restored address (issue 1823)", () => {
  it("US-BES-17 after the return to a form address the router has the form's query and no sign-in parameter", async () => {
    window.history.replaceState({}, "", "/collection?state=s&session_state=x&iss=i&code=c");
    render(
      <TransitionRouter>
        <Probe />
      </TransitionRouter>,
    );
    const mgr = {
      signinCallback: async () => ({ state: "/collection?form=measure&plant=p1" }),
      getUser: async () => null,
    } as unknown as UserManager;
    await processReturn(mgr);
    expect(window.location.pathname + window.location.search).toBe(
      "/collection?form=measure&plant=p1",
    );
    await waitFor(() =>
      expect(screen.getByTestId("router-address").textContent).toBe(
        "/collection?form=measure&plant=p1",
      ),
    );
  });
});

// US-ACC-01, issue 3215: Back at "Heute" reaches the sign-in service again, which answers with a return the library has used up
// already. A keeper who is signed in stays so; without a live sign-in the refusal stays the error it is.
describe("US-ACC-01 a return the library refuses (Back after the sign-in, issue 3215)", () => {
  const replayed = new Error("No matching state found in storage");
  const refusing = (user: unknown, error: Error = replayed) =>
    ({
      signinCallback: async () => {
        throw error;
      },
      getUser: async () => user,
    }) as unknown as UserManager;
  it("US-ACC-01 · US-BES-17 a keeper with a live sign-in stays signed in, and the address loses the sign-in parameters", async () => {
    const read = await freshReturn();
    const live = { expired: false, access_token: "t" };
    await expect(read(refusing(live))).resolves.toBe(live);
    expect(window.location.search).toBe("");
  });

  it.each([
    ["no kept sign-in", null],
    ["an expired sign-in", { expired: true, access_token: "t" }],
  ])("US-ACC-01 with %s the refused return is still an error", async (_, kept) => {
    const read = await freshReturn();
    await expect(read(refusing(kept))).rejects.toBe(replayed);
    expect(window.location.search).toBe("");
  });

  it.each([
    ["the token exchange that did not get through", new TypeError("Failed to fetch")],
    ["another refusal of the library", new Error("No code in response")],
  ])("US-ACC-01 %s stays an error, also with a live sign-in", async (_, error) => {
    const read = await freshReturn();
    const live = { expired: false, access_token: "t" };
    await expect(read(refusing(live, error))).rejects.toBe(error);
    expect(window.location.search).toBe("");
  });

  // Against the library itself: its words for a `state` it does not hold are what tells a used-up return from a failure.
  const realManager = () =>
    new RealUserManager({
      authority: "http://sign-in.invalid",
      client_id: "web",
      redirect_uri: `${window.location.origin}/`,
      userStore: new WebStorageStateStore({ store: window.localStorage }),
    });

  it("US-ACC-01 the library names a used or unknown state exactly as the app expects, and a kept sign-in stays", async () => {
    window.localStorage.clear();
    const mgr = realManager();
    const unused = await freshReturn();
    await expect(unused(mgr)).rejects.toThrow(/^No matching state found in storage$/);
    const read = await freshReturn();
    await mgr.storeUser(
      new User({
        access_token: "t",
        token_type: "Bearer",
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        profile: { sub: "s", iss: "i", aud: "web", exp: 0, iat: 0 },
      }),
    );
    await expect(read(mgr)).resolves.toMatchObject({ access_token: "t" });
  });
});

// US-ACC-01, issue 3215: the sign-in leaves one entry under the app (sign-in-history.ts). After its return the history goes back
// to that entry, and the page that holds the return waits there, so the keeper's Back never reaches the sign-in service.
describe("US-ACC-01 the return of a sign-in goes back to the app's entry (issue 3215)", () => {
  const setLength = (length: number) =>
    Object.defineProperty(window.history, "length", { configurable: true, get: () => length });
  const restoreLength = () => delete (window.history as { length?: number }).length;
  // Settles with "pending" when the promise has not settled after a short wait.
  const pending = (p: Promise<unknown>) =>
    Promise.race([
      p.then(() => "settled"),
      new Promise((resolve) => setTimeout(() => resolve("pending"), 20)),
    ]);
  const returning = (result: unknown = { state: "/collection" }) => {
    const signinCallback = vi.fn(async () => result);
    const mgr = {
      signinCallback,
      getUser: async () => ({ expired: false, access_token: "t" }),
    } as unknown as UserManager;
    return { mgr, signinCallback };
  };
  const replayed = new Error("No matching state found in storage");

  afterEach(() => {
    restoreLength();
    vi.restoreAllMocks();
    window.sessionStorage.clear();
  });

  it("US-ACC-01 after the return the history goes back to the app's entry, and the page waits there", async () => {
    window.sessionStorage.setItem(SIGN_IN_ENTRY_KEY, "3");
    setLength(5);
    const go = vi.spyOn(window.history, "go").mockImplementation(() => undefined);
    const read = await freshReturn();
    const { mgr } = returning();
    await expect(pending(read(mgr))).resolves.toBe("pending");
    expect(go).toHaveBeenCalledOnce();
    expect(go).toHaveBeenCalledWith(-3);
    expect(window.sessionStorage.getItem(SIGN_IN_ENTRY_KEY)).toBeNull();
  });

  it("US-ACC-01 the return's address loses the sign-in's code and state before the jump, so the forward entry holds none", async () => {
    window.sessionStorage.setItem(SIGN_IN_ENTRY_KEY, "3");
    setLength(5);
    let addressAtJump = "";
    let popstatesAtJump = -1;
    const popstates = vi.fn();
    window.addEventListener("popstate", popstates);
    vi.spyOn(window.history, "go").mockImplementation(() => {
      addressAtJump = window.location.pathname + window.location.search;
      popstatesAtJump = popstates.mock.calls.length;
    });
    try {
      const read = await freshReturn();
      const { mgr } = returning({ state: "/collection?form=measure" });
      await expect(pending(read(mgr))).resolves.toBe("pending");
    } finally {
      window.removeEventListener("popstate", popstates);
    }
    expect(addressAtJump).toBe("/collection?form=measure");
    // The page leaves with the jump: no popstate reaches its router before the jump (the router would push an entry).
    expect(popstatesAtJump).toBe(0);
  });

  it("US-ACC-01 React Strict Mode's second call shares the return: one exchange and one jump", async () => {
    window.sessionStorage.setItem(SIGN_IN_ENTRY_KEY, "3");
    setLength(5);
    const go = vi.spyOn(window.history, "go").mockImplementation(() => undefined);
    const read = await freshReturn();
    const { mgr, signinCallback } = returning();
    const first = read(mgr);
    const second = read(mgr);
    await expect(pending(first)).resolves.toBe("pending");
    await expect(pending(second)).resolves.toBe("pending");
    expect(signinCallback).toHaveBeenCalledOnce();
    expect(go).toHaveBeenCalledOnce();
  });

  it.each([
    ["no number was kept", null, 5],
    ["a number that is no position", "abc", 5],
    ["a number past the end of the history", "6", 5],
    ["a history at the cap", "3", 50],
  ])(
    "US-ACC-01 with %s the return opens the app as before, without a jump",
    async (_, stored, length) => {
      if (stored !== null) window.sessionStorage.setItem(SIGN_IN_ENTRY_KEY, stored);
      setLength(length);
      const go = vi.spyOn(window.history, "go").mockImplementation(() => undefined);
      const read = await freshReturn();
      const { mgr } = returning();
      await expect(read(mgr)).resolves.toMatchObject({ state: "/collection" });
      expect(go).not.toHaveBeenCalled();
      expect(window.location.search).toBe("");
    },
  );

  it("US-ACC-01 a return the library refuses makes no jump, and the number is gone", async () => {
    window.sessionStorage.setItem(SIGN_IN_ENTRY_KEY, "3");
    setLength(5);
    const go = vi.spyOn(window.history, "go").mockImplementation(() => undefined);
    const read = await freshReturn();
    const mgr = {
      signinCallback: async () => {
        throw replayed;
      },
      getUser: async () => null,
    } as unknown as UserManager;
    await expect(read(mgr)).rejects.toBe(replayed);
    expect(go).not.toHaveBeenCalled();
    expect(window.sessionStorage.getItem(SIGN_IN_ENTRY_KEY)).toBeNull();
  });

  it("US-ACC-01 an error return makes no jump, and the number stays for the return that ends the detour (issue 3245)", async () => {
    window.sessionStorage.setItem(SIGN_IN_ENTRY_KEY, "3");
    setLength(5);
    const go = vi.spyOn(window.history, "go").mockImplementation(() => undefined);
    const read = await freshReturn("/?error=login_required&state=s");
    const mgr = {
      signinCallback: async () => {
        throw Object.assign(new Error("login_required"), { state: "/collection" });
      },
      getUser: async () => null,
    } as unknown as UserManager;
    await expect(read(mgr)).resolves.toBeUndefined();
    expect(go).not.toHaveBeenCalled();
    expect(window.sessionStorage.getItem(SIGN_IN_ENTRY_KEY)).toBe("3");
  });

  it("US-ACC-01 a load without a return makes no jump and keeps the number for the return that ends the detour (issue 3245)", async () => {
    window.sessionStorage.setItem(SIGN_IN_ENTRY_KEY, "3");
    setLength(5);
    const go = vi.spyOn(window.history, "go").mockImplementation(() => undefined);
    const read = await freshReturn("/");
    const { mgr, signinCallback } = returning();
    await expect(read(mgr)).resolves.toMatchObject({ access_token: "t" });
    expect(signinCallback).not.toHaveBeenCalled();
    expect(go).not.toHaveBeenCalled();
    expect(window.sessionStorage.getItem(SIGN_IN_ENTRY_KEY)).toBe("3");
  });

  it("US-ACC-01 a step of a detour keeps the number and makes no jump; the return that ends the detour jumps (issue 3245)", async () => {
    window.sessionStorage.setItem(SIGN_IN_ENTRY_KEY, "3");
    setLength(5);
    const go = vi.spyOn(window.history, "go").mockImplementation(() => undefined);
    const step = await freshReturn();
    const { mgr: stepMgr, signinCallback } = returning();
    await expect(step(stepMgr, true)).resolves.toMatchObject({ state: "/collection" });
    expect(signinCallback).toHaveBeenCalledOnce();
    expect(go).not.toHaveBeenCalled();
    expect(window.sessionStorage.getItem(SIGN_IN_ENTRY_KEY)).toBe("3");
    // The return after the detour (its intent is read and gone) finds the number and steps back to the app's entry.
    const end = await freshReturn();
    const { mgr: endMgr } = returning();
    await expect(pending(end(endMgr))).resolves.toBe("pending");
    expect(go).toHaveBeenCalledWith(-3);
    expect(window.sessionStorage.getItem(SIGN_IN_ENTRY_KEY)).toBeNull();
  });
});

// US-ACC-01, issue 3246: the account the sign-in kept on this device, read at once (keptSub, the sync check of a restored page).
describe("US-ACC-01 the sign-in kept on the device names its account (issue 3246)", () => {
  const keep = (key: string, value: string) =>
    window.localStorage.setItem(`oidc.user:${key}`, value);
  // The earlier tests of this file leave their own keys behind: each test here starts with an empty storage.
  beforeEach(() => window.localStorage.clear());
  afterEach(() => window.localStorage.clear());

  it("US-ACC-01 nothing kept names no account", () => {
    expect(keptSub()).toBeUndefined();
  });

  it("US-ACC-01 one kept sign-in names its account", () => {
    keep("a", JSON.stringify({ profile: { sub: "A" } }));
    expect(keptSub()).toBe("A");
  });

  it("US-ACC-01 kept sign-ins of one account name that account", () => {
    keep("a", JSON.stringify({ profile: { sub: "A" } }));
    keep("b", JSON.stringify({ profile: { sub: "A" } }));
    expect(keptSub()).toBe("A");
  });

  it("US-ACC-01 kept sign-ins of two accounts name none", () => {
    keep("a", JSON.stringify({ profile: { sub: "A" } }));
    keep("b", JSON.stringify({ profile: { sub: "B" } }));
    expect(keptSub()).toBeUndefined();
  });

  it("US-ACC-01 an unreadable or account-less kept sign-in names none", () => {
    keep("a", "{not json");
    expect(keptSub()).toBeUndefined();
    window.localStorage.clear();
    keep("a", JSON.stringify({ profile: {} }));
    expect(keptSub()).toBeUndefined();
  });
});
