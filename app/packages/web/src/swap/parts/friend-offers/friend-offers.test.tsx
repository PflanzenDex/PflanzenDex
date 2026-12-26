// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { plain } from "@/shared/testing/plain-text";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { FLAT_ROW, rowShape } from "../exchange-row/row-shape";
import { FriendOffers, friendOfferMeta } from "./friend-offers";
import { expectOneLoadingStatus } from "@/shared/ui/skeleton.loading-contract";
import table from "../../swap.de.json";
import { FriendOffersSkeleton } from "./friend-offers.skeleton";

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const token = async () => "tok";
const offer = (extra: Record<string, unknown> = {}) => ({
  ownerName: "Ben",
  offerId: "o1",
  specimenId: "s9",
  type: "cutting",
  mode: "swap",
  wish: "Ein Ableger",
  note: "Gut bewurzelt",
  offeredAt: "2026-10-08T10:00:00.000Z",
  photosShared: false,
  specimenName: "Aloe Ableger",
  speciesLatin: "Aloe vera",
  speciesGerman: "Echte Aloe",
  health: { treatmentOpen: false, lastTreated: { reason: "Wollläuse", doneAt: "2026-09-10" } },
  phase: "dormancy",
  lack: true,
  onWishlist: true,
  requested: false,
  ...extra,
});

function server(opts: { offers?: unknown[]; post?: () => Promise<Response> } = {}) {
  const state = { offers: opts.offers ?? [offer()] };
  const gets: string[] = [];
  const posts: { path: string; body: Record<string, unknown> }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const u = new URL(String(url));
      if (init?.method === "POST") {
        posts.push({ path: u.pathname, body: JSON.parse(String(init.body)) });
        if (opts.post) return opts.post();
        state.offers = state.offers.map((o) => ({ ...(o as object), requested: true }));
        return response(201, { swapId: "sw1" });
      }
      if (u.pathname === "/exchange/offers") {
        gets.push(u.search);
        return response(200, { offers: state.offers });
      }
      if (u.pathname === "/specimens")
        return response(200, {
          specimens: [
            { id: "m1", name: "Mein Haworthia", status: "plant" },
            { id: "m2", name: "Privat", status: "plant" },
            { id: "m3", name: "Alt", status: "archived" },
          ],
        });
      if (u.pathname === "/sharing")
        return response(200, { shared: [{ specimenId: "m1" }, { specimenId: "m3" }] });
      return response(404, {});
    }),
  );
  return { gets, posts };
}
const show = () =>
  render(
    <MemoryRouter>
      <FriendOffers api="http://api" token={token} />
    </MemoryRouter>,
  );

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const rowsOf = (list: HTMLElement) => Array.from(list.querySelectorAll("[data-object-row]"));
const title = (row: Element) => row.querySelector("[data-row-name]")?.textContent;
const meta = (row: Element) => plain(row.querySelector("[data-row-meta]")?.textContent);

