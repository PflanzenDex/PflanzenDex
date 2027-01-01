// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider } from "@tanstack/react-query";
import {
  BrowserRouter,
  Link,
  MemoryRouter,
  Route,
  Routes,
  useLocation,
  useNavigationType,
} from "react-router";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { drainOutbox } from "@/shared/testing/test-setup/drain-outbox";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { filledIn, hasOwnBorder, isPlain, isTinted } from "@/shared/ui/button.roles";
import type { SharedSpecimen } from "@pflanzendex/core";
import { createQueryClient } from "../../../shared/data";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { collectionTitle, FriendCollectionPage } from "./friend-collection";
import { FriendEquipmentPage } from "./friend-equipment/friend-equipment.page";
import { sharedFieldsText } from "../../parts/shared-fields/shared-fields";
import { hasErrorMark } from "@/shared/testing/refusal-mark";

/**
 * The word of each whitelisted field the friend's collection rows show (QG-D2, P-05). A new field in `SharedSpecimen`
 * fails the type check here until it is decided: the repot day stays out, the rows do not show it (it reaches friends as
 * the feed event "Eingetopft", US-SOZ-05); the species id is no word, it is the address the row opens (US-QS-32).
 */
const COLLECTION_WORDS: Record<
  Exclude<keyof SharedSpecimen, "id" | "photoShared" | "photo" | "repottedAt" | "speciesId">,
  string
> = {
  speciesLatin: "Art",
  speciesGerman: "Art",
  name: "Name",
  caughtAt: "Fangdatum",
  isCutting: "Steckling",
  variegationEvents: "Panaschierungs-Ereignisse",
};

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const token = async () => "tok";
const card = (extra: Record<string, unknown> = {}) => ({
  speciesId: "sp-zebra",
  speciesLatin: "Haworthia fasciata",
  speciesGerman: "Zebra-Haworthie",
  specimens: 2,
  cuttings: 1,
  firstCaught: "2026-05-01",
  iHave: true,
  photo: null,
  imageUrl: null,
  ...extra,
});
const CARDS = [
  card(),
  card({
    speciesId: "sp-aloe",
    speciesLatin: "Aloe vera",
    speciesGerman: null,
    specimens: 1,
    cuttings: 0,
    firstCaught: null,
    iHave: false,
  }),
  card({
    speciesId: null,
    speciesLatin: null,
    speciesGerman: null,
    specimens: 1,
    cuttings: 0,
    iHave: null,
  }),
];

/** The text of an element with the no-break space before the dot of a meta line read as a space (`metaParts`). */
const plain = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\u00a0/g, " ");

const NO_DEVICES = { friend: { name: "Anna" }, devices: [] };
const friendOf = (id: string, name: string) => ({
  id,
  name,
  since: "2026-01-01",
  sharedSpecies: null,
});
/** My side of a swap with Anna: open unless `status` says otherwise. */
const swapWith = (title: string | null, extra: Record<string, unknown> = {}) => ({
  swapId: `s-${title}`,
  role: "giver",
  otherName: "Anna",
  speciesLatin: null,
  speciesGerman: title,
  status: "requested",
  ...extra,
});

function show(body: unknown, status = 200, devices: unknown = NO_DEVICES, path = "/") {
  const fetchFn = vi.fn<typeof fetch>(async (url) =>
    String(url).includes("/equipment/friends/") ? response(200, devices) : response(status, body),
  );
  vi.stubGlobal("fetch", fetchFn);
  render(
    <MemoryRouter initialEntries={[path]}>
      <FriendCollectionPage api="http://api" token={token} friendId="f1" />
    </MemoryRouter>,
  );
  return fetchFn;
}

/** The page of a friend's devices at its own address (US-EQU-12, US-QS-32). */
function showDevices(devices: unknown) {
  const fetchFn = vi.fn<typeof fetch>(async () => response(200, devices));
  vi.stubGlobal("fetch", fetchFn);
  render(
    <MemoryRouter initialEntries={["/friends/f1/devices"]}>
      <FriendEquipmentPage api="http://api" token={token} friendId="f1" />
    </MemoryRouter>,
  );
  return fetchFn;
}

afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
  setViewportWidth(360);
  // The offline ending leaves its write in the buffer; signed out, the buffer drops it and sends nothing (US-QS-10).
  await drainOutbox();
});

describe("US-QS-32 F-0265 F-0256 the line is the one shared-fields text of the friends area (QG-D2, P-05)", () => {
  it("US-QS-32 F-0265 the line of the collection tells the fields of sharedFieldsText, the source of help and bulk question too", () => {
    const line = sharedFieldsText();
    for (const word of Object.values(COLLECTION_WORDS)) expect(line).toContain(word);
    expect(line).not.toMatch(/Anzahl|Standort|Messwert|Behandlung|Preis|Wertung|Vergleich/);
  });
});

