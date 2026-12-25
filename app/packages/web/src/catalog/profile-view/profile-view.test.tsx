// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import type { Species } from "@pflanzendex/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SpeciesProfile } from "./profile-view";

const species: Species = {
  id: "a1",
  latinName: "Dracaena trifasciata",
  genus: "Dracaena",
  epithet: "trifasciata",
  cultivar: null,
  germanName: "Bogenhanf",
  englishName: null,
  synonyms: [],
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

/** The action bar and the two parts of the profile around it: the header above, the facts below. */
function parts() {
  // The bar is the box around the row of the actions.
  const button = screen.getByRole("button", { name: "Pflanze anlegen" });
  const bar = button.parentElement?.parentElement as HTMLElement;
  return {
    bar,
    header: bar.previousElementSibling as HTMLElement,
    facts: bar.nextElementSibling as HTMLElement,
  };
}

/** A second action beside the default one. */
const again = <button type="button">Erneut vorschlagen</button>;

describe("NFR-13 the action bar of the profile at a larger text size (issue 1217)", () => {
  afterEach(() => cleanup());

  it("NFR-13 the bar sits in the flow between the header and the facts, so no part of the profile lies under it", () => {
    render(<SpeciesProfile species={species} onChoose={vi.fn()} repropose={again} />);
    const { bar, header, facts } = parts();
    expect(header.contains(screen.getByRole("heading", { level: 1 }))).toBe(true);
    expect(facts.contains(screen.getByRole("tablist"))).toBe(true);
    expect(bar.contains(screen.getByRole("button", { name: "Erneut vorschlagen" }))).toBe(true);
    expect(bar.parentElement?.parentElement?.tagName.toLowerCase()).toBe("article");
  });

  it("NFR-13 the bar is not sticky or fixed, so no class of the profile pins it over a part of it", () => {
    render(<SpeciesProfile species={species} onChoose={vi.fn()} />);
    const { bar } = parts();
    expect(bar.className).not.toMatch(/\b(sticky|fixed|absolute)\b/);
    expect(bar.closest("article")?.querySelectorAll("[class*='sticky']")).toHaveLength(0);
  });

  it("US-QS-32 · SG-LIST-02 the header has its natural height and no box of its own: the page scrolls, the bar follows the header in the flow", () => {
    render(<SpeciesProfile species={species} onChoose={vi.fn()} />);
    const { header, facts } = parts();
    expect(header.className).not.toContain("max-h-[40%]");
    expect(header.className).not.toContain("overflow-y-auto");
    expect(header.closest("[data-scroll-region]")).toBeNull();
    expect(facts.className).not.toContain("overflow-y-auto");
  });

  it("US-QS-32 · SG-SHAPE-02 · SG-BTN-08 · NFR-13 the action is as wide as its whole label, so a pill holds one line and two stack when they do not fit side by side (issue 1875)", () => {
    render(<SpeciesProfile species={species} onChoose={vi.fn()} repropose={again} />);
    const { bar } = parts();
    const choose = within(bar).getByRole("button", { name: "Pflanze anlegen" });
    const classes = choose.className.split(" ");
    expect(classes).toContain("min-w-fit");
    expect(classes).toContain("flex-1");
    // `fit-content`, not `nowrap`: a label longer than the whole row wraps in its button and the page does not scroll sideways.
    expect(classes).not.toContain("whitespace-nowrap");
    expect(classes).not.toContain("min-w-0");
    expect(classes).not.toContain("min-w-min");
    expect(classes).toContain("min-h-[44px]"); // SG-BTN-07: 44 px
    expect(bar.textContent).toBe("Erneut vorschlagenPflanze anlegen");
  });
});

const back = { label: "Zurück zur Sammlung", onBack: vi.fn() };

/** The bar of the profile in the pane and the scroll region below it (US-QS-32, DS-59). */
const pane = () => ({
  bar: document.querySelector("[data-pane-bar]") as HTMLElement | null,
  body: document.querySelector("[data-pane-body]") as HTMLElement | null,
});

describe("US-QS-32 · SG-HEAD-04 · DS-59 the profile in the side pane has its own title bar", () => {
  afterEach(() => cleanup());

  it("US-QS-32 the bar holds the way back and the species name as the one heading, and it stands above the scroll region of the page", () => {
    render(<SpeciesProfile species={species} onChoose={vi.fn()} back={back} embedded />);
    const { bar, body } = pane();
    expect(bar).not.toBeNull();
    expect(body).not.toBeNull();
    const title = screen.getByRole("heading", { level: 2, name: "Bogenhanf" });
    expect(bar?.contains(title)).toBe(true);
    expect(bar?.contains(screen.getByRole("button", { name: "Zurück zur Sammlung" }))).toBe(true);
    // The bar is the first part of the profile, before the region that scrolls (it never scrolls away).
    expect(bar?.nextElementSibling).toBe(body);
    expect(bar?.closest("[data-scroll-region]")).toBeNull();
    expect(body?.hasAttribute("data-scroll-region")).toBe(true);
    expect(body?.className).toContain("overflow-y-auto");
    expect(bar?.className).toContain("shrink-0");
    expect(bar?.className).not.toMatch(/\b(sticky|fixed|absolute)\b/);
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
  });

  it("US-QS-32 each name stands once in the head: the German one in the bar, the scientific one in italics below it", () => {
    render(<SpeciesProfile species={species} onChoose={vi.fn()} back={back} embedded />);
    const { bar, body } = pane();
    const latin = screen.getByText("Dracaena trifasciata");
    expect(latin.classList.contains("italic")).toBe(true);
    expect(body?.contains(latin)).toBe(true);
    expect(bar?.textContent).toContain("Bogenhanf");
    expect(bar?.textContent).not.toContain("Dracaena trifasciata");
    expect(screen.getAllByRole("heading")).toHaveLength(1);
  });

  it("US-QS-32 · US-POK-09 the region holds the keeper's catch, the photo, the status, the actions and the facts, and nothing else of the page", () => {
    render(
      <SpeciesProfile
        species={species}
        onChoose={vi.fn()}
        back={back}
        embedded
        parts={{ keeper: () => <p>Gefangen am 3. Mai 2026</p> }}
      />,
    );
    const { bar, body } = pane();
    expect(body?.contains(screen.getByRole("button", { name: "Pflanze anlegen" }))).toBe(true);
    expect(body?.contains(screen.getByText("Gefangen am 3. Mai 2026"))).toBe(true);
    expect(body?.contains(screen.getByRole("tablist"))).toBe(true);
    expect(body?.contains(screen.getByText("Geprüft"))).toBe(true);
    expect(bar?.querySelectorAll("button")).toHaveLength(1);
  });

  it("US-QS-32 a notice of the page (a saved proposal) stands first in the region, under the bar", () => {
    render(
      <SpeciesProfile
        species={species}
        onChoose={vi.fn()}
        back={back}
        embedded
        notice={<p role="status">Vorschlag gesichert.</p>}
      />,
    );
    const { bar, body } = pane();
    const note = screen.getByRole("status");
    expect(body?.firstElementChild?.firstElementChild).toBe(note);
    expect(note.nextElementSibling?.textContent).toBe("Dracaena trifasciata");
    expect(bar?.contains(note)).toBe(false);
  });

  it("US-QS-32 a page of its own has no pane bar and no scroll region of its own: its header flows in the page", () => {
    render(<SpeciesProfile species={species} onChoose={vi.fn()} back={back} />);
    expect(pane().bar).toBeNull();
    expect(pane().body).toBeNull();
    expect(screen.getByRole("heading", { level: 1, name: "Bogenhanf" })).toBeTruthy();
  });

  it("US-QS-32 the bar keeps the way back at the leading edge, 44 px, and its own horizontal padding of the card edge", () => {
    render(<SpeciesProfile species={species} onChoose={vi.fn()} back={back} embedded />);
    const { bar } = pane();
    expect(bar?.className).toContain("border-b");
    expect(bar?.className).toContain("px-4");
    expect(bar?.querySelector("[data-page-header]")?.className).toContain("min-h-[44px]");
  });
});

describe("US-QS-21 · SG-TYPE-08 the German name leads the profile heading (issue 2175)", () => {
  afterEach(() => cleanup());

  it("SG-TYPE-06 with a German name it is the heading and the scientific name stands in italics below the header", () => {
    render(<SpeciesProfile species={species} onChoose={vi.fn()} />);
    const title = screen.getByRole("heading", { level: 1, name: "Bogenhanf" });
    expect(title.querySelector("i")).toBeNull();
    const latin = screen.getByText("Dracaena trifasciata");
    expect(latin.classList.contains("italic")).toBe(true);
    expect(title.compareDocumentPosition(latin) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("P-08 without a German name the scientific name is the one heading, in italics, and stands once", () => {
    for (const germanName of [null, "Dracaena trifasciata"]) {
      const { unmount } = render(<SpeciesProfile species={{ ...species, germanName }} />);
      const title = screen.getByRole("heading", { level: 1, name: "Dracaena trifasciata" });
      expect(title.querySelector("i")?.textContent).toBe("Dracaena trifasciata");
      expect(screen.getAllByText("Dracaena trifasciata")).toHaveLength(1);
      unmount();
    }
  });
});

describe("US-QS-32 · SG-COLOR-04 the hints of the profile are facts, not warnings (issue 2174)", () => {
  afterEach(() => cleanup());

  it("US-QS-32 · SG-COLOR-04 an own proposal of a genus alone says so in muted lines: no amber box, no border, no alert", () => {
    const proposal = { ...species, reviewStatus: "proposal", own: true, epithet: null } as Species;
    render(<SpeciesProfile species={proposal} onChoose={vi.fn()} />);
    for (const text of [/nur für dich sichtbar/, /Nur die Gattung ist angegeben/]) {
      const hint = screen.getByText(text);
      expect(hint.className).not.toMatch(/warning|border/);
      expect(hint.className).toContain("text-muted-foreground");
    }
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("US-POK-03 the picture of the species at the top of the profile", () => {
  it("US-POK-03 the wired picture gets the species and stands before the status", () => {
    const picture = vi.fn((s: Species) => <p>Bild {s.latinName}</p>);
    render(<SpeciesProfile species={species} onChoose={vi.fn()} picture={picture} />);
    const shown = screen.getByText(`Bild ${species.latinName}`);
    const row = shown.parentElement;
    expect(row?.firstElementChild).toBe(shown);
    expect(row?.childElementCount).toBe(2);
  });

  it("US-POK-03 the photo slot is the fallback the picture may show instead", () => {
    const fallbacks: ReactNode[] = [];
    render(
      <SpeciesProfile
        species={species}
        onChoose={vi.fn()}
        picture={(_, fallback) => {
          fallbacks.push(fallback);
          return fallback;
        }}
      />,
    );
    expect(fallbacks.length).toBeGreaterThan(0);
    expect(fallbacks[0]).toBeTruthy();
  });
});
