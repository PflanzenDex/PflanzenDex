// @vitest-environment jsdom
import type { ReactElement } from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { plain } from "@/shared/testing/plain-text";
import { deviceTimeZone, setProfileTimeZone } from "../../shared/data";
import { SpeciesKeeper } from "../pokedex-detail/pokedex-detail";
import { PokedexPage } from "./pokedex-page";
import { ProgressPage } from "../collector-rank/progress-page/progress-page";
import { PROGRESS_PATH } from "@/shared/patterns/navigation/navigation/navigation";
import { delayLoads } from "@/shared/ui/skeleton.loading-contract";

/** Renders in a router, because layers and pages live in the address (US-QS-22); `url` opens a layer. */
const view = (ui: ReactElement, url = "/") =>
  render(<MemoryRouter initialEntries={[url]}>{ui}</MemoryRouter>);

// The layers are dialogs and drawers; jsdom lacks pointer capture, which they use.
Element.prototype.setPointerCapture ??= () => undefined;
Element.prototype.releasePointerCapture ??= () => undefined;

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const serverError = { error: { code: "server.error", text: "Der Server antwortet nicht." } };
const exact = { date: "2026-03-05", source: "caught_at" };
const lemon = {
  species: "Citrus limon",
  speciesId: "id-lemon",
  genus: "Citrus",
  chips: [],
  specimenCount: 1,
  caughtDate: exact,
  source: null,
};
const caught = [
  lemon,
  {
    species: "Opuntia microdasys",
    speciesId: "id-opuntia",
    genus: "Opuntia",
    chips: ["'Albispina'"],
    specimenCount: 2,
    caughtDate: { date: "2026-09-01", source: "created_at" },
    source: null,
  },
];
const riddle = {
  specimenId: "e1",
  specimenName: "Amaryllis",
  latinName: "Hippeastrum",
  text: "„Amaryllis“ (Hippeastrum) hat noch keine bestimmte Art, die Pflanze zählt noch nicht.",
  nextAction: "Bestimme die Art, dann zählt sie.",
};
const unidentified = [riddle];

/** The taxonomy tree of the server (US-POK-11); by default not built yet, so the progress says so (P-08). */
const notBuilt = () => response(200, { tree: null });

function fakeServer(answer: () => Promise<Response>, tree: () => Promise<Response> = notBuilt) {
  const fetchFn = vi.fn<typeof fetch>(async (url) => {
    const path = new URL(String(url)).pathname;
    if (path === "/pokedex/cards") return response(200, { cards: [] });
    if (path === "/pokedex/tree") return tree();
    return path === "/pokedex/ownership" ? answer() : response(404, {});
  });
  vi.stubGlobal("fetch", fetchFn);
  return fetchFn;
}
const token = async () => "tok";

afterEach(() => {
  setProfileTimeZone(null);
  cleanup();
  vi.unstubAllGlobals();
  setViewportWidth(360);
});

