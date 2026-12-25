// @vitest-environment jsdom
// Issue 3249 (US-QS-32, SG-NAV-05): the trail of the pages a tab brings back, one node per history entry.
import { PHOTO_VIEWER_STATE } from "@/shared/patterns/display/photo-viewer/photo-viewer.names";
import { beforeEach, describe, expect, it } from "vitest";
import {
  chainOf,
  clearPlaces,
  closePlace,
  keepPlace,
  offsetsAt,
  pageLastShown,
  placeOf,
  recordPlace,
  saved,
} from "./tab-places";

const PLANT = "/collection/plant/p7";
const everything = () => true;

beforeEach(() => {
  clearPlaces();
  saved.clear();
  window.history.replaceState(null, "", "/");
});

/** An entry at history position `idx`, as the scroll memory records it. */
const entry = (
  search: string,
  idx: number | undefined,
  key = `k${idx}`,
  state: unknown = null,
) => ({
  search,
  state,
  key,
  idx,
});

/** Shows the pages /today, /collection and the plant at positions 0 to 2 (the plant's own entry). */
function showTheTrail() {
  recordPlace("/today", entry("", 0));
  recordPlace("/collection", entry("", 1));
  recordPlace(PLANT, entry("", 2));
}

describe("US-QS-32 · SG-NAV-05 issue 3249 the trail of a tab", () => {
  it("US-QS-32 · SG-NAV-05 a page pushed on another keeps the page below it", () => {
    showTheTrail();
    const top = pageLastShown(everything);
    expect(top?.pathname).toBe(PLANT);
    expect(top?.below?.pathname).toBe("/collection");
    expect(top?.below?.below?.pathname).toBe("/today");
    expect(top?.below?.below?.below).toBeUndefined();
  });

  it("US-QS-32 · SG-NAV-05 a plant's Verlauf is a level of its own, one above the plant", () => {
    showTheTrail();
    recordPlace(PLANT, entry("?page=verlauf", 3));
    const top = pageLastShown(everything);
    expect(top?.search).toBe("?page=verlauf");
    expect(top?.below?.search).toBe("");
    expect(top?.below?.pathname).toBe(PLANT);
  });

  it("US-QS-32 · SG-NAV-05 a layer pushed over a page keeps the page's state and the page below it", () => {
    showTheTrail();
    recordPlace(PLANT, entry("?sheet=notes", 3, "layer", { hint: 1 }));
    const top = pageLastShown(everything);
    expect(top?.search).toBe("");
    expect(top?.state).toBeNull();
    expect(top?.below?.pathname).toBe("/collection");
  });

  it("US-QS-32 · SG-NAV-05 a photo viewer put over the page's own entry keeps the page's state", () => {
    recordPlace("/collection", entry("", 1));
    recordPlace(PLANT, entry("", 2, "page", { pushed: true }));
    recordPlace(PLANT, entry("", 2, "viewer", { [PHOTO_VIEWER_STATE]: "1" }));
    const top = pageLastShown(everything);
    expect(top?.key).toBe("viewer");
    expect(top?.state).toEqual({ pushed: true });
    expect(top?.below?.pathname).toBe("/collection");
  });

  it("US-QS-32 · SG-NAV-05 a layer with no known page below keeps no state of its own", () => {
    recordPlace(PLANT, entry("?sheet=notes", 5, "layer", { [PHOTO_VIEWER_STATE]: "1" }));
    const top = pageLastShown(everything);
    expect(top?.state).toBeNull();
    expect(top?.below).toBeUndefined();
  });

  it("US-QS-32 · SG-NAV-05 a step on the same page takes the new state and keeps the page below", () => {
    recordPlace("/collection", entry("", 1));
    recordPlace(PLANT, entry("", 2, "a", { step: 1 }));
    recordPlace(PLANT, entry("", 3, "b", { step: 2 }));
    const top = pageLastShown(everything);
    expect(top?.key).toBe("b");
    expect(top?.state).toEqual({ step: 2 });
    expect(top?.below?.pathname).toBe("/collection");
  });

  it("US-QS-32 · SG-NAV-05 an entry without a history position is shown but not linked", () => {
    recordPlace("/collection", entry("", 1));
    recordPlace(PLANT, entry("", undefined, "free"));
    const top = pageLastShown(everything);
    expect(top?.key).toBe("free");
    expect(top?.below).toBeUndefined();
  });

  it("US-QS-32 · SG-NAV-05 the chain stops at the start page of the tab and at a page of another tab", () => {
    showTheTrail();
    recordPlace(PLANT, entry("?page=verlauf", 3));
    const top = pageLastShown(everything);
    if (!top) throw new Error("the trail has no page on top");
    expect(chainOf(top, "/collection", everything).map((node) => node.pathname)).toEqual([
      PLANT,
      PLANT,
    ]);
    expect(chainOf(top, "/today", everything).map((node) => node.pathname)).toEqual([
      PLANT,
      PLANT,
      "/collection",
    ]);
    expect(chainOf(top, "/today", (path) => path !== PLANT)).toEqual([]);
  });

  it("US-QS-32 · SG-NAV-05 a page the person closed with Back is not brought back", () => {
    showTheTrail();
    closePlace(PLANT);
    expect(pageLastShown(everything)).toBeUndefined();
    closePlace("/nothing-shown");
  });

  it("US-QS-32 · P-05 clearing the places forgets the trail too", () => {
    showTheTrail();
    clearPlaces();
    expect(pageLastShown(everything)).toBeUndefined();
    recordPlace(PLANT, entry("", 2));
    expect(pageLastShown(everything)?.below).toBeUndefined();
  });

  it("US-QS-32 · SG-NAV-05 the place keeps the list's search without its layer and says whether it is scrolled", () => {
    recordPlace("/collection", entry("?view=plants&sheet=notes", 1, "list"));
    saved.set("list", { page: 40, regions: {} });
    expect(placeOf("/collection")).toEqual({ search: "?view=plants", scrolled: true });
    expect(offsetsAt("/collection")).toEqual({ page: 40, regions: {} });
    expect(placeOf("/never-shown")).toBeUndefined();
    expect(offsetsAt("/never-shown")).toBeUndefined();
  });

  it("US-QS-32 · SG-NAV-05 the entry the history shows now gets the offsets of the page", () => {
    recordPlace("/collection", entry("", 1, "list"));
    saved.set("list", { page: 7, regions: { side: 3 } });
    window.history.replaceState({ key: "now", idx: 1 }, "", "/collection");
    keepPlace("/collection");
    expect(saved.get("now")).toEqual({ page: 7, regions: { side: 3 } });
    keepPlace("/never-shown");
    expect(saved.size).toBe(2);
  });
});
