// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The sign-in service is a foreign system: UserManager is replaced, the session logic of the app runs for real.
const mgr = vi.hoisted(() => ({
  getUser: vi.fn(),
  removeUser: vi.fn(async () => undefined),
  signinCallback: vi.fn(),
  signinRedirect: vi.fn(async () => undefined),
  signinSilent: vi.fn<() => Promise<unknown>>(async () => undefined),
  signoutRedirect: vi.fn(async () => undefined),
  metadataService: { getMetadata: vi.fn(async () => ({})) },
}));
vi.mock("oidc-client-ts", () => ({
  WebStorageStateStore: vi.fn(),
  UserManager: class {
    settings = { authority: "http://auth/realm" };
    events = {
      addUserSignedOut: () => undefined,
      removeUserSignedOut: () => undefined,
      addSilentRenewError: () => undefined,
      removeSilentRenewError: () => undefined,
    };
    getUser = mgr.getUser;
    removeUser = mgr.removeUser;
    signinCallback = mgr.signinCallback;
    signinRedirect = mgr.signinRedirect;
    signinSilent = mgr.signinSilent;
    signoutRedirect = mgr.signoutRedirect;
    metadataService = mgr.metadataService;
  },
}));

import { todayLocal } from "@/shared/data";
import { DECK_POSITION_KEY, saveDeckCards } from "@/shared/platform/browser/deck-position";
import {
  readRecentSearches,
  writeRecentSearches,
} from "@/shared/platform/browser/recent-searches/recent-searches";
import { restockKey } from "@/shared/platform/browser/restock-lines/restock-lines";
import {
  PLACE_KEY,
  rememberPlace,
  storedPlace,
} from "@/shared/platform/routing/place-memory/place-store";
import { useSession } from "./session";

const account = {
  id: "1",
  email: "lena@example.test",
  displayName: "Lena",
  emailConfirmed: true,
  mayShareWithFriends: true,
};
// A signed-in keeper: the sign-in library keeps the user with its profile, so the writes of the tab are allowed (US-QS-07).
const KEEPER_KEY = "oidc.user:http://auth/realm:pflanzendex-web";
const user = { access_token: "tok", expired: false, profile: { sub: "keeper" } };
const response = (status: number, body: unknown = {}) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

async function signedIn() {
  window.localStorage.setItem(KEEPER_KEY, JSON.stringify(user));
  mgr.getUser.mockResolvedValue(user);
  const session = renderHook(() => useSession());
  await waitFor(() => expect(session.result.current.state.kind).toBe("signedIn"));
  rememberPlace("1", "/collection/plant/p7", Date.now());
  expect(storedPlace("1", Date.now())).toBe("/collection/plant/p7");
  return session;
}

beforeEach(() => {
  mgr.getUser.mockReset();
  mgr.removeUser.mockClear();
  mgr.signoutRedirect.mockClear();
  window.sessionStorage.clear();
  window.sessionStorage.setItem("pflanzendex.silent_tried", "1");
  window.history.replaceState({}, "", "/");
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async () => response(200, account)),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe("US-QS-32 · SG-SYS-02 the stored place goes with the session", () => {
  it("US-QS-32 signing out removes the place the next start would restore", async () => {
    const { result } = await signedIn();
    act(() => result.current.signOut());
    await waitFor(() => expect(mgr.signoutRedirect).toHaveBeenCalledOnce());
    expect(window.localStorage.getItem(PLACE_KEY)).toBeNull();
  });

  it("US-QS-32 the detour to another account removes the place as well", async () => {
    const { result } = await signedIn();
    act(() => result.current.switchAccount());
    await waitFor(() => expect(mgr.signoutRedirect).toHaveBeenCalledOnce());
    expect(window.localStorage.getItem(PLACE_KEY)).toBeNull();
  });

  it("US-QS-32 signing out on all devices removes the place", async () => {
    const { result } = await signedIn();
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () => response(200, { ended: true })),
    );
    await act(() => result.current.everywhereSignOut());
    expect(window.localStorage.getItem(PLACE_KEY)).toBeNull();
  });
});

const card = (species: string) => ({
  species,
  germanName: null,
  summary: "Ein Text.",
  summaryLanguage: "de" as const,
  family: null,
  lightZone: 3 as const,
  difficulty: 1 as const,
  imageUrl: null,
  sourceUrl: null,
  attributes: {
    lightDescription: null,
    humidity: null,
    minTemperature: null,
    toxicToPets: null,
    growthSize: null,
  },
  reasons: ["Diese Art hast du noch nicht gefangen."],
  exploration: false,
});