describe("US-SOZ-07 a friend's shared collection", () => {
  it("US-SOZ-07 US-QS-32 a species is one flat row: German name as title, scientific name in italics and the counts and the date on the meta line (P-08)", async () => {
    const fetchFn = show({ friend: { name: "Anna" }, cards: CARDS });
    const list = await screen.findByRole("grid", { name: "Sammlung von Anna" });
    expect(String(fetchFn.mock.calls[0]?.[0])).toBe("http://api/friends/f1/collection");
    const [zebra, aloe, unknown] = within(list).getAllByRole("row");
    // A German name leads, upright; the scientific name opens the meta line in italics (SG-TYPE-08, Q-76).
    expect(zebra?.querySelector("[data-row-name]")?.textContent).toBe("Zebra-Haworthie");
    expect(zebra?.querySelector("i")?.textContent).toBe("Haworthia fasciata");
    expect(plain(zebra)).toContain("Haworthia fasciata · 1 Pflanze, 1 Steckling · seit 01.05.2026");
    // No German name: the scientific name is the title, in italics, once; no cutting, no "Steckling" part; no date, no guess.
    expect(aloe?.querySelector("[data-row-name] i")?.textContent).toBe("Aloe vera");
    expect(plain(aloe)).toContain("1 Pflanze · Fangdatum unbekannt");
    expect(aloe?.textContent).not.toContain("Steckling");
    expect(unknown?.querySelector("[data-row-name]")?.textContent).toBe("Art unbekannt");
    for (const old of [/Gefangen/, /davon/, /Du hast sie/])
      expect(list.textContent).not.toMatch(old);
  });

  it("US-SOZ-07 US-QS-32 the counts say the plants and the cuttings apart: 3 plants, 2 cuttings; only cuttings; none is invented", async () => {
    const rows = [
      card({ speciesLatin: "Art a", speciesGerman: null, specimens: 5, cuttings: 2 }),
      card({ speciesLatin: "Art b", speciesGerman: null, specimens: 2, cuttings: 2 }),
      card({ speciesLatin: "Art c", speciesGerman: null, specimens: 3, cuttings: 0 }),
      card({ speciesLatin: "Art d", speciesGerman: null, specimens: 2, cuttings: 1 }),
    ];
    show({ friend: { name: "Anna" }, cards: rows });
    const list = await screen.findByRole("grid", { name: "Sammlung von Anna" });
    const lines = within(list)
      .getAllByRole("row")
      .map((li) => plain(li));
    expect(lines[0]).toContain("3 Pflanzen, 2 Stecklinge · seit 01.05.2026");
    expect(lines[1]).toContain("2 Stecklinge · seit 01.05.2026");
    expect(lines[2]).toContain("3 Pflanzen · seit 01.05.2026");
    expect(lines[3]).toContain("1 Pflanze, 1 Steckling · seit 01.05.2026");
  });

  it("US-SOZ-07 US-QS-32 SG-TOUCH-02 the whole row is one link to the species page of the collection; a species without page is no link (P-08)", async () => {
    show({ friend: { name: "Anna" }, cards: CARDS });
    const list = await screen.findByRole("grid", { name: "Sammlung von Anna" });
    const [zebra, aloe, unknown] = within(list).getAllByRole("row");
    const zebraLink = within(zebra as HTMLElement).getByRole("link");
    expect(zebraLink.getAttribute("href")).toBe("/collection/species/sp-zebra");
    // The row's name is its visible content in its visible order: title, meta, trailing (WCAG 2.5.3).
    expect(zebraLink.textContent).toContain("Zebra-Haworthie");
    expect(zebraLink.textContent).toContain("seit 01.05.2026");
    expect(zebraLink.textContent).toContain("Hast du");
    expect(
      within(aloe as HTMLElement)
        .getByRole("link")
        .getAttribute("href"),
    ).toBe("/collection/species/sp-aloe");
    expect(within(unknown as HTMLElement).queryByRole("link")).toBeNull();
    expect(within(unknown as HTMLElement).queryByRole("button")).toBeNull();
  });

  it("US-SOZ-07 US-QS-32 SG-LIST-03 SG-COLOR-04 a row has one trailing element: a neutral 'Hast du', the wish action, or 'Vergleich unbekannt'", async () => {
    show({ friend: { name: "Anna" }, cards: CARDS });
    const list = await screen.findByRole("grid", { name: "Sammlung von Anna" });
    const [zebra, aloe, unknown] = within(list).getAllByRole("row");
    // I have it: the neutral badge, no button; open states are neutral, neither amber nor primary.
    const have = within(zebra as HTMLElement).getByText("Hast du", { exact: true });
    expect(have.className).toContain("bg-secondary");
    expect(have.className).not.toContain("bg-warning");
    expect(have.className).not.toContain("bg-primary");
    expect(within(zebra as HTMLElement).queryByRole("button")).toBeNull();
    // I lack it: no badge, one action beside the row, outside its link (a button cannot sit in a link).
    expect(within(aloe as HTMLElement).queryByText("Hast du")).toBeNull();
    expect(within(aloe as HTMLElement).queryByText(/Du hast sie nicht/)).toBeNull();
    const wish = within(aloe as HTMLElement).getByRole("button", {
      name: "Wunsch erfassen: Aloe vera",
    });
    expect(wish.textContent).toBe("Wunsch erfassen");
    expect(
      within(aloe as HTMLElement)
        .getByRole("link")
        .contains(wish),
    ).toBe(false);
    expect(within(aloe as HTMLElement).getAllByRole("button")).toHaveLength(1);
    // The comparison is unknown: said in words, outlined (P-08).
    const unsure = within(unknown as HTMLElement).getByText("Vergleich unbekannt");
    expect(unsure.className).toContain("bg-card");
  });

  it("US-SOZ-07 US-QS-32 SG-PHOTO-03 the thumbnail is the friend's photo where one is shared, else the catalog picture, else the drawn placeholder (Q-89)", async () => {
    URL.createObjectURL = vi.fn(() => "blob:friend-photo");
    const rows = [
      card({
        speciesLatin: "Art a",
        speciesGerman: null,
        photo: { specimenId: "s9", version: "ver1" },
        imageUrl: "https://upload.example/a.jpg",
      }),
      card({
        speciesLatin: "Art b",
        speciesGerman: null,
        imageUrl: "https://upload.example/b.jpg",
      }),
      card({ speciesLatin: "Art c", speciesGerman: null }),
    ];
    const fetchFn = vi.fn<typeof fetch>(async (url) => {
      const { pathname } = new URL(String(url));
      if (pathname === "/friends/f1/collection")
        return response(200, { friend: { name: "Anna" }, cards: rows });
      if (pathname.includes("/equipment/friends/")) return response(200, NO_DEVICES);
      return {
        ok: true,
        status: 200,
        blob: async () => new Blob([new Uint8Array([1])]),
      } as Response;
    });
    vi.stubGlobal("fetch", fetchFn);
    const { container } = render(
      <MemoryRouter>
        <FriendCollectionPage api="http://api" token={token} friendId="f1" />
      </MemoryRouter>,
    );
    const list = await screen.findByRole("grid", { name: "Sammlung von Anna" });
    const [a, b, c] = within(list).getAllByRole("row");
    await waitFor(() =>
      expect(a?.querySelector("img")?.getAttribute("src")).toBe("blob:friend-photo"),
    );
    expect(b?.querySelector("img")?.getAttribute("src")).toBe("https://upload.example/b.jpg");
    expect(c?.querySelector("img")).toBeNull();
    expect(c?.querySelector('[class~="size-[56px]"] svg')).not.toBeNull();
    // The photo is asked at the friend's address with the version, as a thumbnail; the catalog picture is no request of ours.
    const photoCalls = fetchFn.mock.calls.filter(([url]) => String(url).includes("/photo"));
    expect(photoCalls).toHaveLength(1);
    expect(String(photoCalls[0]?.[0])).toBe(
      "http://api/friends/f1/shared/s9/photo?v=ver1&size=thumb",
    );
    // A thumbnail in a row carries no credit (SG-PHOTO-02).
    expect(container.textContent).not.toMatch(/Wikipedia|Foto:/);
  });

  it("US-SOZ-07 US-QS-32 an answer kept offline before the new fields existed still shows its rows: no photo, no picture, no link", async () => {
    const old = { ...card(), speciesId: undefined, photo: undefined, imageUrl: undefined };
    show({ friend: { name: "Anna" }, cards: [old] });
    const list = await screen.findByRole("grid", { name: "Sammlung von Anna" });
    const row = within(list).getByRole("row");
    expect(row.querySelector("img")).toBeNull();
    expect(within(row).queryByRole("link")).toBeNull();
    expect(row.textContent).toContain("Zebra-Haworthie");
  });

  it("US-SOZ-07 · US-QS-20 the heading names the friend in the genitive, the cards are one scrolling list", async () => {
    // The list of a page scrolls at every width (US-QS-15, SG-LIST-01): every card, no pages, also from 1024 px.
    setViewportWidth(1024);
    const many = Array.from({ length: 20 }, (_, n) => card({ speciesLatin: `Art ${n}` }));
    show({ friend: { name: "Clara" }, cards: many });
    expect(await screen.findByRole("heading", { level: 1, name: "Claras Sammlung" })).toBeTruthy();
    const list = await screen.findByRole("grid", { name: "Sammlung von Clara" });
    expect(within(list).getAllByRole("row")).toHaveLength(20);
    expect(screen.queryByText(/^Seite \d+ von \d+$/)).toBeNull();
    expect(collectionTitle("Lars")).toBe("Lars' Sammlung");
    expect(collectionTitle(null)).toBe("Sammlung eines Freundes");
  });

  it("US-SOZ-07 · US-QS-32 the filters 'Fehlen dir' and 'Hast du auch' narrow the cards", async () => {
    show({ friend: { name: "Anna" }, cards: CARDS });
    await screen.findByRole("grid", { name: "Sammlung von Anna" });
    await userEvent.click(screen.getByRole("button", { name: "Fehlen dir" }));
    const lack = within(screen.getByRole("grid", { name: "Sammlung von Anna" })).getAllByRole(
      "row",
    );
    expect(lack).toHaveLength(1);
    expect(lack[0]?.textContent).toContain("Aloe vera");
    await userEvent.click(screen.getByRole("button", { name: "Hast du auch" }));
    const both = within(screen.getByRole("grid", { name: "Sammlung von Anna" })).getAllByRole(
      "row",
    );
    expect(both).toHaveLength(1);
    expect(both[0]?.textContent).toContain("Haworthia fasciata");
    await userEvent.click(screen.getByRole("button", { name: "Alle" }));
    expect(
      within(screen.getByRole("grid", { name: "Sammlung von Anna" })).getAllByRole("row"),
    ).toHaveLength(3);
  });

  it("US-SOZ-07 a filter without result and a friend who shares nothing say what to do next (P-09)", async () => {
    show({ friend: { name: "Anna" }, cards: [card()] });
    await screen.findByRole("grid", { name: "Sammlung von Anna" });
    await userEvent.click(screen.getByRole("button", { name: "Fehlen dir" }));
    expect(screen.getByText(/Du hast schon alle Arten/)).toBeTruthy();
    expect(screen.getByText(/Wähle „Alle“/)).toBeTruthy();
    cleanup();
    show({ friend: { name: "Anna" }, cards: [] });
    expect(await screen.findByText(/Anna teilt noch nichts\./)).toBeTruthy();
    // The one step: the sharing page of the friends area (US-QS-32, SG-STATE-01).
    expect(screen.getByRole("link", { name: "Selbst etwas teilen" }).getAttribute("href")).toBe(
      "/friends/sharing",
    );
    expect(screen.queryByRole("list", { name: /Sammlung von/ })).toBeNull();
    // A friend who shares nothing gets no line about what is shared (US-QS-32, F-0265): only "Anna teilt noch nichts."
    expect(document.body.textContent).not.toContain("Art, Name, Fangdatum");
  });

  it("US-QS-32 F-0265 the line names the friend and only the fields the friend shares, with no word about rating or comparison", async () => {
    show({ friend: { name: "Anna" }, cards: [card()] });
    await screen.findByRole("grid", { name: "Sammlung von Anna" });
    expect(screen.getByText(`Anna teilt ${sharedFieldsText()}.`)).toBeTruthy();
    expect(document.body.textContent).not.toContain("Geteilt:");
    expect(document.body.textContent).not.toMatch(/Wertung|Vergleich(?! unbekannt)/);
  });

  it("US-QS-32 F-0265 a long display name stays in the line and wraps with it; the line is no heading and the title names the friend once", async () => {
    const name = "Maximiliane-Friederike von Hohenzollern";
    show({ friend: { name }, cards: [card()] });
    await screen.findByRole("grid", { name: `Sammlung von ${name}` });
    const line = screen.getByText(`${name} teilt ${sharedFieldsText()}.`);
    expect(line.tagName).toBe("P");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(collectionTitle(name));
  });

  it("US-SOZ-07 facts only: no rank, no score, no comparison between friends; the way back is offered", async () => {
    show({ friend: { name: null }, cards: CARDS });
    await screen.findByRole("grid", { name: "Sammlung von Name unbekannt" });
    // One line naming the friend and only what the friend shares (US-QS-32, F-0265); no rank, no comparison.
    expect(screen.getByText(`Name unbekannt teilt ${sharedFieldsText()}.`)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Zurück zu Freunde" }).getAttribute("href")).toBe(
      "/friends",
    );
    expect(document.body.textContent).not.toMatch(/Platz|Rang|Punkte/);
  });

  it("US-SOZ-07 a friend that is none answers with the error text and a retry, not an empty page (P-10)", async () => {
    show({ error: { code: "friend.not_found", text: "x" } }, 404);
    expect(await screen.findByRole("alert")).toBeTruthy();
  });

  it("US-SOZ-07 a species I lack can go to the wishlist; a duplicate says so (P-09, P-10)", async () => {
    const fetchFn = vi.fn<typeof fetch>(async (_u, init) =>
      init?.method === "POST"
        ? JSON.parse(String(init.body)).name === "Aloe vera"
          ? response(201, { wish: {} })
          : response(409, { error: { code: "wish.name_taken", text: "x" } })
        : String(_u).includes("/equipment/friends/")
          ? response(200, NO_DEVICES)
          : response(200, { friend: { name: "Anna" }, cards: CARDS }),
    );
    vi.stubGlobal("fetch", fetchFn);
    render(
      <MemoryRouter>
        <FriendCollectionPage api="http://api" token={token} friendId="f1" />
      </MemoryRouter>,
    );
    await userEvent.click(
      await screen.findByRole("button", { name: "Wunsch erfassen: Aloe vera" }),
    );
    const added = await screen.findByText(/steht jetzt auf deiner Wunschliste/);
    expect(added.textContent).toBe("Aloe vera steht jetzt auf deiner Wunschliste.");
    expect(added.querySelector("i")?.textContent).toBe("Aloe vera");
    expect(
      screen.queryByRole("button", { name: /Wunsch erfassen: Haworthia fasciata/ }),
    ).toBeNull();
    const post = fetchFn.mock.calls.find(([, i]) => i?.method === "POST");
    expect(String(post?.[0])).toBe("http://api/wishes");
  });

  it("US-SOZ-07 · US-QS-32 · SG-STATE-03 a refused wish is the error card with its mark (P-10)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (_u, init) =>
        init?.method === "POST"
          ? response(409, { error: { code: "wish.name_taken", text: "x" } })
          : String(_u).includes("/equipment/friends/")
            ? response(200, NO_DEVICES)
            : response(200, { friend: { name: "Anna" }, cards: CARDS }),
      ),
    );
    render(
      <MemoryRouter>
        <FriendCollectionPage api="http://api" token={token} friendId="f1" />
      </MemoryRouter>,
    );
    await userEvent.click(
      await screen.findByRole("button", { name: "Wunsch erfassen: Aloe vera" }),
    );
    expect(hasErrorMark(await screen.findByRole("alert"))).toBe(true);
  });

  it("US-EQU-12 shows the devices a friend shares with type, model, light level and the note, and nothing else", async () => {
    const fetchFn = showDevices({
      friend: { name: "Anna" },
      devices: [
        {
          id: "d1",
          type: "Lamp",
          name: "Lampe Alpha",
          model: "GL-9",
          luxCeiling: 15000,
          note: "sehr hell",
        },
        {
          id: "d2",
          type: "Timer",
          name: "Zeitschaltuhr",
          model: null,
          luxCeiling: null,
          note: null,
        },
      ],
    });
    const list = await screen.findByRole("grid", { name: "Geräte von Anna" });
    expect(fetchFn.mock.calls.some(([u]) => String(u) === "http://api/equipment/friends/f1")).toBe(
      true,
    );
    const [lamp, timer] = within(list).getAllByRole("row");
    expect(lamp?.textContent).toContain("Lampe Alpha");
    expect(lamp?.textContent).toContain("GL-9");
    expect(lamp?.textContent).toMatch(/bis 15\.000\u00a0lx/);
    expect(lamp?.textContent).toContain("sehr hell");
    expect(lamp?.textContent).not.toMatch(/Preis|Kaufdatum|Seriennummer/);
    expect(timer?.textContent).toContain("Modell");
    expect(timer?.textContent).toContain("unbekannt");
  });

  it("US-QS-32 the light level of a friend's lamp keeps number and unit together, and its facts stack in a narrow box (F-0367)", async () => {
    showDevices({
      friend: { name: "Anna" },
      devices: [
        {
          id: "d1",
          type: "Lamp",
          name: "Lampe Alpha",
          model: "GL-9",
          luxCeiling: 5000,
          note: null,
        },
      ],
    });
    const list = await screen.findByRole("grid", { name: "Geräte von Anna" });
    const [lamp] = within(list).getAllByRole("row");
    expect(lamp?.textContent).toContain("bis 5.000\u00a0lx");
    const facts = lamp?.querySelector("dl");
    expect(facts?.className.split(" ")).toContain("grid-cols-1");
    expect(facts?.className).toContain("@min-[12rem]:grid-cols-[auto_minmax(0,1fr)]");
    // The box that the container query measures is the one of the layout part around the facts (US-QS-15).
    expect(facts?.parentElement?.className.split(" ")).toContain("@container");
  });

  it("US-EQU-12 a friend who shares no device says what to do next (P-09)", async () => {
    showDevices(NO_DEVICES);
    expect(await screen.findByText(/Anna teilt keine Geräte\./)).toBeTruthy();
  });

  it("US-QS-32 the devices of a friend are a page: its h1 is the only heading 'Geräte von …' and its chevron goes back to the collection (issue 1981, HIG)", async () => {
    showDevices(NO_DEVICES);
    await screen.findByText(/Anna teilt keine Geräte\./);
    expect(screen.getAllByRole("heading", { name: "Geräte von Anna" })).toHaveLength(1);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(
      screen.getByRole("link", { name: "Zurück zu Annas Sammlung" }).getAttribute("href"),
    ).toBe("/friends/f1");
  });

  it("US-QS-20 · US-QS-32 the devices open from the link 'Geräte' to their own page, not stacked below the cards", async () => {
    show({ friend: { name: "Anna" }, cards: CARDS });
    await screen.findByRole("grid", { name: "Sammlung von Anna" });
    expect(screen.queryByText(/Anna teilt keine Geräte\./)).toBeNull();
    expect(screen.getByRole("link", { name: "Geräte" }).getAttribute("href")).toBe(
      "/friends/f1/devices",
    );
    expect(screen.queryByRole("button", { name: "Geräte" })).toBeNull();
  });
});

