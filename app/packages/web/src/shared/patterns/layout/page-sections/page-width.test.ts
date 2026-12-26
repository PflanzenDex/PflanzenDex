// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/** The `src` folder, found from this file (shared/patterns/layout/page-sections). */
const SRC = fileURLToPath(new URL("../../../../", import.meta.url));

/** The plot of a chart keeps a width of its own, and so do the two loading pictures that have its shape (SG-SHAPE-10). */
const PLOTS = [
  "care/measure/measurement-header/growth-chart/growth-chart.tsx",
  "care/plant-detail/plant-growth-page/plant-growth-page.skeleton.tsx",
  "collection/plants-screen/plant-layers/plant-layer/plant-layer.skeleton.tsx",
];

const sources = () =>
  readdirSync(SRC, { recursive: true, encoding: "utf8" })
    .filter((f) => /\.tsx?$/.test(f) && !/\.(test|stories|play)\.tsx?$/.test(f))
    .map((f) => relative(SRC, join(SRC, f)).split(sep).join("/"));

describe("US-QS-15 · SG-SHAPE-10 every page has one width (issue 3171)", () => {
  it("US-QS-15 no page, form or loading picture sets a column of 576 px of its own", () => {
    const own = sources().filter((file) =>
      /\bmax-w-xl\b/.test(readFileSync(join(SRC, file), "utf8")),
    );
    expect(own.sort()).toEqual(PLOTS);
  });
});
