// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { START_LIST_SOURCE, type FieldSource } from "@pflanzendex/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SpeciesView } from "../species-api";
import { SpeciesProfile } from "./profile-view";
import type { CareSlot } from "./species-parts";

const species: SpeciesView = {
  id: "a1",
  latinName: "Aloe vera",
  genus: "Aloe",
  epithet: "vera",
  cultivar: null,
  germanName: "Echte Aloe",
  englishName: null,
  synonyms: [],
  familyGerman: "Affodillgewächse",
  familyLatin: "Asphodelaceae",
  difficulty: null,
  standardLevel: null,
  lightDemandLux: null,
  softLeaf: false,
  dormancyFrom: null,
  dormancyUntil: null,
  locationHint: null,
  growthMeasure: "height",
  etiolationSigns: null,
  wateringHint: null,
  substrate: null,
  pruning: null,
  growthHacks: null,
  successCriteria: null,
  botanicalStory: null,
  source: null,
  reviewStatus: "reviewed",
  createdBy: "user",
  own: false,
  version: 1,
};

const WIKI_DE = "https://de.wikipedia.org/wiki/Echte_Aloe";
const WIKI_EN = "https://en.wikipedia.org/wiki/Aloe_vera";
const GBIF = "https://www.gbif.org/species/2777724";

/** The link the app gives for an outside source (F-0045). */
const sourceLink = (href: string, text: string) => <a href={href}>{text}</a>;

/** Stands for the licensed credit the app gives for a Wikipedia story (FR-POK-07); its own text is tested in the app. */
const wikipediaCredit = (href: string | null, label: string) => (
  <a href={href ?? undefined}>licensed credit: {label}</a>
);
const WIKI_PARTS = { sourceLink, wikipediaCredit };

/** The value of the row with this label. */
const valueOf = (label: string) =>
  screen.getByText(label, { selector: "dt" }).nextElementSibling?.textContent;

const open = async (tab: string) => {
  await userEvent.click(screen.getByRole("tab", { name: tab }));
  return screen.getByRole("tabpanel");
};

afterEach(cleanup);

describe("US-QS-32 unknown facts of a species are rows, without a fold line (owner decision 2026-12-23, issue 1985)", () => {
  it("US-QS-32 the Steckbrief names each unknown fact in its row", () => {
    render(<SpeciesProfile species={species} />);
    expect(valueOf("Deutscher Name")).toBe("Echte Aloe");
    for (const label of ["Englischer Name", "Lichtbedarf", "Standort-Hinweis"])
      expect(valueOf(label)).toBe("unbekannt");
    expect(screen.queryByText(/Angaben? fehlen?/)).toBeNull();
  });

  it("US-QS-32 · F-0223 the panel of a species tab is no scroll box, so its corner clips no label", () => {
    render(<SpeciesProfile species={species} />);
    const panel = screen.getByRole("tabpanel");
    expect(panel.hasAttribute("data-scroll-region")).toBe(false);
    expect(panel.className).not.toMatch(/overflow-/);
  });
});

describe("US-VAR-01 a source kind this page has no name for is shown by its link (ADR 0026 item 7)", () => {
  // A kind that a newer app version sends and this bundle does not name yet.
  const unknownKind = "garden-club" as unknown as FieldSource["source"];

  it("US-VAR-01 names such a source by the host of its link and links it", async () => {
    const link = "https://plants.example.org/sorte/1";
    const fieldSources = [{ field: "family_latin", source: unknownKind, link }];
    render(<SpeciesProfile species={{ ...species, fieldSources }} parts={{ sourceLink }} />);
    const panel = await open("Herkunft");
    expect(
      within(panel).getByRole("link", { name: "plants.example.org" }).getAttribute("href"),
    ).toBe(link);
    expect(panel.textContent).not.toContain("garden-club");
  });

  it("US-VAR-01 names a source without a usable link Andere Quelle, never by its raw kind", async () => {
    const fieldSources = [{ field: "family_latin", source: unknownKind, link: "kein Link" }];
    render(<SpeciesProfile species={{ ...species, fieldSources }} parts={{ sourceLink }} />);
    const panel = await open("Herkunft");
    expect(panel.textContent).toContain("Quelle: Andere Quelle");
    expect(panel.textContent).not.toContain("garden-club");
  });
});

