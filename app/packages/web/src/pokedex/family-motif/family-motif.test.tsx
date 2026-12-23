// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { FamilyMotif, motifOf } from "./family-motif";
import table from "./family-motif.json";

afterEach(cleanup);

const MOTIFS = [...new Set([...Object.values(table.families), table.fallback])];

/** The rendered silhouette of one family. */
const drawn = (family: string | null) =>
  render(<FamilyMotif family={family} />).container.firstElementChild as HTMLElement;

describe("US-POK-01 · FR-POK-10 the silhouette of a plant family", () => {
  it("US-POK-01 a listed family has its own motif", () => {
    expect(motifOf("Cactaceae")).toBe("cactus");
    expect(motifOf("Araceae")).toBe("arum");
    expect(motifOf("Passifloraceae")).toBe("tendril-leaf");
    expect(drawn("Cactaceae").getAttribute("data-motif")).toBe("cactus");
  });

  it("US-POK-01 an unlisted family, an unknown family and a name of the object prototype read as the sprout", () => {
    expect(motifOf("Moraceae")).toBe("sprout");
    expect(motifOf(null)).toBe("sprout");
    expect(motifOf("constructor")).toBe("sprout");
  });

  it("FR-POK-10 every motif of the mapping is drawn as a one-colour shape of its own", () => {
    const shapes = MOTIFS.map((motif) => {
      const family = Object.entries(table.families).find(([, m]) => m === motif)?.[0] ?? null;
      const svg = drawn(family).querySelector("svg");
      expect(svg?.getAttribute("viewBox")).toBe("0 0 512 512");
      expect(svg?.outerHTML).not.toContain("fill=");
      return svg?.outerHTML;
    });
    expect(new Set(shapes).size).toBe(11);
  });

  it("US-POK-01 the silhouette is decoration in the muted tone, filled with the text colour", () => {
    const silhouette = drawn("Orchidaceae");
    expect(silhouette.getAttribute("aria-hidden")).toBe("true");
    expect(silhouette.className).toContain("bg-muted");
    expect(silhouette.className).toContain("text-muted-foreground");
    expect(silhouette.className).toContain("[&>svg]:fill-current");
  });
});
