// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import { ObjectRow } from "@/shared/lists/object-row/object-row";
import { expectWholeParts } from "@/shared/testing/meta-parts";
import { plain } from "@/shared/testing/plain-text";
import { familyLines, familyOf, speciesLines, speciesLinesOr } from "./species-name.lines";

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

describe("US-POK-09 issue 1985 familyLines: the family where both of its names are shown", () => {
  it("US-POK-09 issue 1985 gives the German name and the scientific one in italics for the line below", () => {
    const { name, scientific } = familyLines("Maulbeergew\u00e4chse", "Moraceae");
    expect(name).toBe("Maulbeergew\u00e4chse");
    render(<p>{scientific}</p>);
    expect(screen.getByText("Moraceae").tagName).toBe("I");
  });

  it("US-POK-09 issue 1985 P-08 has no second line without two different names", () => {
    expect(familyLines(null, "Moraceae")).toEqual({ name: "Moraceae", scientific: undefined });
    expect(familyLines("Maulbeergew\u00e4chse", null)).toEqual({
      name: "Maulbeergew\u00e4chse",
      scientific: undefined,
    });
    expect(familyLines("Moraceae", "Moraceae")).toEqual({
      name: "Moraceae",
      scientific: undefined,
    });
    expect(familyLines(null, null)).toEqual({ name: null, scientific: undefined });
  });
});

describe("US-QS-32 · SG-TYPE-08 speciesLinesOr: a species whose scientific name may be unknown", () => {
  it("US-QS-32 · SG-TYPE-08 with both names it is the rule of speciesLines, the extras behind the scientific name", () => {
    const { title, meta } = speciesLinesOr("Art unbekannt", "Aloe vera", "Echte Aloe", "Anna");
    render(
      <MemoryRouter>
        <ObjectRow title={title} meta={meta} onClick={() => undefined} />
      </MemoryRouter>,
    );
    expect(screen.getByText("Echte Aloe").closest("i")).toBeNull();
    expect(screen.getByText("Aloe vera").tagName).toBe("I");
    expect(screen.getByRole("button").textContent).toContain("Anna");
  });

  it("US-QS-32 · SG-TYPE-08 without a scientific name the title is the German name, else the unknown text, and the meta line holds the extras only (P-08)", () => {
    expect(speciesLinesOr("Art unbekannt", null, "Echte Aloe", "Anna")).toEqual({
      title: "Echte Aloe",
      meta: "Anna",
    });
    expect(speciesLinesOr("Art unbekannt", null, null)).toEqual({
      title: "Art unbekannt",
      meta: undefined,
    });
  });
});
