// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import { ObjectRow } from "@/shared/lists/object-row/object-row";
import { expectWholeParts } from "@/shared/testing/meta-parts";
import { plain } from "@/shared/testing/plain-text";
import { familyOf, speciesLines, speciesText } from "./species-name.lines";

afterEach(cleanup);

/** The helper's lines in a real row: what a keeper reads is what the row shows (US-QS-32, SG-LIST-03). */
function row(scientific: string, german: string | null, ...extra: (string | null | undefined)[]) {
  const { title, meta } = speciesLines(scientific, german, ...extra);
  return render(
    <MemoryRouter>
      <ObjectRow title={title} meta={meta} onClick={() => undefined} />
    </MemoryRouter>,
  );
}

describe("US-QS-32 speciesLines: the one SG-TYPE-08 rule for the title and the meta line of a species row", () => {
  it("US-QS-32 with a German name the title is the German name, upright, and the scientific name leads the meta line in italics", () => {
    row("Aglaonema commutatum", "Kolbenfaden");
    const title = screen.getByText("Kolbenfaden");
    expect(title.closest("i")).toBeNull();
    const latin = screen.getByText("Aglaonema commutatum");
    expect(latin.tagName).toBe("I");
    expect(latin.className).toContain("hyphens-manual");
    // The meta line is the scientific name alone, the one part that stays whole.
    expect(plain(latin.parentElement?.textContent)).toBe("Aglaonema commutatum");
  });

  it("US-QS-32 further meta parts follow the scientific name, each one a whole part of the one meta line", () => {
    const { container } = row("Aglaonema commutatum", "Kolbenfaden", "Aronstabgewächse", "Beet");
    expectWholeParts(
      screen.getByText("Aglaonema commutatum").closest("[data-meta-part]")
        ?.parentElement as HTMLElement,
      ["Aglaonema commutatum ·", "Aronstabgewächse ·", "Beet"],
      "Aglaonema commutatum · Aronstabgewächse · Beet",
    );
    // The name of the row reads in the order it shows: the title, then the meta line (WCAG 2.5.3).
    expect(plain(container.textContent)).toBe(
      "Kolbenfaden Aglaonema commutatum · Aronstabgewächse · Beet",
    );
  });

  it("US-QS-32 without a German name the scientific name is the one italic title and the meta line holds only the extra parts", () => {
    const { container } = row("Aloe vera", null, "Affodillgewächse");
    const title = screen.getByText("Aloe vera");
    expect(title.tagName).toBe("I");
    expect(title.className).toContain("hyphens-manual");
    // The name stands once: the title does not come back on the meta line.
    expect(screen.getAllByText("Aloe vera")).toHaveLength(1);
    expect(plain(container.textContent)).toBe("Aloe vera Affodillgewächse");
  });

  it("US-QS-32 without a German name and without extra parts the row has no meta line at all", () => {
    const { container } = row("Aloe vera", null);
    expect(container.querySelector("[data-row-meta]")).toBeNull();
  });

  it("US-QS-32 a German name equal to the scientific one counts as none (F-0067): the name stands once, italic", () => {
    const { meta } = speciesLines("Monstera adansonii", "Monstera adansonii");
    expect(meta).toBeUndefined();
    row("Monstera adansonii", "Monstera adansonii");
    expect(screen.getAllByText("Monstera adansonii")).toHaveLength(1);
  });

  it("US-QS-32 an empty or missing extra part is left out, never shown as a gap or as a dot (P-08, P-10)", () => {
    const { container } = row(
      "Ficus lyrata",
      "Geigenfeige",
      null,
      "",
      undefined,
      "Maulbeergewächse",
    );
    expect(plain(container.textContent)).toBe("Geigenfeige Ficus lyrata · Maulbeergewächse");
  });
});

describe("US-QS-32 speciesText: the visible text of a species row as one string, for the label that adds a word to it (WCAG 2.5.3)", () => {
  const cases: [string, string | null, (string | null | undefined)[]][] = [
    ["Aglaonema commutatum", "Kolbenfaden", []],
    ["Aglaonema commutatum", "Kolbenfaden", ["Aronstabgewächse", "Beet"]],
    ["Ficus lyrata", "Geigenfeige", [null, "", undefined, "Maulbeergewächse"]],
    ["Aloe vera", null, []],
    ["Aloe vera", null, ["Affodillgewächse"]],
    ["Monstera adansonii", "Monstera adansonii", ["Aronstabgewächse"]],
  ];

  it.each(cases)(
    "US-QS-32 %s / %s %j is the text its row shows, in the order it shows it",
    (scientific, german, extra) => {
      const { container } = row(scientific, german, ...extra);
      expect(speciesText(scientific, german, ...extra)).toBe(plain(container.textContent));
    },
  );
});

describe("US-QS-32 familyOf: the family as the keeper reads it, German first, never invented (P-08)", () => {
  it("US-QS-32 the German family name leads, the Latin one stands in when there is none", () => {
    expect(familyOf("Maulbeergewächse", "Moraceae")).toBe("Maulbeergewächse");
    expect(familyOf(null, "Moraceae")).toBe("Moraceae");
    expect(familyOf("", "Moraceae")).toBe("Moraceae");
  });

  it("US-QS-32 an unknown family is null, so the row shows no part for it", () => {
    expect(familyOf(null, null)).toBeNull();
    expect(familyOf("", "")).toBeNull();
    expect(familyOf(undefined, undefined)).toBeNull();
  });
});
