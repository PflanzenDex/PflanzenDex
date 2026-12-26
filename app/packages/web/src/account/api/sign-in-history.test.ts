// @vitest-environment jsdom
// US-ACC-01 (issue 3215): one press of Back after a sign-in leaves the app. The sign-in pushes a copy of the app's address,
// the sign-in service replaces that copy, and the return goes back to the app's entry. These tests hold the module alone; the
// wiring of the return is in sign-in-client.test.tsx.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { UserManager } from "oidc-client-ts";
import {
  HISTORY_CAP,
  SIGN_IN_ENTRY_KEY,
  startDetour,
  startSignIn,
  stepsBack,
  takeSignInEntry,
} from "./sign-in-history";

// A UserManager with the two calls the sign-in makes: the metadata of the sign-in service and the redirect to it.
function fakeManager(
  redirect = vi.fn<(args: unknown) => Promise<void>>(async () => undefined),
  metadata = vi.fn(async () => ({})),
) {
  const mgr = { metadataService: { getMetadata: metadata }, signinRedirect: redirect };
  return { mgr: mgr as unknown as UserManager, redirect, metadata };
}

const ARGS = {
  redirect_uri: `${window.location.origin}/collection`,
  state: "/collection?form=new",
};

// jsdom keeps its own count of entries; a test sets the count it needs and removes it again.
const setLength = (length: number) =>
  Object.defineProperty(window.history, "length", { configurable: true, get: () => length });
const restoreLength = () => delete (window.history as { length?: number }).length;

afterEach(() => {
  restoreLength();
  vi.restoreAllMocks();
  window.sessionStorage.clear();
});

describe("US-ACC-01 the sign-in leaves one entry under the app (issue 3215)", () => {
  it("US-ACC-01 the sign-in pushes one entry at the same address, remembers its length and redirects with replace", async () => {
    const { mgr, redirect } = fakeManager();
    const href = window.location.href;
    const before = window.history.length;
    await startSignIn(mgr, ARGS);
    expect(window.history.length).toBe(before + 1);
    expect(window.location.href).toBe(href);
    expect(window.sessionStorage.getItem(SIGN_IN_ENTRY_KEY)).toBe(String(before + 1));
    expect(redirect).toHaveBeenCalledOnce();
    expect(redirect).toHaveBeenCalledWith({ ...ARGS, redirectMethod: "replace" });
  });

  it("US-ACC-01 a sign-in with another prompt keeps the prompt and still replaces", async () => {
    const { mgr, redirect } = fakeManager();
    await startSignIn(mgr, { ...ARGS, prompt: "login" });
    expect(redirect).toHaveBeenCalledWith({ ...ARGS, prompt: "login", redirectMethod: "replace" });
  });

  it("US-ACC-01 a sign-in service that cannot be reached leaves neither an entry nor a number", async () => {
    const { mgr, redirect } = fakeManager(
      vi.fn(async () => undefined),
      vi.fn(async () => {
        throw new Error("discovery failed");
      }),
    );
    const before = window.history.length;
    await expect(startSignIn(mgr, ARGS)).rejects.toThrow("discovery failed");
    expect(window.history.length).toBe(before);
    expect(window.sessionStorage.getItem(SIGN_IN_ENTRY_KEY)).toBeNull();
    expect(redirect).not.toHaveBeenCalled();
  });

  it("US-ACC-01 a redirect that fails after the entry was pushed takes the copy back and forgets the number", async () => {
    const back = vi.spyOn(window.history, "back").mockImplementation(() => undefined);
    const { mgr } = fakeManager(
      vi.fn(async () => {
        throw new Error("redirect failed");
      }),
    );
    await expect(startSignIn(mgr, ARGS)).rejects.toThrow("redirect failed");
    expect(back).toHaveBeenCalledOnce();
    expect(window.sessionStorage.getItem(SIGN_IN_ENTRY_KEY)).toBeNull();
  });

  it("US-ACC-01 at the history cap the sign-in still pushes its entry but remembers no number", async () => {
    setLength(HISTORY_CAP);
    const { mgr, redirect } = fakeManager();
    await startSignIn(mgr, ARGS);
    expect(window.sessionStorage.getItem(SIGN_IN_ENTRY_KEY)).toBeNull();
    expect(redirect).toHaveBeenCalledWith({ ...ARGS, redirectMethod: "replace" });
  });
});

