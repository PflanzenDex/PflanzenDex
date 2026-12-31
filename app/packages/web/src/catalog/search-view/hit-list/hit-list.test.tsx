// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import userEvent from "@testing-library/user-event";
import type { SpeciesHit } from "@pflanzendex/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { plain } from "@/shared/testing/plain-text";
import { expectWholeParts } from "@/shared/testing/meta-parts";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { HitList, type MoreHits } from "./hit-list";

// A catalog hit is an object row (US-QS-32, SG-LIST-03, SG-TYPE-08): the German name leads, the scientific name in italics and the
// family make the meta line; the difficulty stays on the page of the species (owner decision 2026-12-15, F-0243). At 360 px the
// meta line wraps and breaks only between its parts (issues 2606 and 2632).
const hit = (extra: Partial<SpeciesHit> = {}): SpeciesHit =>
  ({
    id: "s1",
    latinName: "Adiantum raddianum",
    germanName: "Frauenhaarfarn",
    familyGerman: "Saumfarngewächse",
    familyLatin: "Pteridaceae",
    difficulty: null,
    reviewStatus: "reviewed",
    hit: null,
    ...extra,
  }) as SpeciesHit;

function list(hits: readonly SpeciesHit[], onOpen = vi.fn()) {
  render(
    <MemoryRouter>
      <HitList hit={hits} onOpen={onOpen} resetKey="" />
    </MemoryRouter>,
  );
  return onOpen;
}
/** The one row of the list: its button. */
const rowOf = () => within(screen.getByRole("grid", { name: "Treffer" })).getByRole("button");

beforeEach(() => setViewportWidth(360));
afterEach(cleanup);

describe("US-QS-32 a catalog hit is an object row (F-0243, SG-LIST-03, SG-TYPE-08)", () => {
  it("US-QS-32 the German name leads, upright; the scientific name is italic and leads the meta line, then the family", () => {
    list([hit()]);
    const row = rowOf();
    const german = within(row).getByText("Frauenhaarfarn");
    expect(german.closest("i")).toBeNull();
    expect(within(row).getByText("Adiantum raddianum").tagName).toBe("I");
    expect(plain(row.textContent)).toBe("Frauenhaarfarn Adiantum raddianum · Saumfarngewächse");
  });

  it("US-QS-32 · P-08 the family is the German name, else the Latin one; an unknown family leaves the scientific name alone on the meta line", () => {
    list([
      hit(),
      hit({ id: "s2", familyGerman: null }),
      hit({ id: "s3", familyGerman: null, familyLatin: null }),
    ]);
    const rows = within(screen.getByRole("grid", { name: "Treffer" })).getAllByRole("button");
    expect(rows.map((r) => plain(r.textContent))).toEqual([
      "Frauenhaarfarn Adiantum raddianum · Saumfarngewächse",
      "Frauenhaarfarn Adiantum raddianum · Pteridaceae",
      "Frauenhaarfarn Adiantum raddianum",
    ]);
  });

  it("US-QS-32 · P-08 a row never shows the difficulty, known or unknown (owner decision 2026-12-15)", () => {
    list([hit({ difficulty: 2 }), hit({ id: "s2", difficulty: null })]);
    expect(screen.queryByText(/Schwierigkeit/)).toBeNull();
    expect(screen.queryByText(/unbekannt/)).toBeNull();
  });

  it("US-QS-32 without a German name the scientific name is the one italic title and the family is the meta line", () => {
    list([hit({ germanName: null })]);
    const row = rowOf();
    expect(within(row).getAllByText("Adiantum raddianum")).toHaveLength(1);
    expect(within(row).getByText("Adiantum raddianum").tagName).toBe("I");
    expect(plain(row.textContent)).toBe("Adiantum raddianum Saumfarngewächse");
  });

  it("US-QS-32 every row has the drawn placeholder (no photo is invented, P-08), one chevron and opens the species on a tap", async () => {
    const onOpen = list([hit()]);
    const row = rowOf();
    expect(row.querySelector("img")).toBeNull();
    expect(row.querySelector(":scope > span svg")).not.toBeNull();
    const chevrons = row.querySelectorAll(":scope > svg");
    expect(chevrons).toHaveLength(1);
    expect(chevrons[0]?.getAttribute("aria-hidden")).toBe("true");
    expect(row.textContent).not.toContain("›");
    await userEvent.click(row);
    expect(onOpen).toHaveBeenCalledWith("s1");
  });

  it("US-QS-32 the name of the row is its visible text: the content names it, no extra label (WCAG 2.5.3)", () => {
    list([hit()]);
    expect(rowOf().getAttribute("aria-label")).toBeNull();
    // The name holds the scientific name, so a search for it by name finds the one row; it does not start with it.
    expect(screen.getByRole("button", { name: /Adiantum raddianum/ })).toBe(rowOf());
    expect(rowOf().textContent?.startsWith("Frauenhaarfarn")).toBe(true);
  });

  it("US-QS-32 the hits stand in one flat group of object rows, no card around each row (SG-SHAPE-03)", () => {
    list([hit(), hit({ id: "s2" })]);
    const items = within(screen.getByRole("grid", { name: "Treffer" })).getAllByRole("row");
    expect(items).toHaveLength(2);
    for (const item of items)
      expect(item.querySelector(":scope > [role=gridcell] > [data-object-row]")).not.toBeNull();
    expect(screen.getByRole("grid", { name: "Treffer" }).className).toContain("rounded-t-card");
  });
});

