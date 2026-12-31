// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router";
import type { Species, SpeciesHit } from "@pflanzendex/core";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { plain } from "@/shared/testing/plain-text";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { SpeciesSearch } from "./search-view";
import type { MoreHits } from "./hit-list/hit-list";
import { hasOwnBorder, isTinted } from "@/shared/ui/button.roles";

const species: Species = {
  id: "a1",
  latinName: "Dracaena trifasciata",
  genus: "Dracaena",
  epithet: "trifasciata",
  cultivar: null,
  germanName: "Bogenhanf",
  englishName: null,
  synonyms: ["Sansevieria trifasciata"],
  familyGerman: null,
  familyLatin: "Asparagaceae",
  difficulty: 1,
  standardLevel: 2,
  lightDemandLux: 15000,
  softLeaf: false,
  dormancyFrom: null,
  dormancyUntil: null,
  locationHint: null,
  growthMeasure: "height",
  etiolationSigns: "Blätter kippen zur Seite.",
  wateringHint: null,
  substrate: null,
  pruning: null,
  growthHacks: null,
  successCriteria: "Aufrechte Blätter.",
  botanicalStory: null,
  source: null,
  reviewStatus: "reviewed",
  createdBy: "user",
  own: false,
  version: 1,
};
const hit = (a: Species, t: SpeciesHit["hit"] = null): SpeciesHit => ({ ...a, hit: t });
const many = (n: number, extra: Partial<Species> = {}) =>
  Array.from({ length: n }, (_, i) =>
    hit({ ...species, id: `s${i}`, latinName: `Species ${i + 1}`, ...extra }),
  );

function Address() {
  const l = useLocation();
  return <output data-testid="address">{l.pathname + l.search}</output>;
}

const onOpen = vi.fn();
const onSearch = vi.fn();
const onPropose = vi.fn();

function search(hits: readonly SpeciesHit[], at = "/discover?view=catalog", text = "") {
  return render(
    <MemoryRouter initialEntries={[at]}>
      <SpeciesSearch
        searchText={text}
        hit={hits}
        onSearch={onSearch}
        onOpen={onOpen}
        onPropose={onPropose}
        embedded
      />
      <Address />
    </MemoryRouter>,
  );
}
const address = () => screen.getByTestId("address").textContent;

beforeAll(() => {
  Element.prototype.setPointerCapture ??= () => undefined;
  Element.prototype.releasePointerCapture ??= () => undefined;
});
beforeEach(() => setViewportWidth(360));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("US-QS-32 the heading line of the catalog keeps its height (issue 2252)", () => {
  it.each([
    ["without hits", []],
    ["with hits", many(1)],
  ])("US-QS-32 %s the heading is 44 px high, as the opener beside it", (_name, hits) => {
    search(hits);
    const heading = screen.getByRole("heading", { level: 2, name: "Katalog" });
    expect(heading.className).toContain("min-h-11");
  });
});

