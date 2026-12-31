// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { swipeSideways } from "@/shared/patterns/elements/side-swipe/side-swipe.test-helpers";
import { FeaturesProvider } from "@/shared/data";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation, useNavigate, type InitialEntry } from "react-router";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { CollectionArea } from "../../destinations/collection-area/collection-area";
import { EMPTY_DISTRIBUTION } from "../../../collection/insights/distribution-test-helpers";
import { answerCardRead } from "../../../collection/specimens/tests/cards-fake";
import { pokedexReadAnswer } from "../../../pokedex/pokedex-page/pokedex-reads-fake";
import { AnnouncerProvider } from "../../../shared/platform/announcer/announcer";
import { VIEW_KEY } from "../../sammlung-view";

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

const caught = {
  species: "Dracaena trifasciata",
  speciesId: "a1",
  genus: "Dracaena",
  chips: [],
  specimenCount: 1,
  caughtDate: { date: "2026-01-01", source: "caught_at" },
  germanName: null,
  familyLatin: null,
  familyGerman: null,
  genusSpeciesCount: null,
  difficulty: null,
  source: null,
};

function stubServer() {
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url) => {
      const path = new URL(String(url)).pathname;
      if (path === "/pokedex/ownership")
        return response(200, { ownership: { caught: [caught], unidentified: [] } });
      if (path === "/locations") return response(200, { locations: [] });
      if (path === "/specimens/archived") return response(200, { archived: [] });
      if (path === "/specimens/distribution") return response(200, EMPTY_DISTRIBUTION);
      if (path.startsWith("/specimens/cards"))
        return answerCardRead(new URL(String(url)), []) ?? response(404, {});
      // The reads of the Pokédex (a species mode shows them) and the lock states, nothing announced (issue 1625).
      const pokedex = pokedexReadAnswer(path, [caught]);
      if (pokedex !== undefined) return response(200, pokedex);
      if (path === "/wishes/candidates")
        return response(200, {
          candidates: [],
          zones: [],
          duplicates: [],
          unfit: [],
          hint: { text: "Keine offenen Kandidaten.", nextAction: "Erfasse einen Wunsch." },
          replenishment: {
            buffer: 2,
            zones: [],
            discoverZone: null,
            actions: { discover: false, suggestions: false },
            nextAction: null,
          },
        });
      if (path === "/wishes/bought")
        return response(200, { bought: [], hint: { text: "Nichts gekauft.", nextAction: "x" } });
      if (path === "/wishes/discarded")
        return response(200, {
          discarded: [],
          hint: { text: "Nichts verworfen.", nextAction: "x" },
        });
      return response(200, {});
    }),
  );
}

function Probe() {
  const l = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <p data-testid="address">{l.pathname + l.search}</p>
      <p data-testid="state">{JSON.stringify(l.state)}</p>
      <button type="button" onClick={() => navigate(-1)}>
        system back
      </button>
    </>
  );
}

const renderAt = (path: InitialEntry, ...before: InitialEntry[]) =>
  render(
    <MemoryRouter initialEntries={[...before, path]} initialIndex={before.length}>
      <AnnouncerProvider>
        <CollectionArea api="http://api" token={async () => "tok"} onSpeciesChoose={() => {}} />
        <Probe />
      </AnnouncerProvider>
    </MemoryRouter>,
  );

const radio = (name: string) => screen.getByRole("button", { name });
const checked = (name: string) => radio(name).getAttribute("aria-pressed") === "true";
const openView = async () =>
  userEvent.click(await screen.findByRole("button", { name: "Ansicht" }));
/** The entries of the menu "Ansicht" of the species with a star on the checked one (SG-CTRL-02). */
const arrangement = async () => {
  await openView();
  const menu = await screen.findByRole("menu", { name: "Ansicht" });
  return within(menu)
    .getAllByRole("menuitemradio")
    .map((b) => `${b.textContent}${b.getAttribute("aria-checked") === "true" ? " *" : ""}`);
};

beforeAll(async () => {
  await Promise.all([
    import("../../../collection/collection-page/collection-page"),
    import("../../../pokedex/pokedex-page/pokedex-page"),
    import("../../../wishlist/wishlist-page/wishlist-page"),
  ]);
}, 30_000);

