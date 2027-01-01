// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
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

  describe("US-VAR-01 the sources of the trade names", () => {
    const cited = (name: string, source: "register" | "shop", link: string) => ({
      name,
      source,
      link,
      license: "unbekannt",
      retrievedOn: "2026-12-30",
    });
    const register = "https://register.example.org/thai";
    const shop = "https://shop.example.org/thai";
    const withSources = (
      tradeNames: string[],
      tradeNameSources: ReturnType<typeof cited>[],
    ): SpeciesView => ({ ...cultivar, tradeNames, tradeNameSources });
    const sourced = (species: SpeciesView, embedded = false) =>
      render(
        <MemoryRouter>
          <SpeciesProfile
            species={species}
            embedded={embedded}
            parts={{ sourceLink: (href, text) => <a href={href}>{text}</a> }}
          />
        </MemoryRouter>,
      );
    const section = () => screen.getByRole("region", { name: "Auch verkauft als" });
    /** The rows of the section, one for each source: its names and under them where they come from. */
    const rows = () => within(section()).getAllByRole("listitem");
    const rowTexts = () => rows().map((row) => plain(row.textContent));
    const linkOf = (names: string) =>
      screen.getByText(names).closest("li")?.querySelector("a")?.getAttribute("href");

    it("US-VAR-01 shows the source of each trade name, linked, when they differ", () => {
      sourced(
        withSources(
          ["Monstera Thai", "Thai Stern"],
          [cited("Monstera Thai", "register", register), cited("Thai Stern", "shop", shop)],
        ),
      );
      expect(rowTexts()).toEqual([
        "Monstera Thai Quelle: Sortenregister",
        "Thai Stern Quelle: Händler",
      ]);
      expect(linkOf("Monstera Thai")).toBe(register);
      expect(linkOf("Thai Stern")).toBe(shop);
    });

    it("US-VAR-01 one heading says 'Auch verkauft als' for all sources, a level below the name", () => {
      const two = withSources(
        ["Monstera Thai", "Thai Stern"],
        [cited("Monstera Thai", "register", register), cited("Thai Stern", "shop", shop)],
      );
      sourced(two);
      expect(screen.getAllByText(/Auch verkauft als/)).toHaveLength(1);
      expect(screen.getByRole("heading", { level: 2, name: "Auch verkauft als" })).toBeTruthy();
      cleanup();
      sourced(two, true);
      expect(screen.getByRole("heading", { level: 3, name: "Auch verkauft als" })).toBeTruthy();
    });

    it("US-VAR-01 names with the same source stand together under it once", () => {
      sourced(
        withSources(
          ["Monstera Thai", "Thai Stern"],
          [cited("Monstera Thai", "register", register), cited("Thai Stern", "register", register)],
        ),
      );
      expect(rowTexts()).toEqual(["Monstera Thai, Thai Stern Quelle: Sortenregister"]);
    });

    it("US-VAR-01 two pages of one kind of source are two sources", () => {
      sourced(
        withSources(
          ["Monstera Thai", "Thai Stern"],
          [cited("Monstera Thai", "shop", shop), cited("Thai Stern", "shop", `${shop}/stern`)],
        ),
      );
      expect(linkOf("Monstera Thai")).toBe(shop);
      expect(linkOf("Thai Stern")).toBe(`${shop}/stern`);
    });

    it("US-VAR-01 names without a stored source come last, with the source 'unbekannt' (P-08)", () => {
      sourced(
        withSources(
          ["Alt", "Monstera Thai", "Neu"],
          [cited("Monstera Thai", "register", register)],
        ),
      );
      expect(rowTexts()).toEqual([
        "Monstera Thai Quelle: Sortenregister",
        "Alt, Neu Quelle: unbekannt",
      ]);
      expect(linkOf("Alt, Neu")).toBeUndefined();
    });

    it("US-VAR-01 without any source the names stay one line and no source is named", () => {
      sourced(withSources(["Monstera Thai", "Thai Stern"], []));
      expect(screen.getByText("Auch verkauft als Monstera Thai, Thai Stern")).toBeTruthy();
      expect(screen.queryByRole("heading", { name: "Auch verkauft als" })).toBeNull();
      expect(screen.queryByText(/Quelle/)).toBeNull();
    });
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