describe("US-BES-09 the care part of the species page (issue 1985)", () => {
  const edit = <button type="button">Pflegeprofil bearbeiten</button>;

  it("US-BES-09 holds difficulty, light zone and dormancy with the other care facts and the one action", async () => {
    render(
      <SpeciesProfile species={{ ...species, difficulty: 2, standardLevel: 3 }} edit={edit} />,
    );
    const panel = await open("Pflege");
    expect(valueOf("Schwierigkeit")).toBe("Mittel");
    expect(valueOf("Lichtzone")).toBe("Zone 3");
    expect(valueOf("Ruhephase")).toBe("unbekannt");
    expect(valueOf("Substrat")).toBe("unbekannt");
    expect(within(panel).getAllByRole("button")).toHaveLength(1);
  });

  it("US-BES-09 while no care is known, one line and the action", async () => {
    render(<SpeciesProfile species={species} edit={edit} />);
    const panel = await open("Pflege");
    expect(panel.textContent).toBe(
      "Für diese Art ist noch keine Pflege bekannt.Pflegeprofil bearbeiten",
    );
  });

  it("US-BES-09 the app's care part gets the catalog facts without zone and dormancy, the action and the line", async () => {
    const care = vi.fn((s: SpeciesView, slot: CareSlot) => (
      <div>
        <p>Pflege von {s.latinName}</p>
        {slot.edit}
        {slot.nothing}
      </div>
    ));
    render(<SpeciesProfile species={species} edit={edit} parts={{ care }} />);
    const panel = await open("Pflege");
    expect(within(panel).getByText("Pflege von Aloe vera")).toBeTruthy();
    expect(within(panel).getByText("Für diese Art ist noch keine Pflege bekannt.")).toBeTruthy();
    expect(within(panel).getByRole("button", { name: "Pflegeprofil bearbeiten" })).toBeTruthy();
    const labels = care.mock.calls[0]?.[1].catalog.map((f) => f.label);
    expect(labels).toContain("Schwierigkeit");
    expect(labels).not.toContain("Lichtzone");
    expect(labels).not.toContain("Ruhephase");
  });
});