describe("US-SOZ-09 offers of friends in the exchange", () => {
  it("US-QS-32 · #2050 an offer is a flat row: the species, one line with the giver, the kind, the mode and the one reason, and nothing else", async () => {
    server();
    show();
    const list = await screen.findByRole("grid", { name: "Angebote von Freunden" });
    const [row] = rowsOf(list) as HTMLElement[];
    expect(rowShape(row as Element)).toEqual(FLAT_ROW);
    expect(title(row as Element)).toBe("Echte Aloe");
    // The scientific name leads the meta line, in italics, under the German title (SG-TYPE-08, issue 2175).
    expect(meta(row as Element)).toBe(
      "Aloe vera · Ben · Steckling · Tauschen · Auf deiner Wunschliste",
    );
    expect(within(list).getByText("Aloe vera").tagName).toBe("I");
    // Wish, note, health and phase are on the page of the offer, not in the list.
    for (const text of ["Wunsch:", "Hinweis:", "Zuletzt behandelt", "Ruhephase"])
      expect(list.textContent).not.toContain(text);
    expect(within(list).getAllByRole("link")).toHaveLength(1);
    expect(within(list).getByRole("link").getAttribute("href")).toBe(
      "/friends/exchange/friend-offers/o1",
    );
  });

  it("US-QS-32 · #2050 'Auf deiner Wunschliste' implies 'Fehlt dir': only one reason stands in the line", () => {
    const base = offer() as never;
    expect(friendOfferMeta({ ...(base as object), lack: true, onWishlist: true } as never)).toBe(
      "Ben · Steckling · Tauschen · Auf deiner Wunschliste",
    );
    expect(friendOfferMeta({ ...(base as object), lack: true, onWishlist: false } as never)).toBe(
      "Ben · Steckling · Tauschen · Fehlt dir",
    );
    expect(friendOfferMeta({ ...(base as object), lack: false, onWishlist: false } as never)).toBe(
      "Ben · Steckling · Tauschen",
    );
  });

  it("an unknown species is called unknown, not 'lacking' (P-08)", async () => {
    server({
      offers: [offer({ speciesLatin: null, speciesGerman: null, lack: null, onWishlist: false })],
    });
    show();
    const list = await screen.findByRole("grid", { name: "Angebote von Freunden" });
    expect(title(rowsOf(list)[0] as Element)).toBe("Art unbekannt");
    expect(list.textContent).not.toContain("Fehlt dir");
  });

  it("US-QS-32 · SG-BTN-01 F-0270 · the list has no button at all: the offer opens its page, the request starts there", async () => {
    server({ offers: [offer(), offer({ offerId: "o2", requested: true })] });
    show();
    const list = await screen.findByRole("grid", { name: "Angebote von Freunden" });
    expect(within(list).queryAllByRole("button")).toEqual([]);
  });

  it("an offer I requested shows 'Angefragt' as the one trailing element of its row", async () => {
    server({ offers: [offer({ requested: true })] });
    show();
    const list = await screen.findByRole("grid", { name: "Angebote von Freunden" });
    const [row] = rowsOf(list) as HTMLElement[];
    expect(within(row as HTMLElement).getByText("Angefragt")).toBeTruthy();
    expect(rowShape(row as Element)).toEqual(FLAT_ROW);
  });

  it("without offers it says what to do next (P-09)", async () => {
    server({ offers: [] });
    show();
    expect(await screen.findByText(/Deine Freunde bieten gerade nichts an\./)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Freund hinzufügen" }).getAttribute("href")).toBe(
      "/friends?sheet=add",
    );
  });

  it("the filters ask the server: type and 'you lack it'", async () => {
    const { gets } = server();
    show();
    await screen.findByRole("grid", { name: "Angebote von Freunden" });
    await userEvent.selectOptions(screen.getByLabelText("Angebotsform"), "plant");
    await vi.waitFor(() => expect(gets.at(-1)).toContain("type=plant"));
    await userEvent.click(screen.getByLabelText("Nur was dir fehlt"));
    await vi.waitFor(() => expect(gets.at(-1)).toContain("lack=true"));
  });
});

describe("US-QS-32 #2004 · F-0054 the kind of an offer is named 'Angebotsform' in the filter", () => {
  it("the label is visible, the first option is 'Alles' and no option contains the word 'Art'", async () => {
    server();
    show();
    await screen.findByRole("grid", { name: "Angebote von Freunden" });
    const select = screen.getByLabelText("Angebotsform");
    const label = select.closest("label") as HTMLElement;
    expect(label.className.split(/\s+/)).not.toContain("sr-only");
    const options = within(select)
      .getAllByRole("option")
      .map((o) => o.textContent ?? "");
    expect(options[0]).toBe("Alles");
    expect(options.slice(1).sort()).toEqual(["Ableger", "Pflanze", "Steckling"]);
    for (const o of options) expect(o).not.toMatch(/\bArt\b/);
  });
});

describe("US-QS-32 the box 'Nur was dir fehlt' stands on the line of the select of the kind", () => {
  it("US-QS-32 the row of the filters levels the bottoms of the select and the box", async () => {
    server();
    show();
    await screen.findByRole("grid", { name: "Angebote von Freunden" });
    const row = screen.getByLabelText("Angebotsform").closest("label")?.parentElement;
    expect(row?.className.split(" ")).toContain("items-end");
  });
});

describe("US-QS-14 issue 1697 · the offers of friends show their shaped skeleton once", () => {
  it("US-QS-14 issue 1697 · a slow load shows one status with the loading text, and nothing before the delay", () =>
    expectOneLoadingStatus(
      <FriendOffersSkeleton label={table["friends.loading"]} />,
      table["friends.loading"],
    ));
});

describe("US-QS-15 SG-TYPE-05 the line 'friend · type · mode · reason' of an offer breaks only between its parts (issue 2640)", () => {
  it("US-QS-15 at 360 px the friend, the type, the mode and the reason are one part each, and the text of the line is the same", async () => {
    setViewportWidth(360);
    server();
    show();
    const list = await screen.findByRole("grid", { name: "Angebote von Freunden" });
    const parts = Array.from(list.querySelectorAll<HTMLElement>("[data-meta-part]"));
    expect(parts.map((p) => plain(p.textContent))).toEqual([
      "Aloe vera ·",
      "Ben ·",
      "Steckling ·",
      "Tauschen ·",
      "Auf deiner Wunschliste",
    ]);
    for (const part of parts)
      expect(part.className.split(" ")).toEqual(
        expect.arrayContaining(["inline-block", "max-w-full", "align-top"]),
      );
    expect(plain(parts[0]?.parentElement?.textContent)).toBe(
      "Aloe vera · Ben · Steckling · Tauschen · Auf deiner Wunschliste",
    );
  });
});
