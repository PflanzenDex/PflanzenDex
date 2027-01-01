// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { walkOrderOf, walkRowId } from "@/shared/patterns/navigation/walk/walk-order";
import { PokedexPage } from "../pokedex-page/pokedex-page";
import { pokedexReadAnswer } from "../pokedex-page/pokedex-reads-fake";

/** The order the row passed to the page it opened. */
function Passed() {
  const { state } = useLocation();
  return <span data-testid="order">{JSON.stringify(walkOrderOf(state))}</span>;
}

const idOf = (name: string) => name.toLowerCase().replace(" ", "-");
const species = (name: string, extra: Record<string, unknown> = {}) => ({
  species: name,
  speciesId: idOf(name),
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
  species("Ficus lyrata", { ...moraceae, difficulty: 2 }),
  species("Ficus elastica", moraceae),
  species("Aloe vera", { familyLatin: "Asphodelaceae", difficulty: 1 }),
];

const open = async (url: string) => {
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (input) =>
      Promise.resolve(
        new Response(
          JSON.stringify(pokedexReadAnswer(new URL(String(input)).pathname, caught) ?? {}),
          { status: 200 },
        ),
      ),
    ),
  );
  render(
    <MemoryRouter initialEntries={[url]}>
      <Passed />
      <PokedexPage api="http://api" token={async () => "tok"} />
    </MemoryRouter>,
  );
  await screen.findByRole("heading", { level: 1, name: "Arten" });
};
const row = (name: string) => document.querySelector(`[data-species="${name}"]`) as HTMLElement;
const shownIds = () =>
  [...document.querySelectorAll("[data-species]")].map((el) =>
    idOf(el.getAttribute("data-species") ?? ""),
  );
const passed = () => JSON.parse(screen.getByTestId("order").textContent ?? "null") as string[];

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-QS-34 the species lists of the Sammlung pass their order to the species page", () => {
  it.each([
    ["the flat list", "/"],
    ["the families", "/?sort=family"],
    ["the difficulty order with its unknown section", "/?sort=difficulty"],
  ])("US-QS-34 %s passes every species in the shown order", async (_, url) => {
    await open(url);
    const shown = shownIds();
    expect(shown).toHaveLength(3);

    await userEvent.click(within(row("Ficus lyrata")).getByRole("button"));

    expect(passed()).toEqual(shown);
    expect(document.getElementById(walkRowId("ficus-lyrata"))).not.toBeNull();
  });

  it("US-QS-34 a search narrows the order to the shown species", async () => {
    await open("/?q=ficus");

    await userEvent.click(within(row("Ficus lyrata")).getByRole("button"));

    expect(passed()).toEqual(["ficus-elastica", "ficus-lyrata"]);
  });
});
