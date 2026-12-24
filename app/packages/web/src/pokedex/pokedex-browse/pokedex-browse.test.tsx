// @vitest-environment jsdom
import type { ReactElement } from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { Link, MemoryRouter, useLocation, useNavigate } from "react-router";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PokedexPage } from "../pokedex-page/pokedex-page";
import { pokedexReadAnswer } from "../pokedex-page/pokedex-reads-fake";
import { plain } from "@/shared/testing/plain-text";
import { isFilled, isPlain, isTinted } from "@/shared/ui/button.roles";

/** The address of the render and a button for system Back: a test reads what the page wrote into the address and how deep. */
function Where() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <span data-testid="address">{`${pathname}${search}`}</span>
      <button type="button" onClick={() => void navigate(-1)}>
        Browser zurück
      </button>
    </>
  );
}
const address = () => screen.getByTestId("address").textContent ?? "";

/**
 * Renders in a router, because layers and pages live in the address (US-QS-22); `url` opens a layer. A page before it
 * ("/davor") lets a test see whether the page pushed an entry: one step Back must leave the page.
 */
const view = (ui: ReactElement, url = "/") =>
  render(
    <MemoryRouter initialEntries={["/davor", url]} initialIndex={1}>
      <Where />
      {ui}
    </MemoryRouter>,
  );

// The layers are dialogs and drawers; jsdom lacks pointer capture, which they use.
Element.prototype.setPointerCapture ??= () => undefined;
Element.prototype.releasePointerCapture ??= () => undefined;

const species = (name: string, extra: Record<string, unknown> = {}) => ({
  species: name,
  genus: name.split(" ")[0],
  chips: [],
  specimenCount: 1,
  caughtDate: { date: "2026-01-01", source: "caught_at" },
  germanName: null,
  familyLatin: null,
  familyGerman: null,
  genusSpeciesCount: null,
  difficulty: null,
  source: null,
  ...extra,
});
const moraceae = { familyLatin: "Moraceae", familyGerman: "Maulbeergewächse" };
const caught = [
  species("Ficus lyrata", {
    ...moraceae,
    germanName: "Geigenfeige",
    caughtDate: { date: "2026-03-05", source: "caught_at" },
  }),
  species("Ficus elastica", {
    ...moraceae,
    germanName: "Gummibaum",
    caughtDate: { date: "2026-08-01", source: "created_at" },
  }),
  species("Aloe vera", {
    germanName: "Echte Aloe",
    familyLatin: "Asphodelaceae",
    caughtDate: { date: null, source: "unknown" },
    genusSpeciesCount: 9,
  }),
];
const token = async () => "tok";
const open = async (list = caught, url = "/") => {
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url) =>
      Promise.resolve(
        new Response(JSON.stringify(pokedexReadAnswer(new URL(String(url)).pathname, list) ?? {}), {
          status: 200,
        }),
      ),
    ),
  );
  view(<PokedexPage api="http://api" token={token} />, url);
  await screen.findByRole("heading", { level: 1, name: "Arten" });
};
const shown = () =>
  [...document.querySelectorAll("[data-species]")].map((el) => el.getAttribute("data-species"));
const search = (text: string) =>
  userEvent.type(screen.getByRole("searchbox", { name: /Suche/ }), text);
const openFilters = async () => {
  await userEvent.click(screen.getByRole("button", { name: "Filter" }));
  return screen.findByRole("dialog", { name: "Filter" });
};
const sortBy = async (label: string) => {
  const layer = await openFilters();
  await userEvent.selectOptions(within(layer).getByRole("combobox", { name: "Sortierung" }), label);
  await userEvent.keyboard("{Escape}");
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-QS-22 search and filter sit in one row", () => {
  it("US-QS-22 the search field and the button 'Filter' share one row", async () => {
    await open();
    const searchbox = screen.getByRole("searchbox", { name: /Suche/ });
    const filter = screen.getByRole("button", { name: "Filter" });
    expect(searchbox.closest("div.flex")?.contains(filter)).toBe(true);
  });
});

