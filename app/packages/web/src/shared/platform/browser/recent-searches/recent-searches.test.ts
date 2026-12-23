// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { tabAccount } from "@/shared/data/api";
import {
  forgetRecentSearches,
  forgetRecentSearchesOf,
  recentSearchesKey,
} from "./forget-recent-searches";
import {
  forgetSearch,
  putBack,
  readRecentSearches,
  rememberSearch,
  restoreAllSearches,
  restoreSearch,
  writeRecentSearches,
} from "./recent-searches";

afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
});

const remember = (account: string, ...queries: string[]) =>
  queries.forEach((query) => rememberSearch(account, query));

describe("US-ENT-13 the recent searches stay on this device, per account", () => {
  it("US-ENT-13 the queries are read newest first", () => {
    remember("acc-1", "Aloe", "Hoya");
    expect(readRecentSearches("acc-1")).toEqual(["Hoya", "Aloe"]);
  });

  it("US-ENT-13 two accounts on one device never see each other's searches (P-04)", () => {
    remember("acc-1", "Aloe");
    expect(readRecentSearches("acc-2")).toEqual([]);
    remember("acc-2", "Hoya");
    expect(readRecentSearches("acc-1")).toEqual(["Aloe"]);
    expect(readRecentSearches("acc-2")).toEqual(["Hoya"]);
  });

  it("US-ENT-13 at most 5 queries are kept: the 6th drops the oldest", () => {
    remember("acc-1", "a", "b", "c", "d", "e", "f");
    expect(readRecentSearches("acc-1")).toEqual(["f", "e", "d", "c", "b"]);
  });

  it("US-ENT-13 the same query again moves to the top; case and outer spaces make no second entry", () => {
    remember("acc-1", "Monstera", "Aloe", "  MONSTERA ");
    expect(readRecentSearches("acc-1")).toEqual(["MONSTERA", "Aloe"]);
  });

  it("US-ENT-13 an empty query is not saved", () => {
    remember("acc-1", "", "   ");
    expect(readRecentSearches("acc-1")).toEqual([]);
    expect(window.localStorage.getItem(recentSearchesKey("acc-1"))).toBeNull();
  });

  it("US-ENT-13 one query is removed, and the last one leaves no record behind", () => {
    remember("acc-1", "Aloe", "Hoya");
    forgetSearch("acc-1", "aloe");
    expect(readRecentSearches("acc-1")).toEqual(["Hoya"]);
    forgetSearch("acc-1", "Hoya");
    expect(window.localStorage.getItem(recentSearchesKey("acc-1"))).toBeNull();
  });

  it("US-ENT-13 an entry is put back after the nearest entry that stood before it", () => {
    expect(putBack(["a", "c", "e"], "d", ["a", "b", "c"])).toEqual(["a", "c", "d", "e"]);
    expect(putBack(["c"], "a", [])).toEqual(["a", "c"]);
    expect(putBack([], "a", ["gone"])).toEqual(["a"]);
  });

  it("US-ENT-13 an entry taken back into a list that filled up meanwhile drops the oldest other one", () => {
    writeRecentSearches("acc-1", ["f", "a", "b", "d", "e"]);
    restoreSearch("acc-1", "c", ["a", "b"]);
    expect(readRecentSearches("acc-1")).toEqual(["f", "a", "b", "c", "d"]);
    writeRecentSearches("acc-1", ["f", "a", "b", "c", "d"]);
    restoreSearch("acc-1", "e", ["a", "b", "c", "d"]);
    expect(readRecentSearches("acc-1")).toEqual(["f", "a", "b", "c", "e"]);
  });

  it('US-ENT-13 the undo of "Alle löschen" keeps what was searched since at the top, each query once', () => {
    remember("acc-1", "Ficus", "hoya");
    restoreAllSearches("acc-1", ["Hoya", "Aloe"]);
    expect(readRecentSearches("acc-1")).toEqual(["hoya", "Ficus", "Aloe"]);
  });

  it("US-ENT-13 writing keeps 5 at most and an empty list removes the record", () => {
    writeRecentSearches("acc-1", ["1", "2", "3", "4", "5", "6"]);
    expect(readRecentSearches("acc-1")).toEqual(["1", "2", "3", "4", "5"]);
    writeRecentSearches("acc-1", []);
    expect(window.localStorage.getItem(recentSearchesKey("acc-1"))).toBeNull();
  });

  it("US-ENT-13 a damaged record is no list; only usable entries of another shape are read", () => {
    for (const raw of ["not json", "null", "{}", '"Aloe"', "7"]) {
      window.localStorage.setItem(recentSearchesKey("acc-1"), raw);
      expect(readRecentSearches("acc-1")).toEqual([]);
    }
    window.localStorage.setItem(
      recentSearchesKey("acc-1"),
      JSON.stringify([7, " ", "Aloe", "aloe", null, "Hoya"]),
    );
    expect(readRecentSearches("acc-1")).toEqual(["Aloe", "Hoya"]);
  });

  it("US-ENT-13 · P-10 a device that cannot keep the list does not throw", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("full");
    });
    expect(readRecentSearches("acc-1")).toEqual([]);
    expect(() => rememberSearch("acc-1", "Aloe")).not.toThrow();
  });
});