describe("US-POK-06 page of the caught species", () => {
  it("US-POK-06 · US-QS-22 shows every caught species as a compact entry with its catch date", async () => {
    fakeServer(() => response(200, { ownership: { caught, unidentified: [] } }));
    delayLoads();
    view(<PokedexPage api="http://api" token={token} />);
    expect((await screen.findByRole("status")).textContent).toContain("geladen");
    expect(await screen.findByRole("heading", { level: 1, name: "Arten" })).toBeTruthy();
    const entries = within(screen.getByRole("grid", { name: "Gefangene Arten" })).getAllByRole(
      "row",
    );
    expect(entries).toHaveLength(2);
    expect(within(entries[0] as HTMLElement).getByText("Citrus limon")).toBeTruthy();
    expect(within(entries[1] as HTMLElement).getByText("Opuntia microdasys")).toBeTruthy();
    expect(screen.queryByText(/Noch nicht gezählt/)).toBeNull();
  });

  it("US-POK-06 · US-QS-22 · US-QS-32 the progress row names the rank only; the count is in the heading of the list and the page", async () => {
    fakeServer(() => response(200, { ownership: { caught, unidentified: [] } }));
    view(<PokedexPage api="http://api" token={token} />);
    const row = await screen.findByRole("link", { name: "Keimling – Fortschritt" });
    // Without the tree the total is unknown: one line, no invented total; the page says why (P-08, US-QS-22).
    expect(row.textContent).toBe("Keimling – Fortschritt");
    expect(row.textContent).not.toMatch(/\d/);
    expect(row.getAttribute("href")).toBe("/collection/progress");
  });

  it("US-POK-06 one caught species: the rank row names the rank without a count (US-QS-32)", async () => {
    fakeServer(() => response(200, { ownership: { caught: [lemon], unidentified: [] } }));
    view(<PokedexPage api="http://api" token={token} />);
    expect(await screen.findByRole("link", { name: "Keimling – Fortschritt" })).toBeTruthy();
  });

  it("US-QS-32 the heading of the list names the species with the noun: 'Alle · 1 Art', 'Alle · n Arten' (issue 3070)", async () => {
    fakeServer(() => response(200, { ownership: { caught: [lemon], unidentified: [] } }));
    const { unmount } = view(<PokedexPage api="http://api" token={token} host={{}} />);
    expect(
      await screen.findByRole("heading", { level: 3, name: /^Alle\s·\s1\sArt$/ }),
    ).toBeTruthy();
    unmount();
    fakeServer(() => response(200, { ownership: { caught, unidentified: [] } }));
    view(<PokedexPage api="http://api" token={token} host={{}} />);
    expect(
      await screen.findByRole("heading", { level: 3, name: /^Alle\s·\s2\sArten$/ }),
    ).toBeTruthy();
  });

  it("US-POK-06 · P-10 the row of the rank says how many specimens do not count yet and leads to them", async () => {
    fakeServer(() => response(200, { ownership: { caught: [lemon], unidentified } }));
    view(<PokedexPage api="http://api" token={token} />);
    const row = await screen.findByRole("link", { name: /^Keimling – Fortschritt/ });
    expect(plain(row.textContent)).toBe("Keimling – Fortschritt 1 Pflanze zählt noch nicht");
    expect(row.getAttribute("href")).toBe("/collection/progress");
  });

  it("US-POK-06 without caught species it says what to do next (P-09)", async () => {
    fakeServer(() => response(200, { ownership: { caught: [], unidentified: [] } }));
    view(<PokedexPage api="http://api" token={token} />);
    await screen.findByText(/Noch keine Art gefangen/);
    expect(screen.getByText(/Lege eine Pflanze/).textContent).toContain("Pflanze");
    // DS-26, DS-48: the empty state carries the next step as a control, not only as text.
    expect(screen.getByRole("link", { name: "Pflanze anlegen" }).getAttribute("href")).toBe(
      "/collection",
    );
    expect(screen.queryByRole("grid", { name: "Gefangene Arten" })).toBeNull();
    expect(screen.getByRole("link", { name: "Keimling – Fortschritt" })).toBeTruthy();
  });

  it("US-POK-06 without sign-in the request to sign in comes and nothing is queried", async () => {
    const fetchFn = fakeServer(() =>
      response(200, { ownership: { caught: [], unidentified: [] } }),
    );
    view(<PokedexPage api="http://api" token={async () => undefined} />);
    expect((await screen.findByRole("alert")).textContent).toContain("Melde dich neu an.");
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("US-POK-06 if loading fails the error stays visible and reload fetches again (P-10)", async () => {
    let attempt = 0;
    fakeServer(() =>
      ++attempt === 1
        ? response(500, serverError)
        : response(200, { ownership: { caught, unidentified: [] } }),
    );
    view(<PokedexPage api="http://api" token={token} />);
    expect((await screen.findByRole("alert")).textContent).toContain("Der Server antwortet nicht.");
    await userEvent.click(screen.getByRole("button", { name: "Erneut versuchen" }));
    expect(await screen.findByText("Citrus limon")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

/** A built tree of five species: 2 of them caught (Citrus limon, Opuntia microdasys), 3 orders, 2 families. */
const tree = [
  {
    latin: "Citrus limon",
    german: "Zitrone",
    family: "Rutaceae",
    genus: "Citrus",
    order: "Sapindales",
  },
  {
    latin: "Citrus aurantium",
    german: "Bitterorange",
    family: "Rutaceae",
    genus: "Citrus",
    order: "Sapindales",
  },
  {
    latin: "Opuntia microdasys",
    german: "Hasenohr-Kaktus",
    family: "Cactaceae",
    genus: "Opuntia",
    order: "Caryophyllales",
  },
  {
    latin: "Opuntia ficus-indica",
    german: "Feigenkaktus",
    family: "Cactaceae",
    genus: "Opuntia",
    order: "Caryophyllales",
  },
  {
    latin: "Aloe vera",
    german: null,
    family: "Xanthorrhoeaceae",
    genus: "Aloe",
    order: "Asparagales",
  },
];
const treeCalls = (fetchFn: { mock: { calls: Parameters<typeof fetch>[] } }) =>
  fetchFn.mock.calls.filter(([url]) => new URL(String(url)).pathname === "/pokedex/tree").length;

describe("US-POK-10 the tree of the server on the page", () => {
  it("US-QS-22 · US-POK-01 #1657 the row Sammlerkarten stands beside the row of the rank, with its number", async () => {
    fakeServer(
      () => response(200, { ownership: { caught, unidentified: [] } }),
      () => response(200, { tree: { species: tree } }),
    );
    view(<PokedexPage api="http://api" token={token} />);
    const cards = await screen.findByRole("link", { name: "Sammlerkarten 5" });
    expect(cards.getAttribute("href")).toBe("/collection/cards");
    const rank = screen.getByRole("link", { name: "Keimling – Fortschritt" });
    expect(cards.closest("ul")).toBe(rank.closest("ul"));
  });

  it("US-POK-10 the tree is requested once for the row and the page Fortschritt together (NFR-12)", async () => {
    const fetchFn = fakeServer(
      () => response(200, { ownership: { caught, unidentified: [] } }),
      () => response(200, { tree: { species: tree } }),
    );
    view(
      <Routes>
        <Route path="/" element={<PokedexPage api="http://api" token={token} />} />
        <Route path={PROGRESS_PATH} element={<ProgressPage api="http://api" token={token} />} />
      </Routes>,
    );
    await userEvent.click(await screen.findByRole("link", { name: "Keimling – Fortschritt" }));
    expect(await screen.findByText("2 von 5 Arten gefangen (40 %)")).toBeTruthy();
    expect(treeCalls(fetchFn)).toBe(1);
  });
});

describe("US-POK-07 catch date on the species page", () => {
  /** The row "Gefangen am" of the keeper group on the species page (US-QS-32, F-0218). */
  const caughtOn = async (speciesId: string) => {
    view(<SpeciesKeeper api="http://api" token={token} speciesId={speciesId} />);
    const row = (await screen.findByText("Gefangen am")).closest("li");
    return plain(row?.textContent);
  };

  it("US-POK-07 an exact date reads 'TT.MM.JJJJ', a creation date reads '≈ TT.MM.JJJJ'", async () => {
    fakeServer(() => response(200, { ownership: { caught, unidentified: [] } }));
    expect(await caughtOn("id-lemon")).toBe("Gefangen am 05.03.2026");
    cleanup();
    expect(await caughtOn("id-opuntia")).toBe("Gefangen am ≈ 01.09.2026");
  });

  it("US-POK-07 a back-dated catch date (FR-BES-04) reads '03.02.2022', not '≈'", async () => {
    const backDated = { ...lemon, caughtDate: { date: "2022-02-03", source: "caught_at" } };
    fakeServer(() => response(200, { ownership: { caught: [backDated], unidentified: [] } }));
    expect(await caughtOn("id-lemon")).toBe("Gefangen am 03.02.2022");
  });

  it("US-POK-07 without a date the page says 'unbekannt', never a made-up date (P-08)", async () => {
    const unknown = { ...lemon, caughtDate: { date: null, source: "unknown" } };
    fakeServer(() => response(200, { ownership: { caught: [unknown], unidentified: [] } }));
    expect(await caughtOn("id-lemon")).toBe("Gefangen am unbekannt");
  });

  it("US-QS-32 SG-LIST-03 the row of the list shows no catch date: the meta line is the species, one line (issue 1912)", async () => {
    fakeServer(() => response(200, { ownership: { caught, unidentified: [] } }));
    view(<PokedexPage api="http://api" token={token} />);
    const entries = within(
      await screen.findByRole("grid", { name: "Gefangene Arten" }),
    ).getAllByRole("row");
    for (const entry of entries) expect(entry.textContent).not.toMatch(/gefangen|Datum/);
  });

  it("US-POK-07 the request carries the time zone of the profile (NFR-08, US-ACC-02)", async () => {
    setProfileTimeZone("Asia/Tokyo");
    const fetchFn = fakeServer(() => response(200, { ownership: { caught, unidentified: [] } }));
    view(<PokedexPage api="http://api" token={token} />);
    await screen.findByText("Citrus limon");
    expect(String(fetchFn.mock.calls[0]?.[0])).toBe(
      "http://api/pokedex/ownership?timeZone=Asia%2FTokyo",
    );
  });

  it("US-POK-07 without a profile time zone the request falls back to the device zone", async () => {
    setProfileTimeZone("Asia/Tokyo");
    setProfileTimeZone(null);
    const fetchFn = fakeServer(() => response(200, { ownership: { caught, unidentified: [] } }));
    view(<PokedexPage api="http://api" token={token} />);
    await screen.findByText("Citrus limon");
    expect(String(fetchFn.mock.calls[0]?.[0])).toBe(
      `http://api/pokedex/ownership?timeZone=${encodeURIComponent(deviceTimeZone())}`,
    );
  });
});

describe("US-POK-12 newly caught species on the page", () => {
  it("US-POK-12 announces the species caught since the last visit above the rank", async () => {
    const fetchFn = vi.fn<typeof fetch>(async (url) => {
      const path = new URL(String(url)).pathname;
      if (path === "/pokedex/ownership")
        return response(200, { ownership: { caught, unidentified: [] } });
      return path === "/pokedex/seen"
        ? response(200, { seen: ["Citrus limon"] })
        : response(404, {});
    });
    vi.stubGlobal("fetch", fetchFn);
    view(<PokedexPage api="http://api" token={token} />);
    // The scientific name inside the sentence is italic (SG-TYPE-06), so the sentence is one paragraph of several nodes.
    const news = await screen.findByText(
      (_, el) => el?.tagName === "P" && el.textContent === "Neu gefangen: Opuntia microdasys",
    );
    expect(within(news).getByText("Opuntia microdasys").tagName).toBe("I");
  });

  it("US-POK-12 a failing seen state does not break the page and shows no banner", async () => {
    fakeServer(() => response(200, { ownership: { caught, unidentified: [] } }));
    view(<PokedexPage api="http://api" token={token} />);
    expect(await screen.findByRole("heading", { level: 1, name: "Arten" })).toBeTruthy();
    expect(screen.queryByText(/Neu gefangen/)).toBeNull();
  });
});

describe("US-QS-22 the species fit one screen", () => {
  const five = ["Aloe vera", "Citrus limon", "Ficus elastica", "Ficus lyrata", "Opuntia ficus"].map(
    (species) => ({ ...lemon, species, genus: species.split(" ")[0] }),
  );

  it("US-QS-22 · US-QS-15 the caught species are compact entries on one scrolling list, at a tablet width too, with no pages", async () => {
    // The list of a page scrolls at every width (SG-LIST-01).
    setViewportWidth(1024);
    const twelve = [
      ...five,
      ...Array.from({ length: 7 }, (_, i) => ({
        ...lemon,
        species: `Citrus ${i + 1}`,
        genus: "Citrus",
      })),
    ];
    fakeServer(() => response(200, { ownership: { caught: twelve, unidentified: [] } }));
    view(<PokedexPage api="http://api" token={token} />);
    const list = await screen.findByRole("grid", { name: "Gefangene Arten" });
    expect(within(list).getAllByRole("row")).toHaveLength(12);
    expect(screen.queryByText(/^Seite \d+ von \d+$/)).toBeNull();
    expect(screen.queryByRole("button", { name: /^(Zurück|Weiter)$/ })).toBeNull();
  });

  it("US-QS-22 the page Arten does not load the collector cards", async () => {
    const fetchFn = fakeServer(() => response(200, { ownership: { caught, unidentified: [] } }));
    view(<PokedexPage api="http://api" token={token} />);
    await screen.findByRole("grid", { name: "Gefangene Arten" });
    expect(fetchFn.mock.calls.some(([url]) => String(url).includes("/pokedex/cards"))).toBe(false);
  });

  it("US-QS-22 without the tree no filter 'Fehlend' is shown as a chip and the progress names the missing total (P-08)", async () => {
    fakeServer(() => response(200, { ownership: { caught, unidentified: [] } }));
    view(<PokedexPage api="http://api" token={token} />);
    await screen.findByRole("grid", { name: "Gefangene Arten" });
    expect(screen.queryByRole("button", { name: "Fehlend" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Artenarm" })).toBeNull();
    expect(screen.getByRole("link", { name: "Keimling – Fortschritt" })).toBeTruthy();
  });
});

describe("US-QS-22 neutral species entries", () => {
  it("US-QS-22 · US-QS-32 · SG-ICON-01 a species entry is a flat object row with a chevron icon and no primary outline (ADR 0017)", async () => {
    fakeServer(() => response(200, { ownership: { caught, unidentified: [] } }));
    view(<PokedexPage api="http://api" token={token} />);
    const entry = (await screen.findAllByRole("button", { name: /^Opuntia microdasys/ }))[0];
    // An object row is flat: its group draws the card, the row has no outline of its own (FX-35 step 5).
    expect(entry?.className).not.toMatch(/border-primary|text-primary/);
    expect(entry?.querySelector("svg.lucide-chevron-right")?.getAttribute("aria-hidden")).toBe(
      "true",
    );
  });
});