describe("US-POK-09 Herkunft of the species page: genus, family and the sources (issue 1985)", () => {
  it("US-POK-09 shows the genus and one plain line per source, linked by the app", async () => {
    const fieldSources = [
      { field: "family_latin", source: "gbif" as const, link: GBIF },
      { field: "german_name", source: "wikipedia" as const, link: WIKI_DE },
    ];
    render(<SpeciesProfile species={{ ...species, fieldSources }} parts={{ sourceLink }} />);
    const panel = await open("Herkunft");
    expect(valueOf("Gattung")).toBe("Aloe");
    // The German name, the scientific one in italics on the line below (issue 1985).
    expect(valueOf("Familie")).toBe("AffodillgewächseAsphodelaceae");
    expect(within(panel).getByText("Asphodelaceae").tagName).toBe("I");
    expect(
      within(panel).getByRole("link", { name: "GBIF Backbone (CC BY 4.0)" }).getAttribute("href"),
    ).toBe(GBIF);
    expect(within(panel).getByRole("link", { name: "Wikipedia" }).parentElement?.textContent).toBe(
      "Quelle: Wikipedia",
    );
    expect(within(panel).queryByText("Quelle", { selector: "dt" })).toBeNull();
  });

  it("US-BES-12 credits the family from the GBIF Backbone under CC BY 4.0, linked to the species page", async () => {
    const fieldSources = [{ field: "family_latin", source: "gbif" as const, link: GBIF }];
    render(<SpeciesProfile species={{ ...species, fieldSources }} parts={{ sourceLink }} />);
    const panel = await open("Herkunft");
    const credit = within(panel).getByRole("link", { name: "GBIF Backbone (CC BY 4.0)" });
    expect(credit.getAttribute("href")).toBe(GBIF);
    expect(credit.parentElement?.textContent).toBe("Quelle: GBIF Backbone (CC BY 4.0)");
    expect(within(panel).queryByRole("link", { name: "GBIF" })).toBeNull();
  });

  it("US-POK-09 credits a story of a German source directly under it, once", async () => {
    const story = { field: "botanical_story", source: "wikipedia" as const, link: WIKI_DE };
    render(
      <SpeciesProfile
        species={{ ...species, botanicalStory: "Eine alte Heilpflanze.", fieldSources: [story] }}
        parts={{ sourceLink }}
      />,
    );
    await open("Herkunft");
    expect(valueOf("Botanische Story")).toBe("Eine alte Heilpflanze.Quelle: Wikipedia");
    expect(screen.getAllByRole("link", { name: "Wikipedia" })).toHaveLength(1);
  });

  it("FR-POK-07 · US-QS-06 a story from Wikipedia takes the licensed credit of the article, with no second line", async () => {
    const story = { field: "botanical_story", source: "wikipedia" as const, link: WIKI_DE };
    const name = { field: "german_name", source: "wikipedia" as const, link: WIKI_DE };
    const shown = { ...species, botanicalStory: "Eine alte Heilpflanze.", source: WIKI_DE };
    render(
      <SpeciesProfile species={{ ...shown, fieldSources: [story, name] }} parts={WIKI_PARTS} />,
    );
    const panel = await open("Herkunft");
    const credit = within(panel).getByRole("link", { name: "licensed credit: Quelle" });
    expect(credit.getAttribute("href")).toBe(WIKI_DE);
    expect(within(panel).getAllByRole("link")).toEqual([credit]);
    expect(panel.textContent).not.toContain("Wikipedia");
  });

  it("FR-POK-07 · P-05 the licensed credit gets the article without user name and password", async () => {
    const link = "https://name:secret@de.wikipedia.org/wiki/Echte_Aloe";
    const story = { field: "botanical_story", source: "wikipedia" as const, link };
    render(
      <SpeciesProfile
        species={{ ...species, botanicalStory: "Text.", fieldSources: [story] }}
        parts={WIKI_PARTS}
      />,
    );
    await open("Herkunft");
    expect(screen.getByRole("link", { name: "licensed credit: Quelle" }).getAttribute("href")).toBe(
      WIKI_DE,
    );
  });

  it("FR-POK-07 · US-POK-09 a story of another source keeps its plain credit, without the licensed one", async () => {
    const link = "https://de.wikidata.org/wiki/Q1";
    const story = { field: "botanical_story", source: "wikidata" as const, link };
    render(
      <SpeciesProfile
        species={{ ...species, botanicalStory: "Text.", fieldSources: [story] }}
        parts={WIKI_PARTS}
      />,
    );
    await open("Herkunft");
    expect(valueOf("Botanische Story")).toBe("Text.Quelle: Wikidata");
    expect(screen.queryByRole("link", { name: /licensed credit/ })).toBeNull();
  });

  it("US-POK-09 does not show a story of a source that is not German and keeps the link (Q-141)", async () => {
    const story = { field: "botanical_story", source: "wikipedia" as const, link: WIKI_EN };
    render(
      <SpeciesProfile
        species={{ ...species, botanicalStory: "An old healing plant.", fieldSources: [story] }}
        parts={{ sourceLink }}
      />,
    );
    await open("Herkunft");
    expect(screen.queryByText("An old healing plant.")).toBeNull();
    expect(screen.queryByText("Botanische Story")).toBeNull();
    expect(screen.getByRole("link", { name: "Wikipedia" }).getAttribute("href")).toBe(WIKI_EN);
  });

  it("US-POK-09 shows a story that was entered in the app, without a credit", async () => {
    render(<SpeciesProfile species={{ ...species, botanicalStory: "Selbst geschrieben." }} />);
    await open("Herkunft");
    expect(valueOf("Botanische Story")).toBe("Selbst geschrieben.");
    expect(valueOf("Quelle")).toBe("unbekannt");
  });

  it("US-POK-09 never prints the note of the start list (Q-94)", async () => {
    render(<SpeciesProfile species={{ ...species, source: START_LIST_SOURCE }} />);
    const panel = await open("Herkunft");
    expect(panel.textContent).not.toContain("Startkatalog");
    expect(valueOf("Quelle")).toBe("unbekannt");
  });

  it("US-POK-09 never prints the file name a catalog seed wrote as source (Q-94)", async () => {
    render(
      <SpeciesProfile species={{ ...species, source: "catalog seed V001__start-list.json" }} />,
    );
    const panel = await open("Herkunft");
    expect(panel.textContent).not.toContain("catalog seed");
    expect(valueOf("Quelle")).toBe("unbekannt");
  });

  it("US-POK-09 links a web address of the species by its host, without user data, and keeps other text", async () => {
    render(
      <SpeciesProfile
        species={{ ...species, source: "https://name:secret@example.org/aloe" }}
        parts={{ sourceLink }}
      />,
    );
    await open("Herkunft");
    const link = screen.getByRole("link", { name: "example.org" });
    expect(link.getAttribute("href")).toBe("https://example.org/aloe");
    cleanup();

    render(<SpeciesProfile species={{ ...species, source: "Buch, Seite 12" }} />);
    await open("Herkunft");
    expect(screen.getByText("Quelle: Buch, Seite 12")).toBeTruthy();
  });
});

describe("US-POK-09 the parts the app adds to the species page", () => {
  it("US-POK-09 puts the keeper's group above the picture and the app's actions in place of the button", () => {
    const onChoose = vi.fn();
    const parts = {
      keeper: () => <p>Deine Pflanzen</p>,
      add: (s: SpeciesView, onAdd: () => void) => (
        <button type="button" onClick={onAdd}>
          Weitere Pflanze anlegen
        </button>
      ),
    };
    render(<SpeciesProfile species={species} onChoose={onChoose} parts={parts} />);
    const keeper = screen.getByText("Deine Pflanzen");
    const status = screen.getByText("Geprüft");
    expect(keeper.compareDocumentPosition(status) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Pflanze anlegen" })).toBeNull();
    screen.getByRole("button", { name: "Weitere Pflanze anlegen" }).click();
    expect(onChoose).toHaveBeenCalledOnce();
  });

  it("US-POK-09 without the app's actions one tinted button Pflanze anlegen stands there", () => {
    render(<SpeciesProfile species={species} onChoose={vi.fn()} />);
    const button = screen.getByRole("button", { name: "Pflanze anlegen" });
    expect(button.className).toContain("bg-accent");
    expect(button.className).not.toContain("bg-primary");
  });
});