describe("US-QS-32 · US-QS-15 the meta line of a catalog hit breaks only between its parts (issue 2632)", () => {
  it("US-QS-32 · US-QS-15 at 360 px the scientific name and the family are one part each, so a name never breaks inside", () => {
    list([hit()]);
    const parts = expectWholeParts(
      rowOf(),
      ["Adiantum raddianum ·", "Saumfarngewächse"],
      "Adiantum raddianum · Saumfarngewächse",
    );
    // The dot ends the first part (after a no-break space), so a line never starts with it.
    expect(parts[0]?.textContent?.endsWith(" ·")).toBe(true);
    expect(parts[1]?.textContent?.trimStart().startsWith("·")).toBe(false);
    expect(parts[0]?.querySelector("i")?.textContent).toBe("Adiantum raddianum");
  });

  it("US-QS-15 a fact found by another name is its own part after the family", () => {
    list([hit({ hit: { field: "synonym", display: "Venushaar" } })]);
    expectWholeParts(rowOf(), [
      "Adiantum raddianum ·",
      "Saumfarngewächse ·",
      "Gefunden über Synonym: Venushaar",
    ]);
  });

  it("US-VAR-01 a hit on a trade name says under which other name the entry is sold, not a synonym", () => {
    list([
      hit({
        latinName: "Monstera deliciosa 'Thai Constellation'",
        germanName: null,
        familyGerman: null,
        familyLatin: null,
        hit: { field: "trade", display: "Thai Stern" },
      }),
    ]);
    expect(plain(rowOf().textContent)).toContain("Auch verkauft als Thai Stern");
    expect(screen.queryByText(/Synonym/)).toBeNull();
  });

  it("US-QS-15 a fact found by the own Latin or German name is self-evident and not repeated", () => {
    list([
      hit({ hit: { field: "latin", display: "Adiantum raddianum" } }),
      hit({ id: "s2", hit: { field: "german", display: "Frauenhaarfarn" } }),
    ]);
    expect(screen.queryByText(/Gefunden über/)).toBeNull();
  });

  it("US-BES-10 · P-10 an own proposal or a rejected one says its status as a part of the meta line, also when it was found by a synonym", () => {
    list([
      hit({ reviewStatus: "proposal" }),
      hit({ id: "s2", reviewStatus: "rejected", hit: { field: "english", display: "Maidenhair" } }),
    ]);
    const rows = within(screen.getByRole("grid", { name: "Treffer" })).getAllByRole("button");
    expect(plain(rows[0]?.textContent)).toBe(
      "Frauenhaarfarn Adiantum raddianum · Saumfarngewächse · Vorschlag, nur für dich sichtbar",
    );
    expect(plain(rows[1]?.textContent)).toContain("Gefunden über englischen Namen: Maidenhair");
    expect(plain(rows[1]?.textContent)).toContain("Zurückgewiesen, nur für dich sichtbar");
  });

  it("US-QS-15 the line keeps its classes: small muted text that breaks a long word as a last resort", () => {
    list([hit()]);
    const line = rowOf().querySelector("[data-row-meta]");
    expect(line?.className.split(" ")).toEqual(
      expect.arrayContaining(["text-sm", "text-muted-foreground"]),
    );
  });
});

