// @vitest-environment jsdom
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  expectTitleInBar,
  renderInTopBar,
} from "@/shared/patterns/navigation/page-header/app-bar-slot/app-bar-slot.test-helpers";
import { WishlistPage } from "./wishlist-page";

beforeAll(() => {
  Element.prototype.setPointerCapture ??= () => undefined;
  Element.prototype.releasePointerCapture ??= () => undefined;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const EMPTY_LIST = {
  candidates: [],
  zones: [],
  hint: { text: "Noch kein Wunsch.", nextAction: null },
  duplicates: [],
  unfit: [],
  duplicateHint: null,
  replenishment: {
    buffer: 2,
    zones: [],
    discoverZone: null,
    actions: { discover: false, suggestions: false },
    nextAction: null,
  },
};

describe("US-QS-32 · SG-HEAD-01 the wishlist on its own puts its title into the top bar", () => {
  it('US-QS-32 below lg without a host the title "Wunschliste" is the one h1, in the bar, and no brand is shown', async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (url) => {
        const path = new URL(String(url)).pathname;
        const body =
          path === "/wishes/candidates"
            ? EMPTY_LIST
            : path === "/wishes/bought"
              ? { bought: [], hint: { text: "-", nextAction: null } }
              : path === "/wishes/discarded"
                ? { discarded: [], hint: { text: "-", nextAction: null } }
                : { species: [] };
        return new Response(JSON.stringify(body), { status: 200 });
      }),
    );
    renderInTopBar(<WishlistPage api="http://api" token={async () => "tok"} />);
    await screen.findByRole("heading", { level: 1 });
    expectTitleInBar("Wunschliste");
  });
});

const NONE_BOUGHT = {
  bought: [],
  hint: {
    text: "Noch kein Wunsch ist als gekauft vermerkt.",
    nextAction: "Hast du einen Kandidaten gekauft, tippe bei ihm auf „Gekauft“.",
  },
};
const NONE_DISCARDED = {
  discarded: [],
  hint: {
    text: "Kein Wunsch ist verworfen.",
    nextAction: "Tippe bei einem Kandidaten auf „Verwerfen“, wenn du ihn nicht mehr willst.",
  },
};
const ONE_WISH = {
  ...EMPTY_LIST,
  candidates: [
    {
      id: "w1",
      name: "Calathea orbifolia",
      german: "Korbmarante",
      title: "Korbmarante (Calathea orbifolia)",
      zone: { id: "z3", name: "Fenster 3" },
      stock: 1,
      zoneText: "Fenster 3 — 1 Pflanze",
      difficulty: 2,
      reasoning: null,
      image: null,
      priority: { kind: "thinnest", text: "Die Zone mit den wenigsten Pflanzen (1)." },
    },
  ],
};

function stubWishlist(list: unknown) {
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url) => {
      const path = new URL(String(url)).pathname;
      const body =
        path === "/wishes/candidates"
          ? list
          : path === "/wishes/bought"
            ? NONE_BOUGHT
            : path === "/wishes/discarded"
              ? NONE_DISCARDED
              : { species: [] };
      return new Response(JSON.stringify(body), { status: 200 });
    }),
  );
}
const barOf = () => document.querySelector<HTMLElement>("[data-app-bar-slot]") as HTMLElement;

