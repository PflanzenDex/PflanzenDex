// @vitest-environment jsdom
import type { ReactElement } from "react";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { plain } from "@/shared/testing/plain-text";
import { PokedexPage } from "../pokedex-page/pokedex-page";
import { pokedexReadAnswer } from "../pokedex-page/pokedex-reads-fake";
import { SpeciesKeeper, SpeciesSourceLink } from "./pokedex-detail";

/** Shows where the render stands, so a test sees which page a row opened. */
function Where() {
  const { pathname, search } = useLocation();
  return <output data-testid="where">{`${pathname}${search}`}</output>;
}

/** Renders in a router, because pages live in the address (US-QS-22). */
const view = (ui: ReactElement) =>
  render(
    <MemoryRouter initialEntries={["/"]}>
      {ui}
      <Where />
    </MemoryRouter>,
  );

const species = (name: string, extra: Record<string, unknown> = {}) => ({
  species: name,
  speciesId: `id-${name.replace(" ", "-")}`,
  genus: name.split(" ")[0],
  chips: [],
  specimenCount: 1,
  caughtDate: { date: "2026-01-01", source: "caught_at" },
  germanName: null,
  familyLatin: null,
  familyGerman: null,
  genusSpeciesCount: null,
  source: null,
  ...extra,
});
const lyrata = species("Ficus lyrata", {
  germanName: "Geigenfeige",
  chips: ["'Bambino'"],
  specimenCount: 3,
  caughtDate: { date: "2026-03-05", source: "caught_at" },
});
const aloe = species("Aloe vera", { caughtDate: { date: null, source: "unknown" } });
const token = async () => "tok";
/** The plant a lookup of the cards of one species finds (US-QS-32, F-0218); the id is what the row opens. */
const PLANT_ID = "plant-aloe";
/** The fetch of the Pokédex page for these caught species (the reads are in `pokedexReadAnswer`), and the cards of one species. */
const stubPokedex = (caught: readonly { species: string }[], cardsStatus = 200) => {
  const fetchStub = vi.fn<typeof fetch>(async (url) => {
    const address = new URL(String(url));
    if (address.pathname === "/specimens/cards") {
      const page =
        cardsStatus === 200
          ? { cards: [{ id: PLANT_ID, name: "Aloe vera" }], next: null }
          : { error: { code: "internal.error" } };
      return new Response(JSON.stringify(page), { status: cardsStatus });
    }
    return new Response(JSON.stringify(pokedexReadAnswer(address.pathname, caught) ?? {}), {
      status: 200,
    });
  });
  vi.stubGlobal("fetch", fetchStub);
  return fetchStub;
};
const open = async () => {
  stubPokedex([lyrata, aloe]);
  view(<PokedexPage api="http://api" token={token} />);
  await screen.findByRole("heading", { level: 1, name: "Arten" });
};
// The entry's name is its German name where known, so the scientific name is found anywhere in the accessible name.
const card = (name: string) =>
  screen.getByRole("button", { name: (accessible) => accessible.includes(name) });
const where = () => screen.getByTestId("where").textContent;

/** The keeper group of the species page for one species id, once the account's species are read. */
const keeper = async (
  speciesId: string,
  caught: readonly { species: string }[] = [lyrata, aloe],
) => {
  stubPokedex(caught);
  view(<SpeciesKeeper api="http://api" token={token} speciesId={speciesId} />);
  await screen.findByText("Gefangen am");
};
/** The row of one fact: its list item, found by the label (US-QS-32, F-0218). */
const fact = (label: string) => {
  const row = screen.getByText(label).closest("li");
  if (row === null) throw new Error(`The fact "${label}" is no list row.`);
  return row;
};
/** The value of a fact: what the row says besides its label, written as one line. */
const valueOf = (label: string) =>
  plain(fact(label).textContent ?? "")
    .replace(label, "")
    .trim();

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-POK-09 a caught species opens on its species page", () => {
  it("US-POK-09 a tap on the entry opens the species page of the Sammlung, no layer", async () => {
    await open();
    await userEvent.click(card("Ficus lyrata"));
    expect(where()).toBe("/collection/species/id-Ficus-lyrata");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("US-POK-09 the entry opens by keyboard", async () => {
    await open();
    card("Aloe vera").focus();
    await userEvent.keyboard("{Enter}");
    expect(where()).toBe("/collection/species/id-Aloe-vera");
  });

  it("US-POK-09 · US-QS-32 · SG-ICON-01 every entry shows a visible tap marker (a lucide chevron icon), not only the hover state", async () => {
    await open();
    // The chevron of the object row (GroupedRow, SG-LIST-03): an icon after the placeholder, never text.
    const marker = card("Ficus lyrata").closest("li")?.querySelector("svg.lucide-chevron-right");
    expect(marker?.tagName.toLowerCase()).toBe("svg");
    expect(marker?.getAttribute("class")).toContain("size-[20px]");
    expect(marker?.getAttribute("class")).not.toContain("after:content");
    expect(marker?.textContent).toBe("");
    expect(marker?.getAttribute("aria-hidden")).toBe("true");
  });
});

