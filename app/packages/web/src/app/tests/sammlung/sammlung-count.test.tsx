// @vitest-environment jsdom
import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  expectDeviceCount,
  expectHeading,
  expectSwitchRightUnderTitle,
  loadModes,
  renderAt,
  stubServer,
  switcher,
} from "./sammlung-account.test-helpers";

// The real modes of the Sammlung against a fake server (US-QS-32, SG-LIST-08, SG-FEED-05, issues 3070, 2961, 1871): the
// count of a list stands in the heading of that list and never under the title, so the switch is the first thing under the
// title in every state and keeps its place from the first paint to the loaded view.

type ViewCase = {
  view: string;
  address: string;
  /** Another view, to reach this one through the switch. */
  from: string;
  segment: string;
  emptyTitle: string;
  counted: () => Promise<void>;
};

const VIEWS: ViewCase[] = [
  {
    view: "Pflanzen",
    address: "/collection?view=plants",
    from: "/collection?view=wishlist",
    segment: "Pflanzen",
    emptyTitle: "Noch keine Pflanze",
    counted: () => expectHeading("Alle · 2 Pflanzen"),
  },
  {
    view: "Arten",
    address: "/collection?view=species",
    from: "/collection?view=plants",
    segment: "Arten",
    emptyTitle: "Noch keine Art gefangen",
    counted: () => expectHeading("Alle · 2 Arten"),
  },
  {
    view: "Arten by difficulty",
    address: "/collection?view=species&sort=difficulty",
    from: "/collection?view=plants",
    segment: "Arten",
    emptyTitle: "Noch keine Art mit aktiver Pflanze",
    counted: () => expectHeading("Alle · 2 Arten"),
  },
  {
    view: "Wünsche",
    address: "/collection?view=wishlist",
    from: "/collection?view=plants",
    segment: "Wünsche",
    emptyTitle: "Noch keine Wünsche",
    counted: () => expectHeading("Offen · 2 Wünsche"),
  },
  {
    view: "Geräte",
    address: "/collection?view=equipment",
    from: "/collection?view=plants",
    segment: "Geräte",
    emptyTitle: "Noch kein Gerät erfasst",
    counted: expectDeviceCount,
  },
];

beforeAll(async () => {
  await loadModes();
}, 30_000);

beforeEach(() => window.localStorage.clear());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("US-QS-32 · SG-LIST-08 the count stands in the heading of the list, never under the title (issues 3070, 2961, 1871)", () => {
  it.each(VIEWS)(
    "US-QS-32 $view: a cold load with data, reached through the switch, keeps the switch right under the title",
    async (c) => {
      stubServer(true);
      renderAt(c.from);
      expectSwitchRightUnderTitle();
      // The segment of a view whose arrangement is in the address keeps the address: the difficulty view is opened by it.
      if (c.address.includes("sort=")) return;
      await userEvent.click(within(switcher()).getByRole("button", { name: c.segment }));
      expectSwitchRightUnderTitle();
      await c.counted();
      expectSwitchRightUnderTitle();
    },
  );

  it.each(VIEWS)(
    "US-QS-32 $view: its direct address shows the switch right under the title while loading and when loaded",
    async (c) => {
      stubServer(true);
      renderAt(c.address);
      expectSwitchRightUnderTitle();
      await c.counted();
      expectSwitchRightUnderTitle();
    },
  );

  it.each(VIEWS)(
    "US-QS-32 $view: an empty list has no heading and nothing above the switch",
    async (c) => {
      stubServer(false);
      renderAt(c.address);
      expectSwitchRightUnderTitle();
      expect(await screen.findByRole("heading", { name: c.emptyTitle })).toBeTruthy();
      expect(screen.queryByRole("heading", { name: /^(Alle|Offen) ·/ })).toBeNull();
      expectSwitchRightUnderTitle();
    },
  );

  it.each(VIEWS)(
    "US-QS-32 · P-10 $view: a failed load leaves the switch in its place and the retry brings the count",
    async (c) => {
      const server = stubServer(true);
      server.down = true;
      renderAt(c.address);
      expectSwitchRightUnderTitle();
      const retry = await screen.findByRole("button", { name: "Erneut versuchen" });
      expectSwitchRightUnderTitle();
      server.down = false;
      await userEvent.click(retry);
      await c.counted();
      expectSwitchRightUnderTitle();
    },
  );

  it("US-QS-32 the plants grouped by care phase count per group, without a total heading", async () => {
    stubServer(true);
    renderAt("/collection?view=plants&group=phase");
    expectSwitchRightUnderTitle();
    expect(await screen.findByRole("heading", { name: /^Ruhephase\s·\s1\sPflanze$/ })).toBeTruthy();
    expect(
      await screen.findByRole("heading", { name: /^Wachstumsphase\s·\s1\sPflanze$/ }),
    ).toBeTruthy();
    expect(screen.queryByRole("heading", { name: /^Alle\s·/ })).toBeNull();
    expectSwitchRightUnderTitle();
  });
});
