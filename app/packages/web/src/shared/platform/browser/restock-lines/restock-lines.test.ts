// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { tabAccount } from "@/shared/data/api";
import { rememberRestock } from "./remember-restock-lines";
import {
  forgetRestockLines,
  forgetRestockLinesOf,
  rememberedRestock,
  restockKey,
} from "./restock-lines";

const LINE = "Für Zone 4 ist nur 1 Wunsch da.";
const stored = (account: string) => window.localStorage.getItem(restockKey(account));

afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe("US-WUN-02 · issue 3139 the lines of the restock card belong to one account", () => {
  it("US-WUN-02 an account reads its own lines and never those of another one (P-04)", () => {
    rememberRestock("acc-1", [LINE]);
    expect(rememberedRestock("acc-1")).toEqual([LINE]);
    expect(rememberedRestock("acc-2")).toBeUndefined();
  });

  it("US-WUN-02 without an account nothing is kept and nothing is read", () => {
    rememberRestock(undefined, [LINE]);
    expect(window.localStorage.length).toBe(0);
    rememberRestock("acc-1", [LINE]);
    expect(rememberedRestock(undefined)).toBeUndefined();
  });
});

describe("US-WUN-02 the lines of the restock card leave the device with the account (P-05)", () => {
  it("US-WUN-02 a sign-out drops the lines of every account and nothing else", () => {
    rememberRestock("acc-1", [LINE]);
    rememberRestock("acc-2", []);
    window.localStorage.setItem("pflanzendex.other", "x");
    forgetRestockLines();
    expect([stored("acc-1"), stored("acc-2")]).toEqual([null, null]);
    expect(window.localStorage.getItem("pflanzendex.other")).toBe("x");
  });

  it("US-WUN-02 an accepted account deletion drops the lines of that account only", () => {
    rememberRestock("acc-1", [LINE]);
    rememberRestock("acc-2", [LINE]);
    forgetRestockLinesOf("acc-1");
    expect(stored("acc-1")).toBeNull();
    expect(rememberedRestock("acc-2")).toEqual([LINE]);
  });

  it("US-WUN-02 · P-10 a device whose storage throws has nothing to drop", () => {
    rememberRestock("acc-1", [LINE]);
    vi.spyOn(Storage.prototype, "key").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(() => forgetRestockLines()).not.toThrow();
  });
});

describe("US-WUN-02 a second tab writes no restock line back after a sign-out", () => {
  const USER = "oidc.user:https://sign-in.example:pflanzendex";
  const signedIn = (sub: string) =>
    window.localStorage.setItem(USER, JSON.stringify({ profile: { sub } }));
  // The other tab: it drops the sign-in and the lines, this tab keeps the account it loaded.
  const signOutElsewhere = () => {
    window.localStorage.removeItem(USER);
    forgetRestockLines();
  };
  afterEach(() => {
    tabAccount.sub = undefined;
  });

  it("US-WUN-02 the stale tab writes nothing", () => {
    tabAccount.sub = "sub-a";
    signedIn("sub-a");
    rememberRestock("acc-1", [LINE]);
    expect(stored("acc-1")).not.toBeNull();
    signOutElsewhere();
    rememberRestock("acc-1", [LINE]);
    expect(stored("acc-1")).toBeNull();
  });

  it("US-WUN-02 nor once another account signed in", () => {
    tabAccount.sub = "sub-a";
    signOutElsewhere();
    signedIn("sub-b");
    rememberRestock("acc-1", [LINE]);
    expect(stored("acc-1")).toBeNull();
  });
});
