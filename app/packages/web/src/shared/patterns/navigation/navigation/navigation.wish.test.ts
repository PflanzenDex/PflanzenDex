import { describe, expect, it } from "vitest";
import { pageTitle } from "../nav-item";
import { legacyWishAddress, wishAddress, wishIdOfPath, viewTitle } from "./navigation";

describe("US-QS-32 · F-0163 the page of a wish has an address of its own", () => {
  it("US-QS-32 the address holds the id URI-encoded, and the path gives it back decoded", () => {
    expect(wishAddress("a b/c")).toBe("/collection/wish/a%20b%2Fc");
    expect(wishIdOfPath("/collection/wish/a%20b%2Fc")).toBe("a b/c");
    expect(wishIdOfPath("/collection/wish/w1/extra")).toBe("w1");
  });

  it("US-QS-32 any other path, and an id that does not decode, names no wish (SG-NAV-09)", () => {
    for (const other of ["/collection", "/collection/wish/", "/collection/plant/w1", "/w1"])
      expect(wishIdOfPath(other)).toBeNull();
    expect(wishIdOfPath("/collection/wish/%E0%A4%A")).toBeNull();
  });

  it("US-QS-32 the page has its own title in the tab", () => {
    expect(viewTitle("/collection/wish/w1")).toBe(pageTitle("Wunsch"));
  });
});

describe("US-QS-32 · F-0163 the old addresses of the wishlist lead to its page or to the list", () => {
  it("US-QS-32 the layer of one wish leads to its page and keeps the other parts of the address", () => {
    expect(legacyWishAddress("/collection", "?view=wishlist&sheet=wish-w1")).toBe(
      "/collection/wish/w1",
    );
  });

  it("US-QS-32 the layer of the hints leads to the list (Q-110)", () => {
    expect(legacyWishAddress("/collection", "?view=wishlist&sheet=hints")).toBe(
      "/collection?view=wishlist",
    );
  });

  it("US-QS-32 the layers of the history lead to their pages (Q-109)", () => {
    expect(legacyWishAddress("/collection", "?view=wishlist&sheet=bought")).toBe(
      "/collection?view=wishlist&list=bought",
    );
    expect(legacyWishAddress("/collection", "?view=wishlist&sheet=discarded")).toBe(
      "/collection?view=wishlist&list=discarded",
    );
  });

  it("US-QS-32 an address of another view, and a layer of another wishlist address, is left alone", () => {
    expect(legacyWishAddress("/collection", "?view=plants&sheet=hints")).toBeNull();
    expect(legacyWishAddress("/collection", "?view=wishlist&sheet=new-wish")).toBeNull();
    expect(legacyWishAddress("/collection", "?view=wishlist")).toBeNull();
    expect(legacyWishAddress("/today", "?view=wishlist&sheet=hints")).toBeNull();
  });
});