describe("US-SOZ-07 two plants of one unknown species caught on one day keep apart (issue 3444)", () => {
  // A spied console must not leak into the next test, even when this one fails.
  afterEach(() => vi.restoreAllMocks());

  /** Two plants without a scientific name, the same German name and the same day: the counts and "Hast du" tell them apart. */
  const TWINS = [
    card({
      speciesId: null,
      speciesLatin: null,
      speciesGerman: "Sämling",
      specimens: 1,
      cuttings: 0,
      firstCaught: "2026-05-01",
      iHave: true,
    }),
    card({
      speciesId: null,
      speciesLatin: null,
      speciesGerman: "Sämling",
      specimens: 3,
      cuttings: 1,
      firstCaught: "2026-05-01",
      iHave: false,
    }),
  ];

  it("US-SOZ-07 both plants show with their own counts; a filter change keeps each row with its plant and logs no duplicate key", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    // React reports two children with one key on the console; the list must never do that (US-SOZ-07).
    const keyErrors = () =>
      error.mock.calls.filter(([message]) => String(message).includes("same key"));
    show({ friend: { name: "Anna" }, cards: TWINS });
    const list = await screen.findByRole("grid", { name: "Sammlung von Anna" });
    const [have, lack] = within(list).getAllByRole("row");
    expect(plain(have)).toContain("Hast du");
    expect(plain(have)).toContain("1 Pflanze · seit 01.05.2026");
    expect(plain(lack)).toContain("2 Pflanzen, 1 Steckling · seit 01.05.2026");
    expect(keyErrors()).toEqual([]);
    // Fehlen dir: the plant I lack stays, as the same row element, with its own counts.
    await userEvent.click(screen.getByRole("button", { name: "Fehlen dir" }));
    const lackOnly = within(screen.getByRole("grid", { name: "Sammlung von Anna" })).getAllByRole(
      "row",
    );
    expect(lackOnly).toHaveLength(1);
    expect(lackOnly[0]).toBe(lack);
    expect(plain(lackOnly[0])).toContain("2 Pflanzen, 1 Steckling");
    // Alle: both rows again, in list order, each with its own counts and the element it had.
    await userEvent.click(screen.getByRole("button", { name: "Alle" }));
    const all = within(screen.getByRole("grid", { name: "Sammlung von Anna" })).getAllByRole("row");
    expect(all).toHaveLength(2);
    expect(plain(all[0])).toContain("1 Pflanze · seit 01.05.2026");
    expect(all[1]).toBe(lack);
    expect(plain(all[1])).toContain("2 Pflanzen, 1 Steckling");
    expect(keyErrors()).toEqual([]);
  });
});

