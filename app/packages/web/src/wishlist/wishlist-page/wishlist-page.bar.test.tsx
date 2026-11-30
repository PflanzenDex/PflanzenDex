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
    actions: { discover: false, suggestions: false },
    nextAction: null,
  },
};

describe("US-QS-32 · SG-HEAD-01 the wishlist on its own puts its title into the top bar", () => {
  it('US-QS-32 below md without a host the title "Wunschliste" is the one h1, in the bar, and the brand waits', async () => {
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
const EMPTY_WITH_NEXT = {
  ...EMPTY_LIST,
  hint: {
    text: "Keine offenen Kandidaten in der Wunschliste.",
    nextAction: "Erfasse einen Wunsch mit Ziel-Lichtzone.",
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
    await screen.findByRole("list", { name: "Offene Kandidaten" });
    const bar = within(barOf());
    expect(bar.getByRole("button", { name: "Wunsch erfassen" })).toBeTruthy();
    expect(bar.getByRole("button", { name: "Mehr" })).toBeTruthy();
    expect(bar.getAllByRole("button")).toHaveLength(2);
    const content = within(screen.getByRole("main"));
    expect(content.queryByRole("button", { name: "Wunsch erfassen" })).toBeNull();
    expect(content.queryByRole("button", { name: /^(Gekauft|Verworfen)\b(?!:)/ })).toBeNull();
    expect(content.queryByRole("button", { name: "Mehr" })).toBeNull();
  });

  it("US-WUN-03 · SG-HEAD-05 'Gekauft' and 'Verworfen' stay in the menu while their lists are empty, and each opens its layer with what to do next (P-09)", async () => {
    stubWishlist(ONE_WISH);
    renderInTopBar(<WishlistPage api="http://api" token={async () => "tok"} />);
    await screen.findByRole("list", { name: "Offene Kandidaten" });
    const more = within(barOf()).getByRole("button", { name: "Mehr" });
    await waitFor(() => expect((more as HTMLButtonElement).disabled).toBe(false));
    await userEvent.click(more);
    const menu = await screen.findByRole("menu", { name: "Mehr" });
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((i) => i.textContent),
    ).toEqual(["Gekauft", "Verworfen"]);
    await userEvent.click(within(menu).getByRole("menuitem", { name: "Gekauft" }));
    const bought = await screen.findByRole("dialog", { name: "Gekauft" });
    const line = within(bought).getByText(/Noch kein Wunsch ist als gekauft vermerkt\./);
    expect(line.textContent).toContain("tippe bei ihm auf „Gekauft“");
  });

  it("US-WUN-03 · SG-HEAD-05 the menu entry 'Verworfen' opens the layer of the discarded wishes, empty as well", async () => {
    stubWishlist(ONE_WISH);
    renderInTopBar(<WishlistPage api="http://api" token={async () => "tok"} />);
    await screen.findByRole("list", { name: "Offene Kandidaten" });
    await userEvent.click(within(barOf()).getByRole("button", { name: "Mehr" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Verworfen" }));
    const layer = await screen.findByRole("dialog", { name: "Verworfen" });
    expect(within(layer).getByText(/Kein Wunsch ist verworfen\./)).toBeTruthy();
  });

  it("US-WUN-03 · SG-HEAD-05 the '+' opens the form as a layer", async () => {
    stubWishlist(ONE_WISH);
    renderInTopBar(<WishlistPage api="http://api" token={async () => "tok"} />);
    await screen.findByRole("list", { name: "Offene Kandidaten" });
    const plus = within(barOf()).getByRole("button", { name: "Wunsch erfassen" });
    await waitFor(() => expect((plus as HTMLButtonElement).disabled).toBe(false));
    await userEvent.click(plus);
    const layer = await screen.findByRole("dialog", { name: "Neuer Wunsch" });
    expect(within(layer).getByLabelText("Name")).toBeTruthy();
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

  it("US-WUN-03 · P-09 an empty list names 'Wunsch erfassen' as its next action in its own text; no button of the content repeats it", async () => {
    stubWishlist(EMPTY_WITH_NEXT);
    renderInTopBar(<WishlistPage api="http://api" token={async () => "tok"} />);
    await screen.findByRole("heading", { name: "Keine offenen Kandidaten" });
    const content = within(screen.getByRole("main"));
    expect(content.getByText(/Erfasse einen Wunsch mit Ziel-Lichtzone\./).textContent).toContain(
      "„Wunsch erfassen“",
    );
    expect(content.queryByRole("button", { name: "Wunsch erfassen" })).toBeNull();
    expect(within(barOf()).getByRole("button", { name: "Wunsch erfassen" })).toBeTruthy();
  });
});