describe("US-WUN-03 · SG-HEAD-05 the bar of the wishlist carries '+' and 'Mehr'", () => {
  it("US-WUN-03 · SG-HEAD-05 the bar holds the '+' named 'Wunsch erfassen' and the menu 'Mehr'; the content holds no such button", async () => {
    stubWishlist(ONE_WISH);
    renderInTopBar(<WishlistPage api="http://api" token={async () => "tok"} />);
    await screen.findByRole("grid", { name: "Offene Kandidaten" });
    const bar = within(barOf());
    expect(bar.getByRole("button", { name: "Wunsch erfassen" })).toBeTruthy();
    expect(bar.getByRole("button", { name: "Mehr" })).toBeTruthy();
    expect(bar.getAllByRole("button")).toHaveLength(2);
    const content = within(screen.getByRole("main"));
    expect(content.queryByRole("button", { name: "Wunsch erfassen" })).toBeNull();
    expect(content.queryByRole("button", { name: /^(Gekauft|Verworfen)\b(?!:)/ })).toBeNull();
    expect(content.queryByRole("button", { name: "Mehr" })).toBeNull();
  });

  it("US-QS-32 · Q-109 'Gekauft (n)' and 'Verworfen (n)' stay in the menu while their lists are empty, and 'Gekauft' opens its page with what to do next (P-09)", async () => {
    stubWishlist(ONE_WISH);
    renderInTopBar(<WishlistPage api="http://api" token={async () => "tok"} />);
    await screen.findByRole("grid", { name: "Offene Kandidaten" });
    const more = within(barOf()).getByRole("button", { name: "Mehr" });
    await waitFor(() => expect((more as HTMLButtonElement).disabled).toBe(false));
    await userEvent.click(more);
    const menu = await screen.findByRole("menu", { name: "Mehr" });
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((i) => i.textContent),
    ).toEqual(["Gekauft (0)", "Verworfen (0)"]);
    await userEvent.click(within(menu).getByRole("menuitem", { name: "Gekauft (0)" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Gekauft" })).toBeTruthy();
    const line = screen.getByText(/Noch kein Wunsch ist als gekauft vermerkt\./);
    expect(line.textContent).toContain("tippe bei ihm auf „Gekauft“");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("US-QS-32 · Q-109 the menu entry 'Verworfen (n)' opens the page of the discarded wishes, empty as well", async () => {
    stubWishlist(ONE_WISH);
    renderInTopBar(<WishlistPage api="http://api" token={async () => "tok"} />);
    await screen.findByRole("grid", { name: "Offene Kandidaten" });
    const more = within(barOf()).getByRole("button", { name: "Mehr" });
    await waitFor(() => expect((more as HTMLButtonElement).disabled).toBe(false));
    await userEvent.click(more);
    await userEvent.click(await screen.findByRole("menuitem", { name: "Verworfen (0)" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Verworfen" })).toBeTruthy();
    expect(screen.getByText(/Kein Wunsch ist verworfen\./)).toBeTruthy();
  });

  it("US-WUN-03 · SG-HEAD-05 the '+' opens the form as a layer", async () => {
    stubWishlist(ONE_WISH);
    renderInTopBar(<WishlistPage api="http://api" token={async () => "tok"} />);
    await screen.findByRole("grid", { name: "Offene Kandidaten" });
    const plus = within(barOf()).getByRole("button", { name: "Wunsch erfassen" });
    await waitFor(() => expect((plus as HTMLButtonElement).disabled).toBe(false));
    await userEvent.click(plus);
    const layer = await screen.findByRole("dialog", { name: "Neuer Wunsch" });
    expect(within(layer).getByLabelText("Art suchen")).toBeTruthy();
  });

  it("US-WUN-03 · SG-HEAD-05 · SG-BTN-05 while the list loads the bar actions wait inactive, so a tap opens no layer that is not there", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(() => new Promise<Response>(() => undefined)),
    );
    renderInTopBar(<WishlistPage api="http://api" token={async () => "tok"} />);
    const plus = (await within(barOf()).findByRole("button", {
      name: "Wunsch erfassen",
    })) as HTMLButtonElement;
    expect(plus.disabled).toBe(true);
  });

  it("US-QS-32 · F-0165 · SG-STATE-01 · P-09 an empty list is the empty state alone with its one filled action; the bar holds 'Mehr' and no '+'", async () => {
    stubWishlist(EMPTY_LIST);
    renderInTopBar(<WishlistPage api="http://api" token={async () => "tok"} />);
    await screen.findByRole("heading", { name: "Noch keine Wünsche" });
    const content = within(screen.getByRole("main"));
    expect(content.getByText("Hier steht, welche Pflanze als nächste einzieht.")).toBeTruthy();
    expect(content.getAllByRole("button", { name: "Wunsch erfassen" })).toHaveLength(1);
    await waitFor(() =>
      expect(within(barOf()).queryByRole("button", { name: "Wunsch erfassen" })).toBeNull(),
    );
    expect(within(barOf()).getByRole("button", { name: "Mehr" })).toBeTruthy();
  });

  it("US-QS-32 · SG-HEAD-05 the '+' is the last item of the bar, after 'Mehr' (issue 3070)", async () => {
    stubWishlist(ONE_WISH);
    renderInTopBar(<WishlistPage api="http://api" token={async () => "tok"} />);
    await screen.findByRole("grid", { name: "Offene Kandidaten" });
    const names = within(barOf())
      .getAllByRole("button")
      .map((b) => b.getAttribute("aria-label") ?? b.textContent);
    expect(names).toEqual(["Mehr", "Wunsch erfassen"]);
  });
});

// Zone 2 has the fewest plants, zone 4 the fewest open wishes: the two rules of the form give different zones.
const ZONES = [
  { zoneId: "z2", name: "Zone 2", count: 0 },
  { zoneId: "z3", name: "Zone 3", count: 3 },
  { zoneId: "z4", name: "Zone 4", count: 2 },
];
const shortOf = (zoneNumber: number, open: number) => ({
  zoneId: `z${zoneNumber}`,
  zoneNumber,
  name: `Zone ${zoneNumber}`,
  open,
  text: "-",
});

/** Opens the form with the "+" of the bar and gives its zone menu. */
async function openByPlus() {
  renderInTopBar(<WishlistPage api="http://api" token={async () => "tok"} />);
  await screen.findByRole("grid", { name: "Offene Kandidaten" });
  const plus = within(barOf()).getByRole("button", { name: "Wunsch erfassen" });
  await waitFor(() => expect((plus as HTMLButtonElement).disabled).toBe(false));
  await userEvent.click(plus);
  const layer = await screen.findByRole("dialog", { name: "Neuer Wunsch" });
  return within(layer).getByLabelText("Ziel-Lichtzone (optional)") as HTMLSelectElement;
}

describe("US-QS-32 · F-0171 the zone the '+' starts the form with", () => {
  afterEach(() => localStorage.clear());

  it("US-QS-32 · F-0171 · Q-110 while the row 'Nachschub' stands, the '+' opens the form with the zone that has the fewest wishes, and the keeper can change it", async () => {
    localStorage.setItem("pflanzendex.wish.zone", "z3");
    stubWishlist({
      ...ONE_WISH,
      zones: ZONES,
      replenishment: { ...EMPTY_LIST.replenishment, zones: [shortOf(3, 1), shortOf(4, 0)] },
    });
    const zone = await openByPlus();
    expect(zone.value).toBe("z4");
    await userEvent.selectOptions(zone, "z2");
    expect(zone.value).toBe("z2");
  });

  it("US-QS-32 · F-0171 without a shortage the '+' opens the form with the zone of the last wish", async () => {
    localStorage.setItem("pflanzendex.wish.zone", "z3");
    stubWishlist({ ...ONE_WISH, zones: ZONES });
    expect((await openByPlus()).value).toBe("z3");
  });
});