describe("US-POK-09 · US-QS-32 the keeper group on top of the species page", () => {
  it("US-QS-32 · F-0218 the catch date once and the plants are the rows of one list, the cultivar chips below", async () => {
    await keeper("id-Ficus-lyrata");
    const rows = ["Gefangen am", "Deine Pflanzen"].map(fact);
    expect(new Set(rows.map((r) => r.parentElement)).size).toBe(1);
    expect(rows.map((r) => r.parentElement?.tagName)).toEqual(["UL", "UL"]);
    expect(valueOf("Gefangen am")).toBe("05.03.2026");
    expect(screen.getByText("'Bambino'")).toBeTruthy();
    expect(screen.getAllByText(/gefangen/i)).toHaveLength(1);
    expect(screen.queryByText(/Status/)).toBeNull();
    expect(screen.queryByText(/Kurztext/)).toBeNull();
  });

  it("US-QS-32 · F-0218 a catch date that is the creation date keeps its approximate sign (P-08)", async () => {
    const created = species("Aloe vera", {
      caughtDate: { date: "2026-03-05", source: "created_at" },
    });
    await keeper("id-Aloe-vera", [created]);
    expect(valueOf("Gefangen am")).toBe("≈ 05.03.2026");
  });

  it("US-QS-32 an unknown catch date says unbekannt (P-08)", async () => {
    await keeper("id-Aloe-vera");
    expect(valueOf("Gefangen am")).toBe("unbekannt");
  });

  it('US-QS-32 · F-0218 with several plants the row "Deine Pflanzen" shows the count and opens the plants, without a lookup', async () => {
    await keeper("id-Ficus-lyrata");
    const link = within(fact("Deine Pflanzen")).getByRole("link");
    expect(link.getAttribute("href")).toBe("/collection?view=plants");
    expect(valueOf("Deine Pflanzen")).toBe("3");
    expect(link.querySelector("svg.lucide-chevron-right")).not.toBeNull();
    expect(
      vi.mocked(fetch).mock.calls.some(([url]) => String(url).includes("/specimens/cards")),
    ).toBe(false);
  });

  it('US-QS-32 · F-0218 with one plant the row "Deine Pflanzen" opens that plant', async () => {
    await keeper("id-Aloe-vera");
    expect(valueOf("Deine Pflanzen")).toBe("1");
    await waitFor(() =>
      expect(within(fact("Deine Pflanzen")).getByRole("link").getAttribute("href")).toBe(
        `/collection/plant/${PLANT_ID}`,
      ),
    );
    const asked = vi.mocked(fetch).mock.calls.map(([url]) => new URL(String(url)));
    const lookup = asked.find((u) => u.pathname === "/specimens/cards");
    expect(lookup?.searchParams.get("species")).toBe("id-Aloe-vera");
  });

  it("US-QS-32 · F-0218 when the plant cannot be read the row still opens the plants, it is never a dead row (P-10)", async () => {
    stubPokedex([aloe], 500);
    view(<SpeciesKeeper api="http://api" token={token} speciesId="id-Aloe-vera" />);
    await screen.findByText("Gefangen am");
    await waitFor(() => expect(vi.mocked(fetch).mock.calls.length).toBeGreaterThan(1));
    expect(within(fact("Deine Pflanzen")).getByRole("link").getAttribute("href")).toBe(
      "/collection?view=plants",
    );
  });

  it("US-POK-09 a species that is not caught has no keeper group", async () => {
    const fetchStub = stubPokedex([aloe]);
    view(<SpeciesKeeper api="http://api" token={token} speciesId="id-Ficus-lyrata" />);
    await waitFor(() => expect(fetchStub).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByText(/werden geladen/)).toBeNull());
    expect(screen.queryByText("Gefangen am")).toBeNull();
    expect(screen.queryByText("Deine Pflanzen")).toBeNull();
  });
});

