// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import {
  PLACE_KEY,
  RESTORE_WITHIN_MS,
  forgetPlace,
  rememberPlace,
  storedPlace,
} from "./place-store";

afterEach(() => window.localStorage.clear());

const T0 = 1_800_000_000_000;

describe("US-QS-32 · SG-SYS-02 the place of the last visit is kept per account", () => {
  it("US-QS-32 a start within 8 h gets the place the keeper left", () => {
    rememberPlace("a1", "/collection/plant/p7", T0);
    expect(storedPlace("a1", T0 + 60_000)).toBe("/collection/plant/p7");
    expect(storedPlace("a1", T0 + RESTORE_WITHIN_MS)).toBe("/collection/plant/p7");
  });

  it("US-QS-32 a start after more than 8 h gets no place, so the app opens Heute", () => {
    rememberPlace("a1", "/collection?view=plants", T0);
    expect(storedPlace("a1", T0 + RESTORE_WITHIN_MS + 1)).toBeUndefined();
  });

  it("US-QS-32 the first start has nothing stored", () => {
    expect(storedPlace("a1", T0)).toBeUndefined();
  });

  it("US-QS-32 the place of another account is never handed out (P-04)", () => {
    rememberPlace("a1", "/friends", T0);
    expect(storedPlace("a2", T0)).toBeUndefined();
  });

  it("US-QS-32 the later place replaces the earlier one", () => {
    rememberPlace("a1", "/friends", T0);
    rememberPlace("a1", "/discover?view=suggestions", T0 + 1000);
    expect(storedPlace("a1", T0 + 2000)).toBe("/discover?view=suggestions");
  });

  it("US-QS-32 sign-out removes the place", () => {
    rememberPlace("a1", "/friends", T0);
    forgetPlace();
    expect(storedPlace("a1", T0)).toBeUndefined();
    expect(window.localStorage.getItem(PLACE_KEY)).toBeNull();
  });

  it("US-QS-32 the record holds the account id, the address and the time, and nothing else", () => {
    rememberPlace("a1", "/account/settings", T0);
    expect(JSON.parse(window.localStorage.getItem(PLACE_KEY) ?? "null")).toEqual({
      account: "a1",
      address: "/account/settings",
      at: T0,
    });
  });

  it("US-QS-32 a clock set back (a time in the future) gives no place", () => {
    rememberPlace("a1", "/friends", T0 + 10_000);
    expect(storedPlace("a1", T0)).toBeUndefined();
  });

  it.each([
    ["not JSON", "{"],
    ["no object", '"/friends"'],
    ["a missing field", JSON.stringify({ account: "a1", address: "/friends" })],
    ["a wrong type", JSON.stringify({ account: "a1", address: "/friends", at: "now" })],
    ["an address that is no path", JSON.stringify({ account: "a1", address: "friends", at: T0 })],
    [
      "an address of another host",
      JSON.stringify({ account: "a1", address: "//evil.test", at: T0 }),
    ],
  ])("US-QS-32 a damaged record (%s) gives no place and does not throw", (_name, raw) => {
    window.localStorage.setItem(PLACE_KEY, raw);
    expect(storedPlace("a1", T0)).toBeUndefined();
  });
});
