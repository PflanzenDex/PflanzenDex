// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CardFacts } from "./card-facts";

afterEach(cleanup);

/** How many of the three stars of a difficulty are filled and how many are outlines, as drawn. */
function drawn(scope: ParentNode = document.body) {
  const stars = [...scope.querySelectorAll("svg.lucide-star")];
  return {
    filled: stars.filter((s) => s.getAttribute("fill") === "currentColor").length,
    outline: stars.filter((s) => s.getAttribute("fill") === "none").length,
  };
}

describe("US-QS-32 the facts of a card front: the light zone, then the difficulty", () => {
  it("US-QS-32 shows exactly two facts, 'Lichtzone N' first and the stars with the word second", () => {
    render(<CardFacts lightZone={2} difficulty={2} />);
    const items = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(items[0]?.textContent).toBe("Lichtzone 2");
    expect(drawn(items[1])).toEqual({ filled: 2, outline: 1 });
    expect(items[1]?.textContent).toContain("Mittel");
  });

  it.each([
    [1, "Leicht"],
    [2, "Mittel"],
    [3, "Schwierig"],
  ] as const)(
    "US-QS-32 · SG-ICON-01 level %i draws that many filled stars of three and names it %s",
    (level, word) => {
      render(<CardFacts lightZone={3} difficulty={level} />);
      expect(drawn()).toEqual({ filled: level, outline: 3 - level });
      expect(screen.getByText(word)).toBeTruthy();
    },
  );

  it("US-QS-32 · SG-ICON-01 the stars are icons, not text glyphs: no '★' or '☆' stands in for a mark", () => {
    render(<CardFacts lightZone={2} difficulty={2} />);
    expect(document.body.textContent).not.toMatch(/[★☆]/);
  });

  it("US-QS-14 · US-QS-32 the stars are hidden from assistive technology and a visually hidden text reads the level", () => {
    render(<CardFacts lightZone={2} difficulty={2} />);
    for (const star of document.querySelectorAll("svg.lucide-star"))
      expect(star.closest("[aria-hidden='true']")).not.toBeNull();
    expect(screen.getByText("Schwierigkeit 2 von 3").className).toContain("sr-only");
    expect(document.querySelector("[aria-label]")).toBeNull();
  });

  it("US-QS-32 · US-ENT-01 · P-08 both facts unknown are one chip that names both, so they cost one row (issue 3316)", () => {
    render(<CardFacts lightZone={null} difficulty={null} />);
    const items = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(items.map((item) => item.textContent)).toEqual([
      "Lichtzone und Schwierigkeit unbekannt",
    ]);
    expect(drawn()).toEqual({ filled: 0, outline: 0 });
  });

  it.each([
    [null, 2, ["Lichtzone unbekannt", "Mittel"]],
    [3, null, ["Lichtzone 3", "Schwierigkeit unbekannt"]],
  ] as const)(
    "US-QS-32 · P-08 one unknown fact (zone %s, difficulty %s) keeps a chip of its own",
    (lightZone, difficulty, texts) => {
      render(<CardFacts lightZone={lightZone} difficulty={difficulty} />);
      const items = within(screen.getByRole("list")).getAllByRole("listitem");
      expect(items).toHaveLength(2);
      for (const [i, text] of texts.entries()) expect(items[i]?.textContent).toContain(text);
    },
  );

  it("US-QS-32 · SG-TYPE-04 a fact may wrap inside the card at large text (no nowrap, never wider than the card)", () => {
    render(<CardFacts lightZone={2} difficulty={2} />);
    for (const item of screen.getAllByRole("listitem")) {
      const chip = item.firstElementChild as HTMLElement;
      expect(chip.className).toContain("whitespace-normal");
      expect(chip.className).toContain("max-w-full");
    }
  });
});