describe("US-POK-09 the source link of a species", () => {
  it("US-POK-09 opens the outside page in a new tab without opener, with the outside-link mark", () => {
    view(<SpeciesSourceLink href="https://de.wikipedia.org/wiki/Geigenfeige" text="Wikipedia" />);
    const link = screen.getByRole("link", { name: "Wikipedia" });
    expect(link.getAttribute("href")).toBe("https://de.wikipedia.org/wiki/Geigenfeige");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
    expect(link.getAttribute("rel")).toContain("noreferrer");
    expect(link.querySelector("svg.lucide-external-link")).not.toBeNull();
  });
});

describe("US-VAR-02 the caught cultivar entries are reachable from their species", () => {
  const thai = {
    speciesId: "id-thai",
    latinName: "Monstera deliciosa 'Thai Constellation'",
    germanName: null,
    specimenCount: 1,
    caughtDate: { date: "2026-04-02", source: "caught_at" },
  };
  const monstera = species("Monstera deliciosa", {
    specimenCount: 2,
    chips: ["'Half Moon'", "'Thai Constellation'"],
    cultivars: [thai],
  });
  const sorts = () => screen.getByRole("region", { name: "Deine Sorten" });
  const lookups = () =>
    vi
      .mocked(fetch)
      .mock.calls.map(([url]) => new URL(String(url)))
      .filter((u) => u.pathname === "/specimens/cards")
      .map((u) => u.searchParams.get("species"));

  it("US-VAR-02 a caught cultivar is a row under its species and opens the page of its entry", async () => {
    await keeper("id-Monstera-deliciosa", [monstera]);
    const link = within(sorts()).getByRole("link");
    expect(plain(link.textContent ?? "")).toContain("Monstera deliciosa 'Thai Constellation'");
    expect(link.getAttribute("href")).toBe("/collection/species/id-thai");
    await userEvent.click(link);
    expect(where()).toBe("/collection/species/id-thai");
  });

  it("US-VAR-02 a chip without an entry stays, a chip with a row is not said twice", async () => {
    await keeper("id-Monstera-deliciosa", [monstera]);
    expect(screen.getByText("'Half Moon'")).toBeTruthy();
    expect(screen.queryByText("'Thai Constellation'")).toBeNull();
  });

  it("US-VAR-02 a species without a caught cultivar entry has no list of cultivars", async () => {
    await keeper("id-Ficus-lyrata");
    expect(screen.queryByText("Deine Sorten")).toBeNull();
  });

  it("US-VAR-02 the page of the cultivar entry shows its own catch and plant", async () => {
    await keeper("id-thai", [monstera]);
    expect(valueOf("Gefangen am")).toBe("02.04.2026");
    expect(valueOf("Deine Pflanzen")).toBe("1");
    expect(screen.queryByText("Deine Sorten")).toBeNull();
    await waitFor(() => expect(lookups()).toEqual(["id-thai"]));
  });

  it("US-VAR-02 a species whose only plant is a cultivar opens that plant", async () => {
    const onlyThai = { ...monstera, specimenCount: 1 };
    await keeper("id-Monstera-deliciosa", [onlyThai]);
    await waitFor(() =>
      expect(within(fact("Deine Pflanzen")).getByRole("link").getAttribute("href")).toBe(
        `/collection/plant/${PLANT_ID}`,
      ),
    );
    expect(lookups()).toEqual(["id-thai"]);
  });
});