describe("US-POK-08 search", () => {
  it("US-POK-08 finds case-insensitively by species, German name, genus and family", async () => {
    await open();
    await search("GEIGEN");
    expect(shown()).toEqual(["Ficus lyrata"]);
    await userEvent.clear(screen.getByRole("searchbox", { name: /Suche/ }));
    await search("asphodel");
    expect(shown()).toEqual(["Aloe vera"]);
    await userEvent.clear(screen.getByRole("searchbox", { name: /Suche/ }));
    await search("ficus");
    expect(shown()).toEqual(["Ficus lyrata", "Ficus elastica"]);
  });

  it("US-POK-08 without a hit it says 'Keine Art gefunden' and offers the reset (P-09)", async () => {
    await open();
    await search("zzz");
    expect(screen.getByText("Keine Art gefunden")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Suche zurücksetzen" }));
    expect(shown()).toHaveLength(3);
    expect(document.activeElement).toBe(screen.getByRole("searchbox", { name: /Suche/ }));
  });

  it("US-POK-08 shows how many species match", async () => {
    await open();
    await search("ficus");
    expect(screen.getByText("2 von 3 Arten")).toBeTruthy();
  });
});

describe("US-POK-08 filter in the layer 'Filter' (US-QS-22)", () => {
  it("US-POK-08 · US-QS-32 · SG-ICON-01 'Alle' and 'Gefangen' are available and the chosen one is marked by a check icon", async () => {
    await open();
    const layer = await openFilters();
    expect(screen.queryByText("Fehlend")).toBeNull();
    const all = within(layer).getByRole("button", { name: "Alle" });
    expect(all.getAttribute("aria-pressed")).toBe("true");
    // The marker is a visible check icon, not only aria-pressed (US-POK-08, DS-19; SG-ICON-01: no glyph).
    expect(all.querySelector("svg.lucide-check")?.getAttribute("aria-hidden")).toBe("true");
    expect(all.textContent).not.toContain("✓");
    await userEvent.click(within(layer).getByRole("button", { name: "Gefangen" }));
    const caughtChip = within(layer).getByRole("button", { name: "Gefangen" });
    expect(caughtChip.getAttribute("aria-pressed")).toBe("true");
    expect(caughtChip.querySelector("svg.lucide-check")).not.toBeNull();
    expect(all.getAttribute("aria-pressed")).toBe("false");
    expect(all.querySelector("svg")).toBeNull();
    expect(shown()).toHaveLength(3);
  });

  it("US-POK-08 · US-QS-32 · #1931 the layer offers no 'Fehlend' and no 'Artenarm' while they cannot be used: no section 'Noch nicht verfügbar', no hint about them (P-08, P-10)", async () => {
    await open([species("Ficus lyrata")]);
    const layer = await openFilters();
    expect(within(layer).queryByRole("button", { name: "Fehlend" })).toBeNull();
    expect(within(layer).queryByRole("button", { name: "Artenarm" })).toBeNull();
    expect(within(layer).queryByText("Noch nicht verfügbar")).toBeNull();
    expect(within(layer).queryByText(/„Fehlend“|„Artenarm“|braucht die Artenzahl/)).toBeNull();
    expect(screen.queryByText(/US-POK/)).toBeNull();
    // What the layer offers stays: the filters that work and the sorting.
    expect(within(layer).getByRole("button", { name: "Alle" })).toBeTruthy();
    expect(within(layer).getByRole("button", { name: "Gefangen" })).toBeTruthy();
    expect(within(layer).getByRole("combobox", { name: "Sortierung" })).toBeTruthy();
  });

  it("US-QS-32 · owner decision 2026-12-05 the layer has 'Fertig' trailing in its top bar, the one filled button; it closes the layer and the choice stays", async () => {
    await open();
    const layer = await openFilters();
    await userEvent.click(within(layer).getByRole("button", { name: "Gefangen" }));
    const filled = within(layer)
      .getAllByRole("button")
      .filter((b) => isFilled(b));
    expect(filled.map((b) => b.textContent)).toEqual(["Fertig"]);
    await userEvent.click(within(layer).getByRole("button", { name: "Fertig" }));
    expect(screen.queryByRole("dialog", { name: "Filter" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Filter" }));
    const again = await screen.findByRole("dialog", { name: "Filter" });
    expect(
      within(again).getByRole("button", { name: "Gefangen" }).getAttribute("aria-pressed"),
    ).toBe("true");
  });

  it("US-POK-08 'Artenarm' is a chip only once a genus species count is known, and then it works", async () => {
    await open();
    const layer = await openFilters();
    await userEvent.click(within(layer).getByRole("button", { name: "Artenarm" }));
    expect(shown()).toEqual(["Aloe vera"]);
  });
});

describe("US-POK-08 sort", () => {
  it("US-POK-08 alphabetical is the default flat list", async () => {
    await open();
    expect(shown()).toEqual(["Aloe vera", "Ficus lyrata", "Ficus elastica"]);
  });

  it("US-POK-08 by catch date: newest first, without date last", async () => {
    await open();
    await sortBy("Fangdatum");
    expect(shown()).toEqual(["Ficus elastica", "Ficus lyrata", "Aloe vera"]);
  });

  it("US-POK-08 by species count: ascending, and it says the count is unknown for all (P-08)", async () => {
    await open([species("Ficus lyrata"), species("Aloe vera")]);
    const layer = await openFilters();
    await userEvent.selectOptions(
      within(layer).getByRole("combobox", { name: "Sortierung" }),
      "Artenzahl",
    );
    expect(shown()).toEqual(["Aloe vera", "Ficus lyrata"]);
    expect(within(layer).getByText(/Artenzahl der Gattungen ist noch unbekannt/)).toBeTruthy();
  });

  it("US-POK-08 · US-QS-15 · SG-LIST-06 · SG-LIST-08 by family: every family is a section with its count, no chips stand above (US-QS-32, F-0142)", async () => {
    await open();
    await sortBy("Familie");
    // No row of chips stands above the sections (SG-LIST-06, issue 2784): the sticky family headings are the way through the list.
    expect(screen.queryByRole("group", { name: "Zur Familie springen" })).toBeNull();
    // Every family is on the page: no chooser hides one (owner decision 2026-11-22).
    expect(shown()).toEqual(["Aloe vera", "Ficus lyrata", "Ficus elastica"]);
    // The caption names the species of the family with their noun, "<Familie> · 2 Arten", and carries no hint about a total it
    // does not know (SG-FMT-03, P-08, owner decision 2026-12-15/17, F-0142).
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(
      expect.arrayContaining(["Asphodelaceae · 1 Art", "Moraceae (Maulbeergewächse) · 2 Arten"]),
    );
    expect(document.body.textContent).not.toContain("Artenzahl unbekannt");
    const moraceae = screen.getByRole("region", { name: /^Moraceae/ });
    expect(
      [...moraceae.querySelectorAll("[data-species]")].map((el) => el.getAttribute("data-species")),
    ).toEqual(["Ficus lyrata", "Ficus elastica"]);
  });

  it("US-POK-08 · SG-LIST-06 · F-0142 a species without a known family is grouped under 'Familie unbekannt', last", async () => {
    await open([species("Citrus limon"), ...caught]);
    await sortBy("Familie");
    const sections = screen.getAllByRole("region").filter((r) => r.hasAttribute("data-group-key"));
    const last = sections.at(-1) as HTMLElement;
    expect(last.querySelector("h2")?.textContent).toBe("Familie unbekannt · 1 Art");
    expect(
      [...last.querySelectorAll("[data-species]")].map((el) => el.getAttribute("data-species")),
    ).toEqual(["Citrus limon"]);
  });
});

/** 101 species: Ahorn 1 … 60, Birke 1 … 40 and one Zypresse, so the list is longer than 100 rows. */
const many = [
  ...Array.from({ length: 60 }, (_, i) =>
    species(`Acer ${String(i).padStart(2, "0")}`, {
      germanName: `Ahorn ${String(i).padStart(2, "0")}`,
    }),
  ),
  ...Array.from({ length: 40 }, (_, i) =>
    species(`Betula ${String(i).padStart(2, "0")}`, {
      germanName: `Birke ${String(i).padStart(2, "0")}`,
    }),
  ),
  species("Cupressus sempervirens", { germanName: "Zypresse" }),
];
const strip = () => screen.queryByRole("slider", { name: "Zum Buchstaben springen" });

describe("US-QS-32 · F-0143 sort, filter and search of the species are in the address (SG-NAV-02, SG-NAV-05)", () => {
  const box = () => screen.getByRole("searchbox", { name: /Suche/ }) as HTMLInputElement;

  it("US-QS-32 · F-0143 the sorting chosen in the layer is written as sort=family and replaces the entry: the choices add no entry, only the layer does", async () => {
    await open();
    expect(address()).toBe("/");
    const layer = await openFilters();
    const sorting = within(layer).getByRole("combobox", { name: "Sortierung" });
    await userEvent.selectOptions(sorting, "Familie");
    expect(address()).toBe("/?sheet=filters&sort=family");
    await userEvent.selectOptions(sorting, "Fangdatum");
    expect(address()).toBe("/?sheet=filters&sort=catch_date");
    await userEvent.click(within(layer).getByRole("button", { name: "Fertig" }));
    await vi.waitFor(() => expect(address()).toBe("/?sort=catch_date"));
    // One step Back: the page before the layer (the layer was one entry, the two choices none); one more leaves the page.
    await userEvent.click(screen.getByRole("button", { name: "Browser zurück" }));
    expect(address()).toBe("/");
    await userEvent.click(screen.getByRole("button", { name: "Browser zurück" }));
    expect(address()).toBe("/davor");
  });

  it("US-QS-32 · F-0143 the other sortings are named in the address; alphabetical is the one that needs none", async () => {
    await open();
    await sortBy("Fangdatum");
    expect(address()).toBe("/?sort=catch_date");
    await sortBy("Artenzahl");
    expect(address()).toBe("/?sort=species_count");
    await sortBy("Alphabetisch");
    expect(address()).toBe("/");
  });

  it("US-QS-32 · F-0143 the filter chosen in the layer is written as filter=caught, 'Alle' takes it away, and the layer stays open", async () => {
    await open();
    const layer = await openFilters();
    await userEvent.click(within(layer).getByRole("button", { name: "Gefangen" }));
    expect(address()).toBe("/?sheet=filters&filter=caught");
    expect(screen.getByRole("dialog", { name: "Filter" })).toBeTruthy();
    await userEvent.click(within(layer).getByRole("button", { name: "Alle" }));
    expect(address()).toBe("/?sheet=filters");
    await userEvent.click(within(layer).getByRole("button", { name: "Gefangen" }));
    await userEvent.click(within(layer).getByRole("button", { name: "Fertig" }));
    await vi.waitFor(() => expect(address()).toBe("/?filter=caught"));
  });

  it("US-QS-32 · F-0143 the search text is written as q after the pause of the typing, without a new entry per letter", async () => {
    await open();
    await search("ficus");
    expect(box().value).toBe("ficus");
    await vi.waitFor(() => expect(address()).toBe("/?q=ficus"));
    await userEvent.clear(box());
    await vi.waitFor(() => expect(address()).toBe("/"));
    await userEvent.click(screen.getByRole("button", { name: "Browser zurück" }));
    expect(address()).toBe("/davor");
  });

  it("US-QS-32 · F-0143 the search field follows the address: a link to another search text, and Back again", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (url) =>
        Response.json(pokedexReadAnswer(new URL(String(url)).pathname, caught) ?? {}),
      ),
    );
    view(
      <>
        <Link to="/?q=ficus">Gespeicherter Link</Link>
        <PokedexPage api="http://api" token={token} />
      </>,
    );
    await screen.findByRole("heading", { level: 1, name: "Arten" });
    await userEvent.click(screen.getByRole("link", { name: "Gespeicherter Link" }));
    expect(box().value).toBe("ficus");
    expect(shown()).toEqual(["Ficus lyrata", "Ficus elastica"]);
    await userEvent.click(screen.getByRole("button", { name: "Browser zurück" }));
    expect(box().value).toBe("");
    expect(address()).toBe("/");
  });

  it("US-QS-32 · F-0143 a reload at the address, or a stored link, shows the same list: search, filter and sorting", async () => {
    await open(caught, "/?sort=family&filter=caught&q=ficus");
    expect(box().value).toBe("ficus");
    expect(shown()).toEqual(["Ficus lyrata", "Ficus elastica"]);
    // By family: the one family of the two hits is a section.
    expect(screen.getByRole("heading", { name: /Maulbeergewächse/ })).toBeTruthy();
    expect(screen.getByText("2 von 3 Arten")).toBeTruthy();
    const layer = await openFilters();
    expect(
      within(layer).getByRole("button", { name: "Gefangen" }).getAttribute("aria-pressed"),
    ).toBe("true");
    expect(
      (within(layer).getByRole("combobox", { name: "Sortierung" }) as HTMLSelectElement).value,
    ).toBe("family");
  });

  it("US-QS-32 · F-0143 a value the page does not know in the address shows the defaults, never an empty list (P-10)", async () => {
    await open(caught, "/?sort=unsinn&filter=unsinn");
    expect(shown()).toEqual(["Aloe vera", "Ficus lyrata", "Ficus elastica"]);
    cleanup();
    // "Artenarm" without a known species count of any genus is not offered, so a link to it shows all.
    await open([species("Ficus lyrata")], "/?filter=species_poor");
    expect(shown()).toEqual(["Ficus lyrata"]);
  });

  it("US-QS-32 · F-0143 the reset of a search without a hit clears search and filter in the address too", async () => {
    await open(caught, "/?filter=caught&q=zzz");
    expect(screen.getByText("Keine Art gefunden")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Suche zurücksetzen" }));
    expect(address()).toBe("/");
    expect(shown()).toHaveLength(3);
  });

  it("US-QS-32 · F-0143 a species layer opened from the list leaves the choices in the address below it: Back shows the list as it was", async () => {
    await open(caught, "/?sort=family&q=ficus");
    await userEvent.click(screen.getByRole("button", { name: /Geigenfeige/ }));
    expect(address()).toContain("sheet=");
    expect(address()).toContain("sort=family");
    expect(address()).toContain("q=ficus");
    // The open layer blocks the pointer on the page: the button of the test sits behind it, so the click is sent directly.
    fireEvent.click(screen.getByText("Browser zurück"));
    expect(address()).toBe("/?sort=family&q=ficus");
    expect(shown()).toEqual(["Ficus lyrata", "Ficus elastica"]);
  });
});

describe("US-QS-15 · SG-LIST-06 the letter index of the Pokédex: over 100 species, sorted by name", () => {
  it("US-QS-15 the strip shows beside a list of more than 100 species sorted by name, and its name is German", async () => {
    await open(many);
    expect(strip()).not.toBeNull();
    expect(document.querySelectorAll("[data-letter-index]")).toHaveLength(1);
    // The species list keeps its box: the strip is its sibling, not a cover.
    const list = screen.getByRole("grid", { name: "Gefangene Arten" });
    const column = strip()?.closest("[data-letter-column]");
    expect(column?.parentElement?.contains(list)).toBe(true);
  });

  it("US-QS-15 the strip files a species under the name its row shows: the German name where there is one", async () => {
    await open(many);
    const letters = [...(strip() as HTMLElement).children];
    const present = letters
      .filter((el) => el.className.includes("text-primary"))
      .map((el) => el.textContent);
    // Acer and Betula are filed under A and B (their German names Ahorn and Birke), Cupressus under Z (Zypresse).
    expect(present).toEqual(["A", "B", "Z"]);
  });

  it("US-QS-15 the strip shows on no list of 100 species or fewer", async () => {
    await open(many.slice(0, 100));
    expect(strip()).toBeNull();
  });

  it("US-QS-15 the strip is hidden when the list is sorted otherwise, and comes back with the name order", async () => {
    await open(many);
    await sortBy("Fangdatum");
    expect(strip()).toBeNull();
    await sortBy("Alphabetisch");
    expect(strip()).not.toBeNull();
  });

  it("US-QS-15 a filter that leaves 100 species or fewer takes the strip away", async () => {
    await open(many);
    await search("Ahorn");
    expect(strip()).toBeNull();
    expect(screen.getByRole("grid", { name: "Gefangene Arten" })).toBeTruthy();
  });
});

describe("US-POK-09 · US-QS-22 the details of a species are a layer", () => {
  it("US-POK-08 · F-0142 the group without a known family reads 'Familie unbekannt · 1 Art' and says 'unbekannt' once", async () => {
    await open([species("Citrus limon")]);
    await sortBy("Familie");
    const title = screen.getByRole("heading", { name: "Familie unbekannt · 1 Art" });
    expect(title.textContent?.match(/unbekannt/g)).toHaveLength(1);
    expect(screen.queryByText(/Ohne bekannte Familie/)).toBeNull();
  });

  it("US-QS-08 · WCAG 2.5.3 · US-QS-32 · SG-ICON-01 the species entry's accessible name is its visible text (no aria-label, the chevron is an icon, not text)", async () => {
    await open();
    const entry = screen.getByRole("button", { name: /Aloe vera/ });
    expect(entry.hasAttribute("aria-label")).toBe(false);
    expect(entry.textContent).not.toContain("›");
    // The placeholder is an icon too; the chevron is the icon that marks the row as opening its layer.
    expect(entry.querySelector("svg.lucide-chevron-right")?.getAttribute("aria-hidden")).toBe(
      "true",
    );
  });

  it("US-POK-09 · US-QS-22 a species opens its details in a layer and Escape returns the focus to its entry", async () => {
    await open();
    const entry = screen.getByRole("button", { name: /Aloe vera/ });
    await userEvent.click(entry);
    const layer = await screen.findByRole("dialog", { name: "Echte Aloe" });
    expect(within(layer).getByText("Gattung").closest("li")?.textContent).toContain("Aloe");
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(entry);
  });
});

describe("US-QS-32 the species list names a species the SG-TYPE-08 way (F-0119)", () => {
  it("US-QS-32 the entry leads with the German name, upright; the scientific name is italic on the meta line before the family", async () => {
    await open();
    const entry = document.querySelector('[data-species="Ficus lyrata"]') as HTMLElement;
    expect(within(entry).getByText("Geigenfeige").closest("i")).toBeNull();
    const latin = within(entry).getByText("Ficus lyrata");
    expect(latin.tagName).toBe("I");
    // The name is the first part of the meta line (issue 2606): the line is its closest meta element. The catch date is
    // on the species layer, not on the row (SG-LIST-03, issue 1912).
    expect(plain(latin.closest("[data-row-meta]")?.textContent)).toBe(
      "Ficus lyrata · Maulbeergewächse",
    );
  });

  it("US-QS-32 without a German name the scientific name is the one italic title, once, and the family is the meta line", async () => {
    await open([
      species("Opuntia ficus", {
        caughtDate: { date: null, source: "unknown" },
        familyLatin: "Cactaceae",
      }),
    ]);
    const entry = document.querySelector('[data-species="Opuntia ficus"]') as HTMLElement;
    expect(within(entry).getAllByText("Opuntia ficus")).toHaveLength(1);
    expect(within(entry).getByText("Opuntia ficus").tagName).toBe("I");
    expect(plain(entry.querySelector("[data-row-meta]")?.textContent)).toBe("Cactaceae");
    expect(entry.textContent).not.toContain("Datum unbekannt");
  });

  it("US-QS-32 a species of unknown family has no family on its meta line, nothing invented (P-08)", async () => {
    await open([species("Opuntia ficus", { germanName: "Feigenkaktus" })]);
    const entry = document.querySelector('[data-species="Opuntia ficus"]') as HTMLElement;
    expect(plain(entry.querySelector("[data-row-meta]")?.textContent)).toBe("Opuntia ficus");
    expect(entry.textContent).not.toMatch(/unbekannt|gefangen/);
  });

  it("US-QS-32 sorted by family the family is the heading, so the rows under it do not repeat it", async () => {
    await open(caught, "/?sort=family");
    const entry = document.querySelector('[data-species="Ficus lyrata"]') as HTMLElement;
    expect(plain(entry.querySelector("[data-row-meta]")?.textContent)).toBe("Ficus lyrata");
  });
});

describe("US-QS-32 the species sheet's title follows the rule of its body (F-0119)", () => {
  it("US-QS-32 an empty German name titles the sheet with the scientific name, never an empty title", async () => {
    await open([species("Opuntia ficus", { germanName: "" })]);
    await userEvent.click(screen.getByRole("button", { name: /Opuntia ficus/ }));
    expect(await screen.findByRole("dialog", { name: "Opuntia ficus" })).toBeTruthy();
  });

  it("US-QS-32 a German name equal to the scientific one titles the sheet once, with the scientific name", async () => {
    await open([species("Ficus carica", { germanName: "Ficus carica" })]);
    await userEvent.click(screen.getByRole("button", { name: /Ficus carica/ }));
    await screen.findByRole("dialog", { name: "Ficus carica" });
    // The title is the dialog's heading; the details below it do not repeat the name.
    const details = screen.getByRole("region", { name: /Details/ });
    expect(within(details).queryByText("Ficus carica")).toBeNull();
  });
});

describe("US-QS-32 each caught species is one object row in one group (FX-35, SG-LIST-03)", () => {
  it("US-QS-32 each caught species is one row with a 56 px placeholder thumbnail, in one group of object rows", async () => {
    await open();
    const group = screen.getByRole("grid", { name: "Gefangene Arten" });
    expect(within(group).getAllByRole("row")).toHaveLength(3);
    // The group of object rows: the card and its corners sit on the rows (OBJECT_GROUP), not on tiles in a grid.
    expect(group.className).toContain("[&>li:first-child]:rounded-t-card");
    expect(group.className).not.toContain("md:grid-cols-2");
    // CaughtSpecies has no photo: the drawn placeholder stands in the 56 px box, never an invented picture (P-08).
    const entry = document.querySelector('[data-species="Ficus lyrata"]') as HTMLElement;
    expect(entry.querySelector('[class~="size-[56px]"] svg')).not.toBeNull();
    expect(entry.querySelector("img")).toBeNull();
  });

  it("US-QS-32 a species row says it opens a dialog and a tap opens the species layer", async () => {
    await open();
    const row = screen.getByRole("button", { name: /Aloe vera/ });
    expect(row.getAttribute("aria-haspopup")).toBe("dialog");
    expect(row.getAttribute("aria-expanded")).toBe("false");
    await userEvent.click(row);
    expect(await screen.findByRole("dialog", { name: "Echte Aloe" })).toBeTruthy();
    expect(row.getAttribute("aria-expanded")).toBe("true");
  });
});

describe("US-QS-32 · SG-BTN-01 the filter chips: plain until chosen, the chosen one outlined (FX-39 sweep 4)", () => {
  it("US-QS-32 · SG-BTN-01 · SG-COLOR-03 a filter chip is plain until it is chosen, the chosen one is an outlined chip with its check and 2 px primary border, not a tinted button", async () => {
    await open();
    const layer = await openFilters();
    const all = within(layer).getByRole("button", { name: "Alle" });
    const caughtChip = within(layer).getByRole("button", { name: "Gefangen" });
    expect(isTinted(all)).toBe(false);
    expect(isFilled(all)).toBe(false);
    expect(all.className).toContain("border-primary");
    expect(all.className).toContain("bg-card");
    expect(all.className).toContain("text-primary");
    expect(isPlain(caughtChip)).toBe(true);
    await userEvent.click(caughtChip);
    const chosen = within(layer).getByRole("button", { name: "Gefangen" });
    expect(isTinted(chosen)).toBe(false);
    expect(chosen.className).toContain("border-primary");
    expect(chosen.querySelector("svg.lucide-check")).not.toBeNull();
    expect(isPlain(within(layer).getByRole("button", { name: "Alle" }))).toBe(true);
  });

  it("US-QS-15 SG-TYPE-01 the chosen filter chip keeps the weight 600 of a control label, never 700 (issue 2612: the same pressed look as the quick filters)", async () => {
    await open();
    const layer = await openFilters();
    const classes = within(layer).getByRole("button", { name: "Alle" }).className.split(/\s+/);
    expect(classes).toContain("font-semibold");
    expect(classes).not.toContain("font-bold");
    expect(classes).toContain("border-2");
    expect(classes).toContain("border-primary");
  });
});

describe("US-BES-05 the order 'Schwierigkeit' of the one species list", () => {
  const ordered = [
    species("Aloe vera", { germanName: "Echte Aloe" }),
    species("Ficus lyrata", { ...moraceae, germanName: "Geigenfeige", difficulty: 2 }),
    species("Ficus elastica", { ...moraceae, germanName: "Gummibaum", difficulty: 1 }),
  ];
  const rowOf = (name: string) =>
    plain(document.querySelector(`[data-species="${name}"]`)?.textContent ?? "");

  it("US-BES-05 easiest first, each row names its difficulty on the meta line beside the family", async () => {
    await open(ordered, "/?sort=difficulty");
    expect(shown()).toEqual(["Ficus elastica", "Ficus lyrata", "Aloe vera"]);
    expect(rowOf("Ficus elastica")).toContain("Maulbeergewächse · Schwierigkeit: leicht");
    expect(rowOf("Ficus lyrata")).toContain("Schwierigkeit: mittel");
  });

  it("US-BES-05 an unknown difficulty stands last under its own heading with the count, not as a row value (P-08)", async () => {
    await open(ordered, "/?sort=difficulty");
    const section = screen.getByRole("region", { name: "Schwierigkeit unbekannt · 1 Art" });
    expect(section.querySelector('[data-species="Aloe vera"]')).not.toBeNull();
    expect(section.querySelectorAll("[data-species]")).toHaveLength(1);
    expect(rowOf("Aloe vera")).not.toContain("Schwierigkeit");
  });

  it("US-BES-05 no heading for the unknown while every difficulty is known, and no hint above the list", async () => {
    await open(ordered.slice(1), "/?sort=difficulty");
    expect(screen.queryByRole("heading", { name: /Schwierigkeit unbekannt/ })).toBeNull();
    expect(screen.queryByText(/Vergleich|Schwierigkeit ist/)).toBeNull();
  });

  it("US-BES-05 the layer 'Filter' offers the order beside the other sortings", async () => {
    await open(ordered);
    expect(rowOf("Ficus elastica")).not.toContain("Schwierigkeit");
    await sortBy("Schwierigkeit");
    await vi.waitFor(() => expect(address()).toBe("/?sort=difficulty"));
    expect(shown()).toEqual(["Ficus elastica", "Ficus lyrata", "Aloe vera"]);
  });
});