describe("US-ACC-01 a detour to the sign-in service leaves one entry under the app (issue 3245)", () => {
  it("US-ACC-01 the switch's logout runs inside a detour: one entry, its number kept, and the redirect is the one given", async () => {
    const { mgr } = fakeManager();
    const before = window.history.length;
    const logout = vi.fn(async () => undefined);
    await startDetour(mgr, logout);
    expect(window.history.length).toBe(before + 1);
    expect(window.sessionStorage.getItem(SIGN_IN_ENTRY_KEY)).toBe(String(before + 1));
    expect(logout).toHaveBeenCalledOnce();
  });

  it("US-ACC-01 the register's silent check runs inside a detour with replace: the redirect carries its own arguments", async () => {
    const { mgr, redirect } = fakeManager();
    await startDetour(mgr, () => mgr.signinRedirect({ prompt: "none", redirectMethod: "replace" }));
    expect(redirect).toHaveBeenCalledWith({ prompt: "none", redirectMethod: "replace" });
    expect(window.sessionStorage.getItem(SIGN_IN_ENTRY_KEY)).not.toBeNull();
  });

  it("US-ACC-01 a detour that cannot start leaves neither an entry nor a number", async () => {
    const { mgr } = fakeManager(
      vi.fn(async () => undefined),
      vi.fn(async () => {
        throw new Error("discovery failed");
      }),
    );
    const before = window.history.length;
    await expect(startDetour(mgr, async () => undefined)).rejects.toThrow("discovery failed");
    expect(window.history.length).toBe(before);
    expect(window.sessionStorage.getItem(SIGN_IN_ENTRY_KEY)).toBeNull();
  });

  it("US-ACC-01 a detour whose logout fails takes the entry back and forgets the number", async () => {
    const back = vi.spyOn(window.history, "back").mockImplementation(() => undefined);
    const { mgr } = fakeManager();
    await expect(
      startDetour(mgr, async () => {
        throw new Error("logout failed");
      }),
    ).rejects.toThrow("logout failed");
    expect(back).toHaveBeenCalledOnce();
    expect(window.sessionStorage.getItem(SIGN_IN_ENTRY_KEY)).toBeNull();
  });
});

describe("US-ACC-01 the number of a sign-in is read once and removed (issue 3215)", () => {
  it("US-ACC-01 the number comes back once, and a second read finds none", () => {
    window.sessionStorage.setItem(SIGN_IN_ENTRY_KEY, "4");
    expect(takeSignInEntry()).toBe(4);
    expect(takeSignInEntry()).toBeUndefined();
    expect(window.sessionStorage.getItem(SIGN_IN_ENTRY_KEY)).toBeNull();
  });

  it("US-ACC-01 no stored number reads as none", () => {
    expect(takeSignInEntry()).toBeUndefined();
  });

  it.each([["abc"], [""], ["0"], ["-1"], ["1.5"], ["1e3"], ["9007199254740993"]])(
    "US-ACC-01 the stored value %s is no position and reads as none, and it is removed",
    (raw) => {
      window.sessionStorage.setItem(SIGN_IN_ENTRY_KEY, raw);
      expect(takeSignInEntry()).toBeUndefined();
      expect(window.sessionStorage.getItem(SIGN_IN_ENTRY_KEY)).toBeNull();
    },
  );
});

describe("US-ACC-01 the steps back to the address of the sign-in (issue 3215)", () => {
  // `entry` is the length right after the push, so the copy is the entry at `entry` and the app's entry sits at `entry - 1`. The
  // return is the last entry (at `length`): the steps are length - entry + 1. A direct return (SSO, no entry in between) is 1 step.
  it.each([
    [3, 5, 3],
    [4, 5, 2],
    [2, 4, 3],
    [2, 3, 2],
    [5, 5, 1],
  ])(
    "US-ACC-01 a sign-in that recorded %i entries, with %i at the return, goes back %i steps",
    (entry, length, steps) => {
      expect(stepsBack(entry, length)).toBe(steps);
    },
  );

  it.each([
    ["no number", undefined, 5],
    ["a number past the end", 6, 5],
    ["the first entry, with no app entry before it", 1, 5],
    ["no step at all", 1, 1],
    ["a history at the cap", 10, HISTORY_CAP],
    ["a number that is no position", 0, 5],
  ])("US-ACC-01 %s gives no step back", (_, entry, length) => {
    expect(stepsBack(entry, length)).toBeUndefined();
  });
});
