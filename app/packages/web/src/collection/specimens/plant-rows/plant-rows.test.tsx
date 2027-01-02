// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import type { SpecimenCard } from "@pflanzendex/core";
import { PlantRows } from "./plant-rows";

afterEach(cleanup);

const card = {
  id: "s1",
  name: "Bogenhanf – Ableger",
  marker: "Ableger",
  speciesName: "Bogenhanf",
  speciesLatinName: "Dracaena trifasciata",
  speciesGermanName: "Bogenhanf",
  location: "Bad",
} as unknown as SpecimenCard;

function show(shown: SpecimenCard) {
  render(
    <MemoryRouter>
      <PlantRows
        cards={[shown]}
        isChosen={() => false}
        onToggle={() => undefined}
        disabled={false}
        pageSize={10}
      />
    </MemoryRouter>,
  );
  return screen.getByRole("checkbox").closest("label") as HTMLElement;
}

const linesOf = (row: HTMLElement) =>
  [...(row.querySelector("[data-check-text]")?.children ?? [])].map((line) =>
    // `metaParts` joins a dot to the part before it with a no-break space.
    line.textContent?.replaceAll("\u00a0", " "),
  );

describe("US-BES-17 US-BES-20 SG-TYPE-08 a picker row titles a plant as the Sammlung does", () => {
  it("US-BES-20 a plant with its own name shows that name as the title and the species on the meta line", () => {
    expect(linesOf(show(card))).toEqual(["Ableger", "Bogenhanf · Bad"]);
  });

  it("US-BES-17 a plant without its own name is titled by its species, which the meta line does not repeat", () => {
    const row = show({
      ...card,
      name: "Dracaena trifasciata",
      marker: null,
      speciesName: "Dracaena trifasciata",
      speciesGermanName: null,
      location: null,
    });
    expect(linesOf(row)).toEqual(["Dracaena trifasciata", "Standort unbekannt"]);
    expect(row.querySelector("i")?.textContent).toBe("Dracaena trifasciata");
  });

  it("US-BES-20 a species without a German name stands in italics on the meta line", () => {
    const row = show({ ...card, speciesGermanName: null });
    expect(linesOf(row)).toEqual(["Ableger", "Dracaena trifasciata · Bad"]);
    expect(row.querySelector("i")?.textContent).toBe("Dracaena trifasciata");
  });
});
