import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * "Daten und Datenschutz" is the pilot of the layout parts (US-QS-15, issue 3121): its page, its download layer and the
 * explanation of the deletion hold their distances through `PageSections` and `Stack`, never through a class of their own.
 * A list indent (`pl-5`) and the padding of a box are no distance between blocks and stay.
 */
const PILOT = {
  "privacy-section.tsx": "<PageSections>",
  "../export-card/export-card.tsx": "<Stack>",
  "../deletion-card/what-happens/what-happens.tsx": "<Stack dense>",
};

const read = (file: string) => readFileSync(new URL(file, import.meta.url), "utf8");
const DISTANCE = /\b(?:gap|gap-x|gap-y|space-x|space-y|mt|mb|my)-\d/;

describe("US-QS-15 · the pilot page holds no distance of its own", () => {
  for (const [file, part] of Object.entries(PILOT)) {
    it(`US-QS-15 · ${file} uses ${part} and sets no distance between blocks`, () => {
      const source = read(file);
      expect(source).toContain(part);
      expect(source).not.toMatch(DISTANCE);
    });
  }
});
