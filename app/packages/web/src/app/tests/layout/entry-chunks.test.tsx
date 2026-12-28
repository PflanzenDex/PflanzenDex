// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

// A mocked module factory runs only when the module is imported: this records what the app shell loads up front.
const loaded = vi.hoisted(() => ({ pages: [] as string[] }));
vi.mock("../../../account/invitation-page/invitation-page", () => {
  loaded.pages.push("invitation");
  return { InvitationPage: () => null };
});
vi.mock("../../../account/views/account-pages", () => {
  loaded.pages.push("account-pages");
  return {};
});

vi.mock("../../flows/onboarding/today-intro/today-intro", () => {
  loaded.pages.push("today-intro");
  return { TodayIntro: () => null };
});

vi.mock("../../../pokedex/pokedex-page/pokedex-page", () => {
  loaded.pages.push("pokedex");
  return { PokedexPage: () => null };
});

vi.mock("@/app/destinations/today-area/today-area", () => {
  loaded.pages.push("today-area");
  return { TodayArea: () => null };
});

vi.mock("../../../care/treatments/treatments-page/treatments-page", () => {
  loaded.pages.push("treatments");
  return { TreatmentsPage: () => null };
});

vi.mock("../../../collection/other-pages/hints-page/hints-page", () => {
  loaded.pages.push("hints");
  return { HintsPage: () => null };
});

vi.mock("../../../wishlist/wishlist-page/wishlist-page", () => {
  loaded.pages.push("wishlist");
  return { WishlistPage: () => null };
});

vi.mock("../../destinations/collection-area/collection-area", () => {
  loaded.pages.push("collection-area");
  return { CollectionArea: () => null };
});

vi.mock("@/app/destinations/discover-area/discover-area", () => {
  loaded.pages.push("discover-area");
  return { DiscoverArea: () => null };
});

vi.mock("../../../discover/discover-page/discover-page", () => {
  loaded.pages.push("discover-page");
  return { DiscoverPage: () => null };
});

vi.mock("../../../catalog/species-page/species-page", () => {
  loaded.pages.push("species-page");
  return { SpeciesPage: () => null };
});

vi.mock("vaul", () => {
  loaded.pages.push("vaul");
  return { Drawer: {} };
});

vi.mock("../../flows/unlock/locked-rows/locked-rows", () => {
  loaded.pages.push("locked-rows");
  return { LockedRows: () => null };
});

vi.mock("@/shared/ui/dialog", () => {
  loaded.pages.push("dialog");
  return { Dialog: () => null, DialogContent: () => null, DialogTrigger: () => null };
});

describe("#451 · DS-08 the entry bundle stays small", () => {
  it("#451 the invitation page (forms and validation) loads only when the invitation code is asked for", async () => {
    await import("../../frame/app/app");
    expect(loaded.pages).not.toContain("invitation");
  });

  it("US-QS-07 · DS-08 · QG-U6 the loaders of the pages of Konto and Betreiber load only when such a page opens", async () => {
    await import("../../frame/app/app");
    expect(loaded.pages).not.toContain("account-pages");
  });

  it("US-QS-16 · QG-U6 the onboarding parts of Heute (guide with its forms) load only when Heute opens", async () => {
    await import("../../frame/app/app");
    expect(loaded.pages).not.toContain("today-intro");
  });

  it("US-QS-14 · DS-08 the species page of the Sammlung loads only when Arten is chosen", async () => {
    await import("../../frame/app/app");
    expect(loaded.pages).not.toContain("pokedex");
  });

  it("US-QS-14 · DS-08 the Sammlung with its modes (wishlist) loads only when its route opens", async () => {
    await import("../../frame/app/app");
    for (const part of ["collection-area", "wishlist"]) expect(loaded.pages).not.toContain(part);
  });

  it("US-QS-14 · DS-08 Heute with its sections (treatments, hints) loads only when its route opens", async () => {
    await import("../../frame/app/app");
    for (const part of ["today-area", "treatments", "hints"])
      expect(loaded.pages).not.toContain(part);
  });

  it("US-QS-14 · DS-08 Entdecken with its modes (suggestions, catalog) loads only when its route opens", async () => {
    await import("../../frame/app/app");
    for (const part of ["discover-area", "discover-page", "species-page"])
      expect(loaded.pages).not.toContain(part);
  });

  it("US-QS-07 · DS-08 the sheet library (Vaul) loads only when a sheet is first opened", async () => {
    await import("../../frame/app/app");
    expect(loaded.pages).not.toContain("vaul");
  });

  it("NFR-12 · DS-08 the locked rows of the destinations load with their routes, not with the shell", async () => {
    await import("../../frame/app/app");
    expect(loaded.pages).not.toContain("locked-rows");
  });

  it("NFR-12 · DS-08 the dialog library (Radix: focus trap, scroll lock) loads only when a dialog first opens", async () => {
    await import("../../frame/app/app");
    expect(loaded.pages).not.toContain("dialog");
  });
});