// The list scrolls and clips what lies outside its rows: a ring with an offset reaches 4 px out and loses its
// top and its sides (issue 2650, DS-37). The ring of an object row is inset. jsdom has no layout, so the class check stands for it; the story `catalog/HitList`
// (`FocusRingInScrollingList`) measures the real boxes in the browser run.
describe("US-QS-15 the focus ring of a catalog hit stays inside its row (issue 2650, WCAG 2.4.7)", () => {
  it("US-QS-15 the ring is inset and has no offset: it lies inside the box that the scrolling list clips", () => {
    list([hit()]);
    expect(rowOf().className.split(" ")).toEqual(
      expect.arrayContaining(["focus-visible:ring-2", "focus-visible:ring-inset"]),
    );
  });
});

describe("FR-BES-24 the catalog hits load in parts while the keeper scrolls", () => {
  const rows = (n: number) =>
    Array.from({ length: n }, (_, i) => hit({ id: `s${i}`, latinName: `Species ${i + 1}` }));
  const parts = (over: Partial<MoreHits> = {}) => ({
    available: true,
    loading: false,
    onMore: vi.fn(),
    onRetry: vi.fn(),
    ...over,
  });
  /** The list with its next part; jsdom has no IntersectionObserver, so the end of the list counts as reached. */
  const paged = (hits: readonly SpeciesHit[], more: MoreHits) =>
    render(
      <MemoryRouter>
        <HitList hit={hits} onOpen={vi.fn()} resetKey="" more={more} />
      </MemoryRouter>,
    );
  const rowsShown = () => within(screen.getByRole("grid", { name: "Treffer" })).getAllByRole("row");

  it("FR-BES-24 when a next part follows and the end of the list is reached, the next part is asked for once", () => {
    const more = parts();
    paged(rows(3), more);
    expect(more.onMore).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/^Das waren alle/)).toBeNull();
  });

  it("FR-BES-24 when no part follows, nothing more is asked for and the loaded hits are the whole list", () => {
    const more = parts({ available: false });
    paged(rows(3), more);
    expect(more.onMore).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(rowsShown()).toHaveLength(3);
  });

  it("FR-BES-24 while a part is on its way it is not asked for again", () => {
    const more = parts({ loading: true });
    paged(rows(3), more);
    expect(more.onMore).not.toHaveBeenCalled();
    expect(rowsShown()).toHaveLength(3);
  });

  it("FR-BES-24 · P-10 a failed part keeps the loaded hits, says so with its cause and offers Erneut versuchen; the part is not asked for again by itself", async () => {
    const more = parts({ failure: "Keine Verbindung zum Server." });
    paged(rows(3), more);
    expect(more.onMore).not.toHaveBeenCalled();
    expect(rowsShown().filter((li) => li.querySelector("[data-object-row]"))).toHaveLength(3);
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain("Der Rest konnte nicht geladen werden.");
    expect(alert.textContent).toContain("Keine Verbindung zum Server.");
    await userEvent.click(screen.getByRole("button", { name: "Erneut versuchen" }));
    expect(more.onRetry).toHaveBeenCalledTimes(1);
  });

  it("FR-BES-24 without a next part to ask for (the picker lists) the list holds every hit it is given and has no loader or retry row", () => {
    list(rows(5));
    expect(rowsShown()).toHaveLength(5);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("button", { name: "Erneut versuchen" })).toBeNull();
  });
});
