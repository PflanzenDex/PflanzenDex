// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import { plain } from "@/shared/testing/plain-text";
import type { SpeciesView } from "../../species-api";
import { SpeciesProfile } from "../profile-view";

// US-VAR-01: the page of a cultivar entry names the names it is sold as and links its species.
const cultivar: SpeciesView = {
  id: "c1",
  latinName: "Monstera deliciosa 'Thai Constellation'",
  genus: "Monstera",
  epithet: "deliciosa",
  cultivar: "Thai Constellation",
  germanName: null,
  englishName: null,
  synonyms: ["Monstera Thai"],
  tradeNames: ["Monstera Thai", "Thai Stern"],
  parentSpecies: { id: "p1", latinName: "Monstera deliciosa" },
  familyGerman: "Aronstabgewächse",
  familyLatin: "Araceae",
  difficulty: 1,
  standardLevel: 2,
  lightDemandLux: 15000,
  softLeaf: false,
  dormancyFrom: null,
  dormancyUntil: null,
  locationHint: null,
  growthMeasure: "height",
  etiolationSigns: "Triebe werden lang.",
  wateringHint: null,
  substrate: null,
  pruning: null,
  growthHacks: null,
  successCriteria: "Kompakter Wuchs.",
  botanicalStory: null,
  source: null,
  reviewStatus: "reviewed",
  createdBy: "user",
  own: false,
  version: 1,
};

const page = (species: SpeciesView, tab?: "collection" | "discover") =>
  render(
    <MemoryRouter>
      <SpeciesProfile species={species} {...(tab ? { tab } : {})} />
    </MemoryRouter>,
  );
const speciesLink = () => screen.getByRole("link", { name: /Monstera deliciosa/ });

afterEach(cleanup);

describe("US-VAR-01 the species page of a cultivar entry", () => {
  it("US-VAR-01 shows the name with the cultivar, every trade name and a link to the species", () => {
    page(cultivar);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain(
      "Monstera deliciosa 'Thai Constellation'",
    );
    expect(screen.getByText("Auch verkauft als Monstera Thai, Thai Stern")).toBeTruthy();
    expect(plain(speciesLink().textContent)).toContain("Art");
    expect(speciesLink().getAttribute("href")).toBe("/discover/species/p1");
  });

  it("US-VAR-03 an entry that took over others says under which names it was listed before, for good", () => {
    page({
      ...cultivar,
      formerNames: ["Monstera deliciosa 'Alt'", "Monstera deliciosa 'Älter'"],
    });
    expect(plain(screen.getByText(/Früher als/, { selector: "p" }).textContent)).toBe(
      "Früher als Monstera deliciosa 'Alt', Monstera deliciosa 'Älter' geführt",
    );
  });

  it("US-VAR-03 an entry that took over nothing carries no such line", () => {
    page({ ...cultivar, formerNames: [] });
    expect(screen.queryByText(/Früher als/)).toBeNull();
  });

  it("US-VAR-01 the link keeps the tab the page was opened from", () => {
    page(cultivar, "collection");
    expect(speciesLink().getAttribute("href")).toBe("/collection/species/p1");
  });

  it("US-VAR-01 a species entry names no trade names and links nothing", () => {
    page({
      ...cultivar,
      latinName: "Monstera deliciosa",
      cultivar: null,
      tradeNames: [],
      parentSpecies: null,
    });
    expect(screen.queryByText(/Auch verkauft als/)).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("US-VAR-01 the origin part lists no synonyms of a cultivar: they stand above as trade names", async () => {
    page(cultivar);
    await userEvent.click(screen.getByRole("tab", { name: "Herkunft" }));
    expect(screen.queryByText("Synonyme")).toBeNull();
    expect(screen.getByText("Gattung")).toBeTruthy();
  });
});
