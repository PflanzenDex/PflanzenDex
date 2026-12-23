import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createTailwindMerge, extendTailwindMerge } from "tailwind-merge";
import { MERGE_CONFIG } from "./merge-config";

const SRC = join(__dirname, "..", "..", "..");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? sourceFiles(join(dir, e.name))
      : /\.(tsx?|css)$/.test(e.name) && !/\.test\./.test(e.name)
        ? [join(dir, e.name)]
        : [],
  );
}

/** Every word in a string literal of the sources; most are no class, which both merges leave alone. */
function words(): string[] {
  const found = new Set<string>();
  for (const file of sourceFiles(SRC))
    for (const m of readFileSync(file, "utf8").matchAll(/["'`]([^"'`\n]{2,400})["'`]/g))
      for (const w of (m[1] ?? "").split(/\s+/))
        if (/^[!a-z0-9[:-][^\s"'`;{}]*$/i.test(w) && w.length < 80) found.add(w);
  return [...found];
}

const full = extendTailwindMerge({
  extend: { classGroups: { "font-size": [{ text: ["label"] }] } },
});
const small = createTailwindMerge(() => MERGE_CONFIG);

describe("class merge table (US-QS-14, DS-31)", () => {
  it("US-QS-14 · the reduced table merges every class of the app like the full tailwind-merge config", () => {
    // "from-font" is the value of `decoration-from-font`, no class of its own.
    const classes = words().filter((w) => w !== "from-font" && full(`${w} ${w}`) === w);
    expect(classes.length).toBeGreaterThan(100);
    const missing = classes.filter((w) => small(`${w} ${w}`) !== w);
    // A class listed here has a group in the tailwind-merge default config that merge-config.ts lacks: copy it over.
    expect(missing).toEqual([]);
  });

  it("US-QS-14 · classes of the same group resolve to the last one, others stay", () => {
    expect(small("p-2 px-4 text-sm text-label text-primary leading-5")).toBe(
      full("p-2 px-4 text-sm text-label text-primary leading-5"),
    );
    expect(small("bg-card hover:bg-muted bg-primary")).toBe("hover:bg-muted bg-primary");
    expect(small("text-sm text-label")).toBe("text-label");
  });
});

// Issue 3146: without their own groups, `border-x` and `border-y` read as the colours "x" and "y" and a later colour drops them.
describe("class merge table keeps the borders of one axis (US-QS-15, DS-31, issue 3146)", () => {
  it.each([
    "border-x border-transparent",
    "border-y border-transparent",
    "border-x-4 border-transparent",
    "border-y-4 border-transparent",
    "border-x-[3px] border-x-primary",
  ])("US-QS-15 keeps the width in %s", (input) => {
    expect(small(input)).toBe(input);
    expect(full(input)).toBe(input);
  });

  it.each([
    ["border-x-4 border-x-2", "border-x-2"],
    ["border-y-4 border-y-2", "border-y-2"],
    ["border-x border-x-0", "border-x-0"],
    ["border-y-2 border-y", "border-y"],
  ])("US-QS-15 a later width of the same axis wins in %s", (input, merged) => {
    expect(small(input)).toBe(merged);
    expect(full(input)).toBe(merged);
  });

  it.each([
    // The width of all sides and of one side against the width of an axis.
    "border border-x",
    "border-x border",
    "border-y-4 border-2",
    "border-2 border-y-4",
    "border-l-4 border-x-2",
    "border-x-2 border-l-4",
    "border-r-4 border-x-2",
    "border-t-4 border-y-2",
    "border-y-2 border-t-4",
    "border-b-4 border-y-2",
    "border-t-4 border-x-2",
    "border-x-2 border-y-4",
    // The colour of all sides and of one side against the colour of an axis.
    "border-x-primary border-transparent",
    "border-transparent border-x-primary",
    "border-y-[CanvasText] border-border",
    "border-border border-y-[CanvasText]",
    "border-x-primary border-x-transparent",
    "border-x-primary border-y-transparent",
    "border-x-primary border-l-border",
    "border-l-border border-x-primary",
    "border-r-border border-x-primary",
    "border-t-card border-y-primary",
    "border-b-card border-y-primary",
    "border-y-primary border-t-card",
    // Forced colors and variants, as the app writes them.
    "forced-colors:border-x-[CanvasText] forced-colors:border-[CanvasText]",
    "forced-colors:border-[CanvasText] forced-colors:border-x-[CanvasText]",
    "forced-colors:border-x-[CanvasText] forced-colors:border-l-[Highlight]",
    "[&>li]:border-x [&>li]:border-transparent [&>li]:forced-colors:border-x-[CanvasText]",
    "page-bar:border-y-4 page-bar:border-transparent",
  ])("US-QS-15 merges %s like the full config", (input) => {
    expect(small(input)).toBe(full(input));
  });
});
