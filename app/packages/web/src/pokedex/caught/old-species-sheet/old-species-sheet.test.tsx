// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { pokedexReadAnswer } from "../../pokedex-page/pokedex-reads-fake";
import { OldSpeciesSheet } from "./old-species-sheet";

const aloe = {
  species: "Aloe vera",
  speciesId: "id-aloe",
  genus: "Aloe",
  chips: [],
  specimenCount: 1,
  caughtDate: { date: null, source: "unknown" },
  germanName: null,
  familyLatin: null,
  familyGerman: null,
  genusSpeciesCount: null,
  source: null,
};
const token = async () => "tok";
function Where() {
  const { pathname, search } = useLocation();
  return <output data-testid="where">{`${pathname}${search}`}</output>;
}
const open = (latin: string, list: string) => {
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(
      async (url) =>
        new Response(
          JSON.stringify(pokedexReadAnswer(new URL(String(url)).pathname, [aloe]) ?? {}),
          { status: 200 },
        ),
    ),
  );
  render(
    <MemoryRouter initialEntries={["/old"]}>
      <Routes>
        <Route
          path="/old"
          element={
            <OldSpeciesSheet api="http://api" token={token} latin={latin} list={list}>
              <p>the list</p>
            </OldSpeciesSheet>
          }
        />
        <Route path="*" element={null} />
      </Routes>
      <Where />
    </MemoryRouter>,
  );
};
const where = () => screen.getByTestId("where").textContent;

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-POK-09 an old link to the species layer", () => {
  it("US-POK-09 lands on the page of that species and keeps the parts of the list", async () => {
    open("Aloe vera", "?view=species");
    await waitFor(() => expect(where()).toBe("/collection/species/id-aloe?view=species"));
  });

  it("US-POK-09 · US-QS-32 a name the keeper has not caught keeps the address and shows the page of the list (P-10)", async () => {
    open("Ficus lyrata", "?view=species");
    expect(await screen.findByText("the list")).toBeTruthy();
    expect(where()).toBe("/old");
  });
});