describe("US-ENT-13 the list leaves the device with the account", () => {
  it("US-ENT-13 an accepted account deletion drops the list of that account only", () => {
    remember("acc-1", "Aloe");
    remember("acc-2", "Hoya");
    forgetRecentSearchesOf("acc-1");
    expect(window.localStorage.getItem(recentSearchesKey("acc-1"))).toBeNull();
    expect(readRecentSearches("acc-2")).toEqual(["Hoya"]);
  });

  it("US-ENT-13 sign-out drops the lists of the device and nothing else", () => {
    remember("acc-1", "Aloe");
    remember("acc-2", "Hoya");
    window.localStorage.setItem("pflanzendex.other", "x");
    forgetRecentSearches();
    expect(window.localStorage.getItem(recentSearchesKey("acc-1"))).toBeNull();
    expect(window.localStorage.getItem(recentSearchesKey("acc-2"))).toBeNull();
    expect(window.localStorage.getItem("pflanzendex.other")).toBe("x");
  });

  it("US-ENT-13 · P-10 a device whose storage throws has nothing to drop", () => {
    vi.spyOn(Storage.prototype, "key").mockImplementation(() => {
      throw new Error("blocked");
    });
    window.localStorage.setItem(recentSearchesKey("acc-1"), "[]");
    expect(() => forgetRecentSearches()).not.toThrow();
  });
});

describe("US-ENT-13 a second tab writes no search back after a sign-out", () => {
  const USER = "oidc.user:https://sign-in.example:pflanzendex";
  const signedIn = (sub: string, expiresAt?: number) =>
    window.localStorage.setItem(USER, JSON.stringify({ expires_at: expiresAt, profile: { sub } }));
  // The other tab: it drops the sign-in and the lists, this tab keeps the account it loaded.
  const signOutElsewhere = () => {
    window.localStorage.removeItem(USER);
    forgetRecentSearches();
  };
  const everyWrite = () => {
    rememberSearch("acc-1", "Hoya");
    restoreSearch("acc-1", "Aloe", []);
    restoreAllSearches("acc-1", ["Aloe"]);
  };
  afterEach(() => {
    tabAccount.sub = undefined;
  });

  it("US-ENT-13 an opened hit or an undo in the stale tab writes nothing", () => {
    tabAccount.sub = "sub-a";
    signedIn("sub-a");
    remember("acc-1", "Aloe");
    signOutElsewhere();
    everyWrite();
    expect(window.localStorage.getItem(recentSearchesKey("acc-1"))).toBeNull();
  });

  it("US-ENT-13 the stale tab writes nothing once another account signed in", () => {
    tabAccount.sub = "sub-a";
    signOutElsewhere();
    signedIn("sub-b");
    everyWrite();
    expect(window.localStorage.getItem(recentSearchesKey("acc-1"))).toBeNull();
  });

  it("US-ENT-13 an expired session of the same account keeps its list", () => {
    tabAccount.sub = "sub-a";
    signedIn("sub-a", 1);
    remember("acc-1", "Aloe", "Hoya");
    expect(readRecentSearches("acc-1")).toEqual(["Hoya", "Aloe"]);
  });
});