describe("US-ENT-12 the cards kept for the suggestion stack go with the session", () => {
  const TODAY = todayLocal();
  const keptRecords = () =>
    Object.keys(window.localStorage).filter((k) => k.startsWith(`${DECK_POSITION_KEY}.`));
  async function signedInWithCards() {
    const session = await signedIn();
    saveDeckCards("1", TODAY, [card("Aloe vera")]);
    saveDeckCards("2", TODAY, [card("Hoya carnosa")]);
    window.localStorage.setItem("pflanzendex.other", "stays");
    expect(keptRecords()).toHaveLength(2);
    return session;
  }

  it("US-ENT-12 signing out drops the cards kept on this device, and nothing else", async () => {
    const { result } = await signedInWithCards();
    act(() => result.current.signOut());
    await waitFor(() => expect(mgr.signoutRedirect).toHaveBeenCalledOnce());
    expect(keptRecords()).toHaveLength(0);
    expect(window.localStorage.getItem("pflanzendex.other")).toBe("stays");
  });

  it("US-ENT-12 the detour to another account drops the cards as well", async () => {
    const { result } = await signedInWithCards();
    act(() => result.current.switchAccount());
    await waitFor(() => expect(mgr.signoutRedirect).toHaveBeenCalledOnce());
    expect(keptRecords()).toHaveLength(0);
  });

  it("US-ENT-12 signing out on all devices drops the cards kept on this device", async () => {
    const { result } = await signedInWithCards();
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () => response(200, { ended: true })),
    );
    await act(() => result.current.everywhereSignOut());
    expect(keptRecords()).toHaveLength(0);
  });
});

describe("US-ENT-13 the recent searches go with a sign-out", () => {
  const lists = () => [...readRecentSearches("1"), ...readRecentSearches("2")];
  async function signedInWithSearches() {
    const session = await signedIn();
    writeRecentSearches("1", ["Aloe"]);
    writeRecentSearches("2", ["Hoya"]);
    window.localStorage.setItem("pflanzendex.other", "stays");
    return session;
  }

  it("US-ENT-13 signing out drops the lists on this device, and nothing else", async () => {
    const { result } = await signedInWithSearches();
    act(() => result.current.signOut());
    await waitFor(() => expect(mgr.signoutRedirect).toHaveBeenCalledOnce());
    expect(lists()).toEqual([]);
    expect(window.localStorage.getItem("pflanzendex.other")).toBe("stays");
  });

  it("US-ENT-13 the detour to another account drops the lists as well", async () => {
    const { result } = await signedInWithSearches();
    act(() => result.current.switchAccount());
    await waitFor(() => expect(mgr.signoutRedirect).toHaveBeenCalledOnce());
    expect(lists()).toEqual([]);
  });

  it("US-ENT-13 signing out on all devices drops the lists", async () => {
    const { result } = await signedInWithSearches();
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () => response(200, { ended: true })),
    );
    await act(() => result.current.everywhereSignOut());
    expect(lists()).toEqual([]);
  });

  it("US-ENT-13 a session that ends without a sign-out keeps the lists", async () => {
    writeRecentSearches("1", ["Aloe"]);
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () => response(401, { error: { code: "access.not_signed_in" } })),
    );
    mgr.getUser.mockResolvedValue(user);
    const { result } = renderHook(() => useSession());
    await waitFor(() => expect(result.current.state.kind).toBe("signedOut"));
    expect(mgr.removeUser).toHaveBeenCalled();
    expect(readRecentSearches("1")).toEqual(["Aloe"]);
  });
});

describe("US-WUN-02 the lines of the restock card go with a sign-out", () => {
  const kept = () => ["1", "2"].map((id) => window.localStorage.getItem(restockKey(id)));
  async function signedInWithLines() {
    const session = await signedIn();
    window.localStorage.setItem(restockKey("1"), '["Für Zone 4 ist nur 1 Wunsch da."]');
    window.localStorage.setItem(restockKey("2"), "[]");
    window.localStorage.setItem("pflanzendex.other", "stays");
    return session;
  }

  it("US-WUN-02 signing out drops the lines on this device, and nothing else", async () => {
    const { result } = await signedInWithLines();
    act(() => result.current.signOut());
    await waitFor(() => expect(mgr.signoutRedirect).toHaveBeenCalledOnce());
    expect(kept()).toEqual([null, null]);
    expect(window.localStorage.getItem("pflanzendex.other")).toBe("stays");
  });

  it("US-WUN-02 the detour to another account drops the lines as well", async () => {
    const { result } = await signedInWithLines();
    act(() => result.current.switchAccount());
    await waitFor(() => expect(mgr.signoutRedirect).toHaveBeenCalledOnce());
    expect(kept()).toEqual([null, null]);
  });

  it("US-WUN-02 signing out on all devices drops the lines", async () => {
    const { result } = await signedInWithLines();
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () => response(200, { ended: true })),
    );
    await act(() => result.current.everywhereSignOut());
    expect(kept()).toEqual([null, null]);
  });
});
