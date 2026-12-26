// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { PLACE_KEY, RESTORE_WITHIN_MS, rememberPlace } from "./place-store";
import { isRestorable, restorePlace } from "./restore";

afterEach(() => window.localStorage.clear());

const T0 = 1_800_000_000_000;

describe("US-QS-32 · SG-SYS-02 which addresses a start may restore", () => {
  it.each([
    "/today",
    "/collection?view=plants",
    "/collection/plant/p7",
    "/discover?view=suggestions",
    "/discover/species/abc",
    "/friends",
    "/account/settings",
    "/review",
    "/operator",
  ])("US-QS-32 %s is a place of the app", (address) => {
    expect(isRestorable(address)).toBe(true);
  });

  it.each([
    ["the root address, which is the start itself", "/"],
    ["an address no route knows (the page is gone)", "/collection/old-page-that-was-removed"],
    ["a lock page, which a start never opens", "/unlock/friends"],
    ["no path", ""],
    [
      "the form of a plant, which takes the place of a sheet",
      "/collection/plant/p7?form=water&plant=p7",
    ],
    ["an address of another host", "//evil.test/today"],
  ])("US-QS-32 %s is not restored", (_name, address) => {
    expect(isRestorable(address)).toBe(false);
  });
});

describe("US-QS-32 · SG-SYS-02 the address a cold start restores", () => {
  it("US-QS-32 within 8 h it is the stored address", () => {
    rememberPlace("a1", "/collection/plant/p7", T0);
    expect(restorePlace("a1", T0 + 1000)).toBe("/collection/plant/p7");
  });

  it("US-QS-32 after more than 8 h it is none: the app opens Heute", () => {
    rememberPlace("a1", "/collection/plant/p7", T0);
    expect(restorePlace("a1", T0 + RESTORE_WITHIN_MS + 1)).toBeUndefined();
  });

  it("US-QS-32 at the first start it is none", () => {
    expect(restorePlace("a1", T0)).toBeUndefined();
  });

  it("US-QS-32 a page that is gone is none and the place is forgotten, so no later start asks for it again", () => {
    rememberPlace("a1", "/collection/removed-page", T0);
    expect(restorePlace("a1", T0 + 1000)).toBeUndefined();
    expect(window.localStorage.getItem(PLACE_KEY)).toBeNull();
  });

  it("US-QS-32 a sheet in the stored address is dropped: the start never opens with a dialog", () => {
    rememberPlace("a1", "/collection?view=plants&sheet=care", T0);
    expect(restorePlace("a1", T0 + 1000)).toBe("/collection?view=plants");
    rememberPlace("a1", "/collection/plant/p7?sheet=care", T0);
    expect(restorePlace("a1", T0 + 1000)).toBe("/collection/plant/p7");
  });

  it("US-QS-32 a place stored with a search (a record of before the fix) restores without the search text", () => {
    rememberPlace("a1", "/discover?view=catalog&q=rosa", T0);
    const restored = restorePlace("a1", T0 + 1000);
    expect(restored).toBe("/discover?view=catalog");
    expect(new URLSearchParams(restored).has("q")).toBe(false);
  });

  it("US-QS-32 a stored browse restores with its filter and without its search text", () => {
    rememberPlace("a1", "/collection?view=species&q=rosa&filter=caught", T0);
    expect(restorePlace("a1", T0 + 1000)).toBe("/collection?view=species&filter=caught");
  });

  it("US-QS-32 a stored address whose only part is the search text restores the bare page", () => {
    rememberPlace("a1", "/discover?q=rosa", T0);
    expect(restorePlace("a1", T0 + 1000)).toBe("/discover");
  });
});