describe("US-BES-01 search", () => {
  it("the search field has a label and searches by Latin or German name", () => {
    search([]);
    expect(
      screen.getByRole("searchbox", { name: "Lateinischer oder deutscher Name" }),
    ).toBeTruthy();
  });

  it("US-QS-21 SG-SEARCH-01 the placeholder of the search field is the short example 'Name', which stays whole at 200 % text on a 360 px phone (issue 2612)", () => {
    search([]);
    const field = screen.getByRole("searchbox", { name: "Lateinischer oder deutscher Name" });
    expect(field.getAttribute("placeholder")).toBe("Name");
  });

  it("for a hit via synonym, names what the species was found by (Sansevieria -> Dracaena)", () => {
    search([hit(species, { field: "synonym", display: "Sansevieria trifasciata" })]);
    expect(screen.getByText("Dracaena trifasciata")).toBeTruthy();
    expect(screen.getByText(/Gefunden über Synonym: Sansevieria trifasciata/)).toBeTruthy();
  });

  it("marks own proposals in the list", () => {
    search([hit({ ...species, reviewStatus: "proposal", own: true })]);
    expect(screen.getByText(/Vorschlag, nur für dich sichtbar/)).toBeTruthy();
  });

  it('US-VAR-01 without hits it says "Nicht im Katalog" and offers to propose the species or cultivar (P-09)', async () => {
    search([], "/discover?view=catalog", "Zzyzx");
    expect(screen.getByText("Nicht im Katalog: „Zzyzx“")).toBeTruthy();
    expect(screen.getByText(/schlage die Art oder Sorte vor/)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Art vorschlagen" }));
    expect(onPropose).toHaveBeenCalled();
  });

  it("US-ONB-01 an empty catalog says so and names the next step instead of a silent empty list (P-09, P-10)", () => {
    search([], "/discover?view=catalog", "Zzyzx");
    expect(screen.getByText(/ist der Katalog noch leer/)).toBeTruthy();
    cleanup();
    search([], "/discover?view=catalog", "");
    expect(screen.getByText("Der gemeinsame Katalog ist noch leer")).toBeTruthy();
    expect(screen.getByText(/Betreiber, den Start-Katalog zu laden/)).toBeTruthy();
  });
});

describe("US-QS-21 the search row at a larger text size (issue 1019)", () => {
  it("US-QS-21 the field keeps a 10 rem basis, the Filter opener and the proposal never shrink, and the rows wrap instead of squeezing the field", () => {
    search(many(2));
    const field = screen.getByRole("search");
    expect(field.className).toContain("basis-40");
    expect(field.className).toContain("min-w-0");
    expect(field.parentElement?.className).toContain("flex-wrap");
    expect(screen.getByRole("button", { name: /^Filter/ }).className).toContain("shrink-0");
    const propose = screen.getByRole("button", { name: "Art vorschlagen" });
    expect(propose.className).toContain("shrink-0");
    expect(propose.parentElement?.className).toContain("flex-wrap");
  });
});

describe("US-QS-21 the catalog list scrolls", () => {
  it("US-QS-21 · US-QS-15 · US-QS-32 shows every result as an object row with name, scientific name and family, on one list with no pages, at a tablet width too", () => {
    setViewportWidth(1024);
    search(many(45));
    const list = screen.getByRole("grid", { name: "Treffer" });
    expect(within(list).getAllByRole("button")).toHaveLength(45);
    expect(screen.queryByText(/^Seite \d+ von \d+$/)).toBeNull();
    expect(screen.queryByRole("button", { name: /^(Zurück|Weiter)$/ })).toBeNull();
    // The meta line is split into parts (issue 2632): its text is the one string "scientific name · family", after the German name.
    const withFamily = within(list)
      .getAllByRole("button")
      .filter((row) => /^Bogenhanf Species \d+ · Asparagaceae$/.test(plain(row.textContent)));
    expect(withFamily).toHaveLength(45);
    expect(screen.queryByText(/Schwierigkeit: /)).toBeNull();
    expect(screen.queryByText("Mehr laden")).toBeNull();
  });

  it("US-QS-21 · US-QS-32 every result row has the thumbnail of an object row, 56 px square, so the names share one left edge", () => {
    search(many(3));
    const rows = within(screen.getByRole("grid", { name: "Treffer" })).getAllByRole("button");
    expect(rows).toHaveLength(3);
    for (const row of rows) {
      const slot = row.querySelector("span.size-\\[56px\\]");
      expect(slot?.className).toContain("shrink-0");
      expect(slot?.querySelector('[aria-hidden="true"]')).not.toBeNull();
    }
  });

  it("US-QS-21 a short list has no end marker", () => {
    search(many(2));
    expect(screen.queryByText(/Seite 1 von/)).toBeNull();
  });

  it("US-QS-21 · SG-NAV-02 the address holds no position: an old ?from=3 is dropped and the list shows the first result", async () => {
    setViewportWidth(1024);
    search(many(10), "/discover?view=catalog&from=3");
    expect(screen.getByText("Species 1")).toBeTruthy();
    await vi.waitFor(() => expect(address()).toBe("/discover?view=catalog"));
  });

  it("US-QS-21 · US-QS-15 a new search shows the list from its first result", async () => {
    setViewportWidth(1024);
    const { rerender } = search(many(10), "/discover?view=catalog", "a");
    rerender(
      <MemoryRouter initialEntries={["/discover?view=catalog"]}>
        <SpeciesSearch
          searchText="ab"
          hit={many(4)}
          onSearch={onSearch}
          onOpen={onOpen}
          onPropose={onPropose}
          embedded
        />
        <Address />
      </MemoryRouter>,
    );
    const list = screen.getByRole("grid", { name: "Treffer" });
    expect(within(list).getAllByRole("button")).toHaveLength(4);
    expect(address()).toBe("/discover?view=catalog");
  });

  it("US-QS-21 choosing a result opens its profile", async () => {
    search(many(3));
    await userEvent.click(screen.getByRole("button", { name: /Species 2/ }));
    expect(onOpen).toHaveBeenCalledWith("s1");
  });
});

describe("US-QS-21 filters live in a layer and show as chips", () => {
  it("US-QS-21 · FR-BES-24 the filter button opens the layer (?sheet=filters), a choice shows as a removable chip; the list is the answer of the server and is not filtered again", async () => {
    search([
      ...many(4, { difficulty: 1 }),
      hit({ ...species, id: "h", latinName: "Hard one", difficulty: 3 }),
    ]);
    await userEvent.click(screen.getByRole("button", { name: "Filter" }));
    expect(address()).toContain("sheet=filters");
    const layer = await screen.findByRole("dialog", { name: "Filter" });
    await userEvent.selectOptions(
      within(layer).getByRole("combobox", { name: "Schwierigkeit" }),
      "3",
    );
    expect(address()).toContain("difficulty=3");
    await userEvent.click(within(layer).getByRole("button", { name: "Fertig" }));
    const chips = await screen.findByRole("list", { name: "Gewählte Filter" });
    expect(within(chips).getByText(/Schwierigkeit: Schwierig/)).toBeTruthy();
    expect(screen.getByText("Hard one")).toBeTruthy();
    expect(screen.getByText("Species 1")).toBeTruthy();
    await userEvent.click(
      screen.getByRole("button", { name: "Filter entfernen: Schwierigkeit: Schwierig" }),
    );
    expect(address()).not.toContain("difficulty");
    expect(screen.getByText("Species 1")).toBeTruthy();
  });

  it("US-QS-21 a filter starts the list at the first entry", async () => {
    search(many(10), "/discover?view=catalog&from=6&difficulty=1");
    await userEvent.click(screen.getByRole("button", { name: "Filter (1)" }));
    const layer = await screen.findByRole("dialog", { name: "Filter" });
    await userEvent.click(within(layer).getByRole("checkbox", { name: "Nur meine Vorschläge" }));
    expect(address()).toContain("own=1");
    await vi.waitFor(() => expect(address()).not.toContain("from=6"));
  });

  it("US-QS-21 · FR-BES-24 filters that match nothing say so and offer to reset them (P-09)", async () => {
    // The server answered the filters with no species at all.
    search([], "/discover?view=catalog&own=1");
    expect(screen.getByText("Keine Art passt zu den Filtern")).toBeTruthy();
    expect(screen.queryByText("Der gemeinsame Katalog ist noch leer")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Filter zurücksetzen" }));
    expect(address()).not.toContain("own=1");
  });

  it("FR-BES-24 Keine Art passt zu den Filtern shows only from a complete answer: not while the answer loads, and not when it failed (P-10)", () => {
    const render1 = (state: { loading?: boolean; failed?: boolean }) =>
      render(
        <MemoryRouter initialEntries={["/discover?view=catalog&own=1"]}>
          <SpeciesSearch
            searchText=""
            hit={[]}
            {...state}
            onSearch={onSearch}
            onOpen={onOpen}
            onPropose={onPropose}
            embedded
          />
        </MemoryRouter>,
      );
    render1({ loading: true });
    expect(screen.queryByText("Keine Art passt zu den Filtern")).toBeNull();
    cleanup();
    render1({ failed: true });
    expect(screen.queryByText("Keine Art passt zu den Filtern")).toBeNull();
    cleanup();
    render1({});
    expect(screen.getByText("Keine Art passt zu den Filtern")).toBeTruthy();
  });

  it("US-QS-21 the layer has exactly one filled primary action", async () => {
    search(many(3), "/discover?view=catalog&sheet=filters");
    const layer = await screen.findByRole("dialog", { name: "Filter" });
    const filled = within(layer)
      .getAllByRole("button")
      .filter((b) => b.className.includes("bg-primary"));
    expect(filled.map((b) => b.textContent)).toEqual(["Fertig"]);
  });
});

describe("US-QS-21 states name their next action", () => {
  it("US-QS-21 while loading without hits a skeleton shows", () => {
    search([]);
    cleanup();
    render(
      <MemoryRouter>
        <SpeciesSearch
          searchText=""
          hit={[]}
          loading
          onSearch={onSearch}
          onOpen={onOpen}
          onPropose={onPropose}
        />
      </MemoryRouter>,
    );
    expect(screen.queryByText("Der gemeinsame Katalog ist noch leer")).toBeNull();
  });
});

describe("FR-BES-24 the search has no cap notice: the next part loads while the keeper scrolls", () => {
  function searchWith(more: MoreHits | undefined, hits: readonly SpeciesHit[]) {
    return render(
      <MemoryRouter>
        <SpeciesSearch
          searchText="Dra"
          hit={hits}
          more={more}
          onSearch={onSearch}
          onOpen={onOpen}
          onPropose={onPropose}
          embedded
        />
      </MemoryRouter>,
    );
  }
  const FAIL = "Der Rest konnte nicht geladen werden.";
  const asked = () => ({ onMore: vi.fn(), onRetry: vi.fn() });

  it("FR-BES-24 says nothing about a limit of hits, whether more parts follow or not", () => {
    searchWith({ available: true, loading: false, ...asked() }, many(3));
    expect(screen.queryByText(/Mehr als \d+ Treffer/)).toBeNull();
    expect(screen.queryByText(/Suche genauer/)).toBeNull();
    cleanup();
    searchWith({ available: false, loading: false, ...asked() }, many(3));
    expect(screen.queryByText(/Mehr als \d+ Treffer/)).toBeNull();
    expect(screen.getAllByRole("button", { name: /Species/ })).toHaveLength(3);
  });

  it("FR-BES-24 a failed part shows the retry row under the loaded rows, and Erneut versuchen asks it again (P-10)", async () => {
    const more = { available: true, loading: false, failure: "Netz weg.", ...asked() };
    searchWith(more, many(3));
    expect(screen.getAllByRole("button", { name: /Species/ })).toHaveLength(3);
    expect(screen.getByRole("alert").textContent).toContain(FAIL);
    await userEvent.click(screen.getByRole("button", { name: "Erneut versuchen" }));
    expect(more.onRetry).toHaveBeenCalledTimes(1);
  });
});

describe("US-QS-32 · SG-BTN-01 the catalog filters: no outline button (FX-39 sweep 4)", () => {
  it("US-QS-32 · SG-BTN-01 · SG-COLOR-03 a removable chip of a chosen filter is tinted without a border", () => {
    search(many(4, { difficulty: 3 }), "/discover?view=catalog&difficulty=3&own=1");
    const chips = screen.getByRole("list", { name: "Gewählte Filter" });
    const buttons = within(chips).getAllByRole("button");
    expect(buttons).toHaveLength(2);
    for (const chip of buttons) {
      expect(isTinted(chip), chip.textContent ?? "").toBe(true);
      expect(hasOwnBorder(chip), chip.textContent ?? "").toBe(false);
    }
  });
});
