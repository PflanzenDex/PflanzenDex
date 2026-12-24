// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import type { CaughtSpecies } from "@pflanzendex/core";
import { expectWholeParts } from "@/shared/testing/meta-parts";
import { plain } from "@/shared/testing/plain-text";
import { SpeciesRow } from "./pokedex-cards";

afterEach(cleanup);

const species = {
  species: "Phalaenopsis amabilis",
  speciesId: "s1",
  source: null,
  genus: "Phalaenopsis",
  chips: [],
  specimenCount: 1,
  caughtDate: { date: "2026-09-07", source: "caught_at" },
  germanName: "Schmetterlingsorchidee",
  familyLatin: null,
  familyGerman: null,
  genusSpeciesCount: null,
  difficulty: null,
} as CaughtSpecies;

const classesOf = (el: HTMLElement) => el.className.split(" ");

describe("US-QS-32 a caught species row hyphenates its German name, never its scientific name (issue 2366)", () => {
  it("US-QS-32 with a German name the name is hyphens-auto and the scientific name on the meta line is hyphens-manual", () => {
    render(
      <MemoryRouter>
        <SpeciesRow c={species} />
      </MemoryRouter>,
    );
    const name = screen.getByText("Schmetterlingsorchidee");
    expect(classesOf(name)).toContain("hyphens-auto");
    expect(classesOf(screen.getByText("Phalaenopsis amabilis"))).toContain("hyphens-manual");
  });

  it("US-QS-32 without a German name the scientific name is the title, hyphens-manual inside the hyphenating title", () => {
    render(
      <MemoryRouter>
        <SpeciesRow c={{ ...species, germanName: null }} />
      </MemoryRouter>,
    );
    const latin = screen.getByText("Phalaenopsis amabilis");
    expect(latin.tagName).toBe("I");
    expect(classesOf(latin)).toContain("hyphens-manual");
    expect(classesOf(latin.parentElement as HTMLElement)).toContain("hyphens-auto");
  });
});

describe("US-QS-15 SG-TYPE-05 the meta line of a caught species breaks only between its parts (issue 2675)", () => {
  it("US-QS-15 the scientific name and the family are one part each", () => {
    render(
      <MemoryRouter>
        <SpeciesRow
          c={{ ...species, familyGerman: "Orchideengewächse", familyLatin: "Orchidaceae" }}
        />
      </MemoryRouter>,
    );
    const meta = screen.getByText("Phalaenopsis amabilis").closest("[data-meta-part]");
    expectWholeParts(meta?.parentElement as HTMLElement, [
      "Phalaenopsis amabilis ·",
      "Orchideengewächse",
    ]);
  });
});

describe("US-QS-32 SG-LIST-03 the meta line of a caught species row is its family, one line (issue 1912)", () => {
  const withFamily = {
    ...species,
    familyGerman: "Orchideengewächse",
    familyLatin: "Orchidaceae",
  } as CaughtSpecies;
  const metaOf = (container: HTMLElement) =>
    plain(container.querySelector("[data-row-meta]")?.textContent);

  it("US-QS-32 the German family name follows the scientific name, and the catch date is not on the row", () => {
    const { container } = render(
      <MemoryRouter>
        <SpeciesRow c={withFamily} />
      </MemoryRouter>,
    );
    expect(metaOf(container)).toBe("Phalaenopsis amabilis · Orchideengewächse");
    expect(container.textContent).not.toContain("gefangen");
  });

  it("US-QS-32 without a German family name the Latin one stands in", () => {
    const { container } = render(
      <MemoryRouter>
        <SpeciesRow c={{ ...withFamily, familyGerman: null }} />
      </MemoryRouter>,
    );
    expect(metaOf(container)).toBe("Phalaenopsis amabilis · Orchidaceae");
  });

  it("US-QS-32 an unknown family leaves no part on the line, never a placeholder (P-08)", () => {
    const { container } = render(
      <MemoryRouter>
        <SpeciesRow c={species} />
      </MemoryRouter>,
    );
    expect(metaOf(container)).toBe("Phalaenopsis amabilis");
  });

  it("US-QS-32 without a German name the scientific name is the title and the family the only meta part", () => {
    const { container } = render(
      <MemoryRouter>
        <SpeciesRow c={{ ...withFamily, germanName: null }} />
      </MemoryRouter>,
    );
    expect(screen.getAllByText("Phalaenopsis amabilis")).toHaveLength(1);
    expect(metaOf(container)).toBe("Orchideengewächse");
  });

  it("US-QS-32 under the heading of its family the row does not repeat the family", () => {
    const { container } = render(
      <MemoryRouter>
        <SpeciesRow c={withFamily} showFamily={false} />
      </MemoryRouter>,
    );
    expect(metaOf(container)).toBe("Phalaenopsis amabilis");
  });
});