beforeEach(() => {
  window.localStorage.clear();
  stubServer();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** The one caught species of the fake server, counted in the heading of its list (US-QS-32). */
const speciesHeading = () => screen.findByRole("heading", { name: /^Alle\s·\s1\sArt$/ });

describe("US-QS-14 the destination Sammlung with its switch", () => {
  it("US-QS-14 · US-BES-02 without address and stored choice the plants show, under one heading Sammlung", async () => {
    renderAt("/collection");
    expect(await screen.findByText("Noch keine Pflanze", { exact: false })).toBeTruthy();
    expect(checked("Pflanzen")).toBe(true);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Sammlung");
    expect(screen.queryByRole("heading", { name: /^Alle\s·/ })).toBeNull();
  });

  it("US-QS-14 · US-POK-06 the address with view=species shows the species mode and counts the species in the heading of its list", async () => {
    renderAt("/collection?view=species");
    expect(await speciesHeading()).toBeTruthy();
    expect(checked("Arten")).toBe(true);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });

  it("US-QS-14 the stored choice is used when the address has none", async () => {
    window.localStorage.setItem(VIEW_KEY, "species");
    renderAt("/collection");
    expect(await speciesHeading()).toBeTruthy();
    expect(checked("Arten")).toBe(true);
  });

  it("US-QS-14 the address wins over the stored choice", async () => {
    window.localStorage.setItem(VIEW_KEY, "species");
    renderAt("/collection?view=plants");
    expect(await screen.findByText("Noch keine Pflanze", { exact: false })).toBeTruthy();
    expect(checked("Pflanzen")).toBe(true);
  });

  it("US-QS-14 an unknown value in the address or in the storage falls back to the plants", async () => {
    window.localStorage.setItem(VIEW_KEY, "unsinn");
    renderAt("/collection?view=unsinn");
    expect(await screen.findByText("Noch keine Pflanze", { exact: false })).toBeTruthy();
  });

  it("US-QS-14 a click on Arten changes the address, remembers the choice, announces it and keeps the focus", async () => {
    renderAt("/collection");
    await screen.findByText("Noch keine Pflanze", { exact: false });
    await userEvent.click(screen.getByText("Arten"));
    expect(screen.getByTestId("address").textContent).toBe("/collection?view=species");
    expect(window.localStorage.getItem(VIEW_KEY)).toBe("species");
    expect(await speciesHeading()).toBeTruthy();
    expect(document.activeElement).toBe(radio("Arten"));
    expect(document.querySelector("[aria-live=polite]")?.textContent).toContain("Arten");
  });

  it("US-QS-14 the switch works from the keyboard and the focus stays on it", async () => {
    renderAt("/collection");
    await screen.findByText("Noch keine Pflanze", { exact: false });
    await userEvent.tab();
    expect(document.activeElement).toBe(radio("Ansicht"));
    await userEvent.tab();
    expect(document.activeElement).toBe(radio("Pflanzen"));
    await userEvent.tab();
    await userEvent.keyboard("{Enter}");
    expect(screen.getByTestId("address").textContent).toBe("/collection?view=species");
    expect(await speciesHeading()).toBeTruthy();
    expect(document.activeElement).toBe(radio("Arten"));
    await userEvent.tab({ shift: true });
    await userEvent.keyboard(" ");
    expect(await screen.findByText("Noch keine Pflanze", { exact: false })).toBeTruthy();
    expect(document.activeElement).toBe(radio("Pflanzen"));
  });

  it("US-QS-34 · US-QS-14 · SG-NAV-05 a change of mode replaces the history entry, so one Back leaves the Sammlung", async () => {
    renderAt({ pathname: "/collection", state: { aboveHome: true, resultSaid: true } }, "/today");
    await screen.findByText("Noch keine Pflanze", { exact: false });
    await userEvent.click(screen.getByText("Arten"));
    await speciesHeading();
    // The entry stays the tab's own entry above "Heute"; the flags of the step that showed it do not stay.
    expect(JSON.parse(screen.getByTestId("state").textContent ?? "")).toEqual({
      aboveHome: true,
      keepFocus: true,
    });
    await userEvent.click(radio("system back"));
    expect(screen.getByTestId("address").textContent).toBe("/today");
  });

  it("US-QS-34 · SG-TOUCH-07 a sideways swipe below the switch goes to the next mode as a tap does, also on an empty list", async () => {
    renderAt("/collection", "/today");
    const empty = await screen.findByText("Noch keine Pflanze", { exact: false });
    swipeSideways(empty);
    expect(screen.getByTestId("address").textContent).toBe("/collection?view=species");
    expect(window.localStorage.getItem(VIEW_KEY)).toBe("species");
    expect(document.activeElement).toBe(radio("Arten"));
    expect(document.querySelector("[aria-live=polite]")?.textContent).toContain("Arten");
    swipeSideways(await speciesHeading(), "right");
    expect(screen.getByTestId("address").textContent).toBe("/collection?view=plants");
    expect(checked("Pflanzen")).toBe(true);
    await userEvent.click(radio("system back"));
    expect(screen.getByTestId("address").textContent).toBe("/today");
  });

  it("US-QS-34 · US-ONB-09 a swipe skips a switched-off mode: from the species it goes on to the devices", async () => {
    render(
      <MemoryRouter initialEntries={["/collection?view=species"]}>
        <FeaturesProvider features={{ wishlist: false, equipment: true }}>
          <CollectionArea api="http://api" token={async () => "tok"} onSpeciesChoose={() => {}} />
        </FeaturesProvider>
        <Probe />
      </MemoryRouter>,
    );
    swipeSideways(await speciesHeading());
    // The address follows once the lazy chunk of the next mode has loaded, the same as after a tap.
    await waitFor(() =>
      expect(screen.getByTestId("address").textContent).toBe("/collection?view=equipment"),
    );
  });

  it("US-QS-14 a failing storage neither breaks the switch nor the page", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    renderAt("/collection");
    await screen.findByText("Noch keine Pflanze", { exact: false });
    await userEvent.click(screen.getByText("Arten"));
    await waitFor(() => expect(checked("Arten")).toBe(true));
    expect(await speciesHeading()).toBeTruthy();
  });
});

describe("US-QS-14 the third mode Wunschliste", () => {
  it("US-QS-14 · US-WUN-01 the address with view=wishlist shows the wishlist, its empty state and one main heading", async () => {
    renderAt("/collection?view=wishlist");
    expect(await screen.findByRole("heading", { name: "Noch keine Wünsche" })).toBeTruthy();
    expect(checked("Wünsche")).toBe(true);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Sammlung");
    expect(screen.getByRole("heading", { level: 2, name: "Wunschliste" })).toBeTruthy();
    expect(screen.getByText("Hier steht, welche Pflanze als nächste einzieht.")).toBeTruthy();
  });

  it("US-QS-19 the mode switch labels are Pflanzen, Arten, Wünsche, Geräte", async () => {
    renderAt("/collection");
    await screen.findByText("Noch keine Pflanze", { exact: false });
    const group = screen.getByRole("group", { name: "Ansicht der Sammlung" });
    expect(
      within(group)
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual(["Pflanzen", "Arten", "Wünsche", "Geräte"]);
  });

  it("US-QS-14 a click on Wünsche changes the address, remembers it, announces it and keeps the focus", async () => {
    renderAt("/collection");
    await screen.findByText("Noch keine Pflanze", { exact: false });
    await userEvent.click(screen.getByText("Wünsche"));
    expect(screen.getByTestId("address").textContent).toBe("/collection?view=wishlist");
    expect(window.localStorage.getItem(VIEW_KEY)).toBe("wishlist");
    expect(await screen.findByRole("heading", { name: "Noch keine Wünsche" })).toBeTruthy();
    expect(document.activeElement).toBe(radio("Wünsche"));
    expect(document.querySelector("[aria-live=polite]")?.textContent).toContain("Wünsche");
  });

  it("US-QS-14 the wishlist mode is reachable from the keyboard", async () => {
    renderAt("/collection?view=species");
    await speciesHeading();
    radio("Wünsche").focus();
    await userEvent.keyboard("{Enter}");
    expect(await screen.findByRole("heading", { name: "Noch keine Wünsche" })).toBeTruthy();
    expect(document.activeElement).toBe(radio("Wünsche"));
  });

  it("US-QS-14 the stored wishlist mode is used without an address, and the address wins over it", async () => {
    window.localStorage.setItem(VIEW_KEY, "wishlist");
    renderAt("/collection");
    expect(await screen.findByRole("heading", { name: "Noch keine Wünsche" })).toBeTruthy();
    cleanup();
    renderAt("/collection?view=plants");
    expect(await screen.findByText("Noch keine Pflanze", { exact: false })).toBeTruthy();
  });
});

describe("US-QS-14 · US-BES-05 the species ordered by difficulty in the Arten mode", () => {
  it("US-QS-14 · US-BES-05 · US-QS-32 sort=difficulty in the address shows the one species list under one heading, counted in its heading", async () => {
    renderAt("/collection?view=species&sort=difficulty");
    expect(await screen.findByRole("heading", { level: 2, name: "Arten" })).toBeTruthy();
    expect(await speciesHeading()).toBeTruthy();
    expect(checked("Arten")).toBe(true);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(await arrangement()).toEqual(["Name", "Schwierigkeit *"]);
  });

  it("US-BES-05 changing the order keeps the search and the filter of the list", async () => {
    renderAt("/collection?view=species&filter=caught&q=ficus");
    await screen.findByText("Keine Art gefunden");
    await openView();
    await userEvent.click(await screen.findByRole("menuitemradio", { name: "Schwierigkeit" }));
    expect(screen.getByTestId("address").textContent).toBe(
      "/collection?view=species&filter=caught&q=ficus&sort=difficulty",
    );
    await openView();
    await userEvent.click(await screen.findByRole("menuitemradio", { name: "Name" }));
    expect(screen.getByTestId("address").textContent).toBe(
      "/collection?view=species&filter=caught&q=ficus",
    );
  });

  it("US-QS-32 · SG-ICON-01 the chosen arrangement in the menu Ansicht is marked by a check icon, not a glyph", async () => {
    renderAt("/collection?view=species");
    expect(await speciesHeading()).toBeTruthy();
    await openView();
    const menu = await screen.findByRole("menu", { name: "Ansicht" });
    const [pokedex, difficulty] = within(menu).getAllByRole("menuitemradio");
    const mark = (el: HTMLElement | undefined) => el?.querySelector("svg.lucide-check");
    expect(mark(pokedex)?.getAttribute("aria-hidden")).toBe("true");
    expect(mark(pokedex)?.getAttribute("class")).toContain("opacity-100");
    expect(mark(difficulty)?.getAttribute("class")).toContain("opacity-0");
    expect(pokedex?.textContent).not.toContain("✓");
  });

  it("US-QS-14 · US-QS-32 · issue 1096 the species mode offers the arrangement Name and Schwierigkeit in the menu Ansicht beside the title; the Pokédex is the default and opening the menu leaves the address alone", async () => {
    renderAt("/collection?view=species");
    expect(await speciesHeading()).toBeTruthy();
    expect(await arrangement()).toEqual(["Name *", "Schwierigkeit"]);
    expect(screen.getByTestId("address").textContent).toBe("/collection?view=species");
  });

  it("US-QS-14 · issue 1096 choosing Schwierigkeit keeps the species mode, changes the address, announces it and returns the focus to Ansicht", async () => {
    renderAt("/collection?view=species");
    await speciesHeading();
    await openView();
    await userEvent.click(await screen.findByRole("menuitemradio", { name: "Schwierigkeit" }));
    expect(screen.getByTestId("address").textContent).toBe(
      "/collection?view=species&sort=difficulty",
    );
    expect(await speciesHeading()).toBeTruthy();
    expect(document.querySelector("[aria-live=polite]")?.textContent).toContain("Schwierigkeit");
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Ansicht" })),
    );
    await openView();
    await userEvent.click(await screen.findByRole("menuitemradio", { name: "Name" }));
    expect(screen.getByTestId("address").textContent).toBe("/collection?view=species");
    expect(await speciesHeading()).toBeTruthy();
  });

  it("US-QS-32 · F-0143 choosing the name order again closes the menu and keeps the search, filter and sorting of the species in the address", async () => {
    renderAt("/collection?view=species&sort=family&filter=caught&q=ficus");
    await screen.findByRole("heading", { level: 1, name: "Sammlung" });
    expect(await arrangement()).toEqual(["Name *", "Schwierigkeit"]);
    await userEvent.click(await screen.findByRole("menuitemradio", { name: "Name" }));
    expect(screen.getByTestId("address").textContent).toBe(
      "/collection?view=species&sort=family&filter=caught&q=ficus",
    );
    expect(screen.queryByRole("menu", { name: "Ansicht" })).toBeNull();
  });

  it("US-QS-14 an unknown sort shows the Pokédex", async () => {
    renderAt("/collection?view=species&sort=unsinn");
    expect(await speciesHeading()).toBeTruthy();
  });

  it("US-QS-32 · F-0112 Wunschliste and Geräte offer no Ansicht and keep no invisible stand-in: no empty row at 200 % text", async () => {
    for (const view of ["wishlist", "equipment"]) {
      renderAt(`/collection?view=${view}`);
      await screen.findByRole("heading", { level: 1, name: "Sammlung" });
      expect(screen.queryByRole("button", { name: "Ansicht" })).toBeNull();
      expect(screen.queryByTestId("view-stand-in")).toBeNull();
      cleanup();
    }
  });

  it("US-QS-32 the title stays Sammlung in every mode, and the arranged modes keep the Ansicht opener beside it", async () => {
    for (const view of ["plants", "species", "wishlist", "equipment"]) {
      renderAt(`/collection?view=${view}`);
      expect(await screen.findByRole("heading", { level: 1, name: "Sammlung" })).toBeTruthy();
      expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
      // The opener comes with the list of an arranged mode (SG-HEAD-05); the other modes have none.
      if (view === "plants" || view === "species")
        expect(await screen.findByRole("button", { name: "Ansicht" })).toBeTruthy();
      else expect(screen.queryByRole("button", { name: "Ansicht" })).toBeNull();
      cleanup();
    }
  });

  it("US-QS-14 leaving the species mode drops the arrangement from the address", async () => {
    renderAt("/collection?view=species&sort=difficulty");
    await speciesHeading();
    await userEvent.click(screen.getByText("Wünsche"));
    expect(screen.getByTestId("address").textContent).toBe("/collection?view=wishlist");
  });
});
