import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import table from "./family-motif.json";

const spec = readFileSync(
  new URL("../../../../../../docs/specs/product/08-pokedex.md", import.meta.url),
  "utf8",
);

/** The rows of the spec table of US-POK-01: the motif as a file name and its families; the sprout row is the fallback. */
function specRows(): { motif: string; families: string }[] {
  const start = spec.indexOf("Family silhouettes (FR-POK-10)");
  const section = spec.slice(start, spec.indexOf("\n### ", start));
  return section
    .split("\n")
    .filter((line) => line.startsWith("|"))
    .slice(2)
    .map((line) => {
      const [name = "", families = ""] = line
        .split("|")
        .slice(1)
        .map((cell) => cell.trim());
      return { motif: name.toLowerCase().replaceAll(" ", "-"), families };
    });
}

describe("US-POK-01 · FR-POK-10 the mapping is the one of the spec", () => {
  it("FR-POK-10 every family of the spec table has the motif of its row and there is no other one", () => {
    const rows = specRows();
    const listed = rows.filter((r) => r.motif !== table.fallback);
    expect(listed.length).toBeGreaterThan(0);
    const expected = Object.fromEntries(
      listed.flatMap((r) => r.families.split(",").map((family) => [family.trim(), r.motif])),
    );
    expect(table.families).toEqual(expected);
  });

  it("US-POK-01 the fallback for an unlisted or unknown family is the sprout row of the spec", () => {
    expect(table.fallback).toBe("sprout");
    expect(specRows().at(-1)).toEqual({
      motif: "sprout",
      families: "every other family and an unknown family",
    });
  });
});