describe("US-QS-14 · US-QS-15 a friend's collection is a sub-page with one page header", () => {
  it("US-QS-14 has exactly one h1 while the collection loads, and its back control is the page header's", async () => {
    show({ friend: { name: "Anna" }, cards: CARDS });
    expect(screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent)).toEqual([
      "Sammlung eines Freundes",
    ]);
    expect(screen.getByRole("link", { name: "Zurück zu Freunde" }).getAttribute("href")).toBe(
      "/friends",
    );
    await screen.findByRole("grid", { name: "Sammlung von Anna" });
    expect(screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent)).toEqual([
      "Annas Sammlung",
    ]);
  });

  it("US-QS-15 the header with its back control stays while the friend's collection fails (P-10)", async () => {
    show({ error: { code: "friend.not_found", text: "x" } }, 404);
    await screen.findByRole("alert");
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Zurück zu Freunde" })).toBeTruthy();
  });

  it("US-QS-15 the frame is one screen, so at a large text size only the content region scrolls (DS-61)", () => {
    show({ friend: { name: "Anna" }, cards: CARDS });
    expect(document.querySelector("[data-scroll-region]")).toBeNull();
  });
});

describe("US-QS-32 · SG-SHEET-05 ending a friendship is in the menu of the friend's collection and asks in an alert (US-SOZ-03, issue 2009)", () => {
  beforeAll(() => {
    Element.prototype.setPointerCapture ??= () => undefined;
    Element.prototype.releasePointerCapture ??= () => undefined;
  });
  // A test that stubs the network state must not leak it into the next test, even when it fails.
  afterEach(() => vi.restoreAllMocks());

  /**
   * A fake server: the collection and the devices read, the friends and my swaps read (the open swaps the end cancels,
   * F-0261), and the end of the friendship answers `endStatus`. `swapsStatus` other than 200 refuses the read of the swaps.
   */
  function endServer(
    endStatus = 200,
    options: { swaps?: unknown[]; friends?: unknown[]; swapsStatus?: number } = {},
  ) {
    const calls: { path: string; method: string }[] = [];
    const fetchFn = vi.fn<typeof fetch>(async (url, init) => {
      const path = new URL(String(url)).pathname;
      calls.push({ path, method: init?.method ?? "GET" });
      if (init?.method === "POST" && path === "/friends/f1/end")
        return endStatus === 200
          ? response(200, { status: "ended" })
          : response(endStatus, { error: { code: "friend.not_found", text: "raw" } });
      if (path.includes("/equipment/friends/")) return response(200, NO_DEVICES);
      if (path === "/friends")
        return response(200, { friends: options.friends ?? [friendOf("f1", "Anna")] });
      if (path === "/swaps")
        return options.swapsStatus && options.swapsStatus !== 200
          ? response(options.swapsStatus, { error: { code: "system.unexpected", text: "raw" } })
          : response(200, { received: options.swaps ?? [], sent: [] });
      return response(200, { friend: { name: "Anna" }, cards: CARDS });
    });
    vi.stubGlobal("fetch", fetchFn);
    return { calls };
  }

  /**
   * Where the keeper ends up: the friends page shows the outcome as the hint of its address (P-10). `data-navigation` says
   * how it was entered: "REPLACE" means the friend's page is not in the history any more.
   */
  function Landing() {
    const location = useLocation();
    const how = useNavigationType();
    return (
      <p data-navigation={how}>
        Freunde-Startseite {(location.state as { hint?: string } | null)?.hint ?? ""}
      </p>
    );
  }

  /** The page at the friend's address with its own query client (the cache is read back) and, optionally, the announcer. */
  function showAt(
    options: { client?: ReturnType<typeof createQueryClient>; announcer?: boolean } = {},
  ) {
    const client = options.client ?? createQueryClient();
    const page = (
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={["/friends/f1"]}>
          <Routes>
            <Route
              path="/friends/:friendId"
              element={<FriendCollectionPage api="http://api" token={token} friendId="f1" />}
            />
            <Route path="/friends" element={<Landing />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );
    return {
      client,
      ...render(options.announcer ? <AnnouncerProvider>{page}</AnnouncerProvider> : page),
    };
  }

  it("US-QS-32 the top bar's 'Mehr' holds 'Freundschaft beenden' as a red menu action, and the body has no end button", async () => {
    endServer();
    showAt();
    await screen.findByRole("grid", { name: "Sammlung von Anna" });
    expect(screen.queryByRole("button", { name: /Freundschaft beenden/ })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Mehr" }));
    const item = screen.getByRole("menuitem", { name: "Freundschaft beenden" });
    expect(item.className).toContain("text-destructive");
  });

  it("US-QS-32 · SG-SHEET-05 the menu opens an alert first: two verb buttons, 'Abbrechen' focused first, and 'Abbrechen' ends nothing (US-SOZ-03, P-10)", async () => {
    const { calls } = endServer();
    showAt();
    await screen.findByRole("grid", { name: "Sammlung von Anna" });
    await userEvent.click(screen.getByRole("button", { name: "Mehr" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Freundschaft beenden" }));
    const alert = await screen.findByRole("dialog", { name: "Freundschaft mit Anna beenden?" });
    expect(alert.textContent).toContain(
      "Ihr seht danach nichts mehr voneinander; offene Tauschanfragen enden.",
    );
    await userEvent.click(screen.getByRole("button", { name: "Abbrechen" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(calls.some((c) => c.method === "POST")).toBe(false);
  });

  it("US-QS-32 the verb 'Freundschaft beenden' ends the friendship and the friends page says so (US-SOZ-03, P-10)", async () => {
    const { calls } = endServer();
    showAt();
    await screen.findByRole("grid", { name: "Sammlung von Anna" });
    await userEvent.click(screen.getByRole("button", { name: "Mehr" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Freundschaft beenden" }));
    await userEvent.click(await screen.findByRole("button", { name: "Freundschaft beenden" }));
    expect(
      await screen.findByText(/Freunde-Startseite Freundschaft mit Anna beendet/),
    ).toBeTruthy();
    expect(calls.find((c) => c.method === "POST")?.path).toBe("/friends/f1/end");
    // The friend's page is replaced, so Back never returns to it with the question (US-QS-32).
    expect(document.querySelector("[data-navigation]")?.getAttribute("data-navigation")).toBe(
      "REPLACE",
    );
  });

  it("US-QS-32 a refused end keeps the alert on screen with its error and does not leave the page (P-10)", async () => {
    endServer(404);
    showAt();
    await screen.findByRole("grid", { name: "Sammlung von Anna" });
    await userEvent.click(screen.getByRole("button", { name: "Mehr" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Freundschaft beenden" }));
    await userEvent.click(await screen.findByRole("button", { name: "Freundschaft beenden" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("dialog", { name: "Freundschaft mit Anna beenden?" })).toBeTruthy();
    expect(screen.queryByText(/Freunde-Startseite/)).toBeNull();
    expect(screen.queryByText("raw")).toBeNull();
  });

  it("US-QS-32 Abbrechen returns the focus to the 'Mehr' trigger, not to the menu item that unmounted (WCAG 2.4.3)", async () => {
    endServer();
    showAt();
    await screen.findByRole("grid", { name: "Sammlung von Anna" });
    const more = screen.getByRole("button", { name: "Mehr" });
    await userEvent.click(more);
    await userEvent.click(screen.getByRole("menuitem", { name: "Freundschaft beenden" }));
    await userEvent.click(await screen.findByRole("button", { name: "Abbrechen" }));
    await waitFor(() => expect(document.activeElement).toBe(more));
  });

  const openAlert = async () => {
    await screen.findByRole("grid", { name: "Sammlung von Anna" });
    await userEvent.click(screen.getByRole("button", { name: "Mehr" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Freundschaft beenden" }));
    return screen.findByRole("dialog", { name: "Freundschaft mit Anna beenden?" });
  };
  const GENERIC = "Ihr seht danach nichts mehr voneinander; offene Tauschanfragen enden.";

  it("US-SOZ-03 US-QS-32 F-0261 F-0363 one open swap with the friend: the alert names it, with its count and the friend's name (issue 2960)", async () => {
    endServer(200, { swaps: [swapWith("Echte Aloe")] });
    showAt();
    const alert = await openAlert();
    await waitFor(() =>
      expect(alert.textContent).toContain(
        "Ihr seht danach nichts mehr voneinander. 1\u00a0offener Tausch mit Anna wird abgebrochen: „Echte Aloe“.",
      ),
    );
    expect(alert.textContent).not.toContain(GENERIC);
  });

  it("US-SOZ-03 US-QS-32 F-0261 several open swaps: the alert counts them, names the friend and each swap, the number stays with its word (issue 2960)", async () => {
    endServer(200, {
      swaps: [
        swapWith("Echte Aloe"),
        swapWith(null, { speciesLatin: "Haworthia fasciata", status: "accepted" }),
        swapWith(null, { swapId: "unknown" }),
      ],
    });
    showAt();
    const alert = await openAlert();
    await waitFor(() =>
      expect(alert.textContent).toContain(
        "3\u00a0offene Tausche mit Anna werden abgebrochen: „Echte Aloe“, „Haworthia fasciata“, „Art unbekannt“.",
      ),
    );
    // US-QS-32 · SG-TYPE-06: a scientific name without a German one stands in italics.
    expect(within(alert).getByText("Haworthia fasciata").tagName).toBe("I");
  });

  it("US-SOZ-03 US-QS-32 F-0261 more than three open swaps: three are named and the rest is counted, so the alert stays short", async () => {
    endServer(200, { swaps: ["A", "B", "C", "D", "E"].map((t) => swapWith(t)) });
    showAt();
    const alert = await openAlert();
    await waitFor(() =>
      expect(alert.textContent).toContain(
        "5\u00a0offene Tausche mit Anna werden abgebrochen: „A“, „B“, „C“ und 2 weitere.",
      ),
    );
  });

  it("US-SOZ-03 US-QS-32 F-0261 no swap is open with this friend (finished ones, other friends): the short line stays", async () => {
    const { calls } = endServer(200, {
      swaps: [
        swapWith("Echte Aloe", { status: "handed_over" }),
        swapWith("Haworthia", { otherName: "Ben" }),
      ],
      friends: [friendOf("f1", "Anna"), friendOf("f2", "Ben")],
    });
    showAt();
    const alert = await openAlert();
    await waitFor(() => expect(calls.some((c) => c.path === "/swaps")).toBe(true));
    expect(alert.textContent).toContain(GENERIC);
    expect(alert.textContent).not.toContain("Echte Aloe");
  });

  it("US-SOZ-03 US-QS-32 F-0261 the swaps are read when the alert opens, not with the page", async () => {
    const { calls } = endServer();
    showAt();
    await screen.findByRole("grid", { name: "Sammlung von Anna" });
    expect(calls.some((c) => c.path === "/swaps")).toBe(false);
  });

  it("US-SOZ-03 US-QS-32 F-0261 P-10 swaps that cannot be read: the short line stays and the friendship can still end", async () => {
    const { calls } = endServer(200, { swapsStatus: 500 });
    showAt();
    const alert = await openAlert();
    await waitFor(() => expect(calls.some((c) => c.path === "/swaps")).toBe(true));
    expect(alert.textContent).toContain(GENERIC);
    await userEvent.click(await screen.findByRole("button", { name: "Freundschaft beenden" }));
    expect(
      await screen.findByText(/Freunde-Startseite Freundschaft mit Anna beendet/),
    ).toBeTruthy();
    expect(calls.find((c) => c.method === "POST")?.path).toBe("/friends/f1/end");
  });

  it("US-QS-32 a friendship ended offline leaves the page at once; the write waits in the buffer and says so (US-QS-10)", async () => {
    // The buffer keeps a write under the account the device is signed in as (US-QS-30).
    window.localStorage.setItem(
      "oidc.user:http://localhost:18081/realms/pflanzendex:pflanzendex-web",
      JSON.stringify({ access_token: "tok", profile: { sub: "keeper-a" } }),
    );
    const { calls } = endServer();
    const online = vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
    showAt({ announcer: true });
    await screen.findByRole("grid", { name: "Sammlung von Anna" });
    await userEvent.click(screen.getByRole("button", { name: "Mehr" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Freundschaft beenden" }));
    await userEvent.click(await screen.findByRole("button", { name: "Freundschaft beenden" }));
    // The alert is gone with the page: the friends page is shown, and the buffered state is said as text.
    expect(await screen.findByText(/Freunde-Startseite/)).toBeTruthy();
    // The note on screen and the polite announcement say the same text (US-QS-10).
    expect(
      (
        await screen.findAllByText(
          /Du bist offline\. Wird gesendet, sobald du wieder online bist: Freundschaft mit Anna beendet/,
        )
      ).length,
    ).toBeGreaterThan(0);
    expect(calls.some((c) => c.method === "POST")).toBe(false);
    online.mockRestore();
  });

  it("US-QS-32 a friendship that has ended drops the friend's cached collection, devices and open swaps, so none of it shows again (P-05)", async () => {
    endServer();
    const { client } = showAt();
    await screen.findByRole("grid", { name: "Sammlung von Anna" });
    client.setQueryData(["social", "friend-equipment", "f1"], NO_DEVICES);
    client.setQueryData(["social", "friend-open-swaps", "f1"], ["Echte Aloe"]);
    await userEvent.click(screen.getByRole("button", { name: "Mehr" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Freundschaft beenden" }));
    await userEvent.click(await screen.findByRole("button", { name: "Freundschaft beenden" }));
    expect(
      await screen.findByText(/Freunde-Startseite Freundschaft mit Anna beendet/),
    ).toBeTruthy();
    expect(client.getQueryData(["social", "friend-collection", "f1"])).toBeUndefined();
    expect(client.getQueryData(["social", "friend-equipment", "f1"])).toBeUndefined();
    expect(client.getQueryData(["social", "friend-open-swaps", "f1"])).toBeUndefined();
  });
});

/** The real browser history, with "Meine Freunde" below the collection of a friend (issue 2011). */
function inBrowserHistory() {
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url) =>
      String(url).includes("/equipment/friends/")
        ? response(200, NO_DEVICES)
        : response(200, { friend: { name: "Anna" }, cards: CARDS }),
    ),
  );
  render(
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Link to="/friends">Zu den Freunden</Link>} />
        <Route path="/friends" element={<Link to="/friends/f1">Zu Annas Sammlung</Link>} />
        <Route
          path="/friends/f1"
          element={<FriendCollectionPage api="http://api" token={token} friendId="f1" />}
        />
      </Routes>
    </BrowserRouter>,
  );
}
const at = () => window.location.pathname;

describe("US-QS-32 · SG-NAV-05 the chevron of a friend's collection goes where system Back goes (issue 2011)", () => {
  beforeEach(() => window.history.replaceState(null, "", "/"));
  afterEach(() => window.history.replaceState(null, "", "/"));

  async function intoTheCollection() {
    inBrowserHistory();
    await userEvent.click(screen.getByRole("link", { name: "Zu den Freunden" }));
    await userEvent.click(await screen.findByRole("link", { name: "Zu Annas Sammlung" }));
    await screen.findByRole("link", { name: "Zurück zu Freunde" });
    expect(at()).toBe("/friends/f1");
  }

  it("US-QS-32 SG-NAV-05 from Meine Freunde into a friend's collection, the chevron and system Back lead to the same address", async () => {
    await intoTheCollection();
    window.history.back();
    await waitFor(() => expect(at()).toBe("/friends"));
    window.history.forward();
    await waitFor(() => expect(at()).toBe("/friends/f1"));
    await screen.findByRole("link", { name: "Zurück zu Freunde" });
    await userEvent.click(screen.getByRole("link", { name: "Zurück zu Freunde" }));
    await waitFor(() => expect(at()).toBe("/friends"));
  });

  it("US-QS-32 SG-NAV-05 after the chevron, system Back does not return to the collection it left", async () => {
    await intoTheCollection();
    await userEvent.click(screen.getByRole("link", { name: "Zurück zu Freunde" }));
    await waitFor(() => expect(at()).toBe("/friends"));
    window.history.back();
    await waitFor(() => expect(at()).toBe("/"));
  });

  it("US-QS-32 SG-NAV-05 opened by a direct link, the chevron replaces the entry with Meine Freunde and adds none", async () => {
    window.history.replaceState(null, "", "/friends/f1");
    const entries = window.history.length;
    inBrowserHistory();
    await userEvent.click(await screen.findByRole("link", { name: "Zurück zu Freunde" }));
    await screen.findByRole("link", { name: "Zu Annas Sammlung" });
    expect(at()).toBe("/friends");
    expect(window.history.length).toBe(entries);
  });
});

describe("US-QS-32 · SG-BTN-01 the buttons of a friend's collection are tinted or plain, none has a border", () => {
  it("US-QS-32 · SG-BTN-02 each row's 'Wunsch erfassen' is tinted, never filled, and 'Geräte' in the bar is plain", async () => {
    show({ friend: { name: "Anna" }, cards: CARDS });
    await screen.findByRole("grid", { name: "Sammlung von Anna" });
    const wish = screen.getByRole("button", { name: "Wunsch erfassen: Aloe vera" });
    expect(isTinted(wish)).toBe(true);
    expect(hasOwnBorder(wish)).toBe(false);
    const devices = screen.getByRole("link", { name: "Geräte" });
    expect(isPlain(devices)).toBe(true);
    expect(hasOwnBorder(devices)).toBe(false);
    expect(filledIn(document.body)).toHaveLength(0);
  });

  it("US-QS-32 · SG-BTN-03 the alert to end a friendship has a red plain verb and a filled 'Abbrechen' (SG-SHEET-05)", async () => {
    show({ friend: { name: "Anna" }, cards: CARDS });
    await screen.findByRole("grid", { name: "Sammlung von Anna" });
    await userEvent.click(screen.getByRole("button", { name: "Mehr" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Freundschaft beenden" }));
    const verb = await screen.findByRole("button", { name: "Freundschaft beenden" });
    expect(verb.className).toContain("text-destructive");
    expect(verb.className.split(/\s+/)).not.toContain("bg-destructive");
    expect(screen.getByRole("button", { name: "Abbrechen" }).className).toContain("bg-primary");
    expect(screen.queryByRole("button", { name: /^Ja/ })).toBeNull();
  });
});

describe("US-VAR-07 · US-SOZ-04 a friend's collection shows the variegation events of shared plants (owner decision 2026-12-31)", () => {
  const SHARED = {
    specimens: [
      {
        id: "s1",
        name: "Monstera",
        variegationEvents: [{ type: "half_moon_leaf", date: "2026-12-20" }],
      },
      { id: "s2", name: "Aloe" },
    ],
  };
  const stub = (shared: () => Promise<Response>) =>
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (url) =>
        String(url).endsWith("/friends/f1/shared")
          ? shared()
          : response(200, { friend: { name: "Anna" }, cards: CARDS }),
      ),
    );
  const open = () =>
    render(
      <MemoryRouter>
        <FriendCollectionPage api="http://api" token={token} friendId="f1" />
      </MemoryRouter>,
    );

  it("US-VAR-07 below the species, one group per plant with events: its name, the type and the date, and nothing to press", async () => {
    stub(() => response(200, SHARED));
    open();
    const group = await screen.findByRole("region", { name: "Monstera" });
    expect(within(group).getByRole("heading", { level: 2 }).textContent).toBe("Monstera");
    expect(within(group).getByText("Panaschierung")).toBeTruthy();
    expect(
      within(group)
        .getAllByRole("listitem")
        .map((r) => r.textContent),
    ).toEqual(["Halbmondblatt 20.12.2026"]);
    expect(screen.queryByRole("region", { name: "Aloe" })).toBeNull();
    expect(within(group).queryAllByRole("button")).toEqual([]);
    expect(within(group).queryAllByRole("link")).toEqual([]);
  });

  it("US-VAR-07 a failed read of the events says so with a retry, and the species stay (P-10)", async () => {
    let fail = true;
    stub(() =>
      fail ? response(500, { error: { code: "internal", text: "raw" } }) : response(200, SHARED),
    );
    open();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(
      "Die Panaschierungs-Ereignisse konnten nicht geladen werden.",
    );
    expect(screen.getByRole("grid", { name: "Sammlung von Anna" })).toBeTruthy();
    fail = false;
    await userEvent.click(screen.getByRole("button", { name: "Erneut versuchen: Panaschierung" }));
    expect(await screen.findByRole("region", { name: "Monstera" })).toBeTruthy();
  });
});
