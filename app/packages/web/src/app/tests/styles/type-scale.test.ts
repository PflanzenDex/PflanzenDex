// US-QS-32 · SG-TYPE-01 to SG-TYPE-04 (HIG foundation 3 of 4, issue 2779): the type scale is the HIG text styles in rem, the weights
// are 400 and 600 (700 only for the large title), and no source uses a size or a weight outside them. The contrast of every
// colour pair is in style-contrast.test.ts; the other tokens are in style-tokens.test.ts.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("../../../styles/tokens.css", import.meta.url), "utf8");
/** First declaration of `--name` in the stylesheet. */
const decl = (name: string): string | undefined =>
  [...css.matchAll(/--([\w-]+):\s*([^;]+);/g)].find((m) => m[1] === name)?.[2]?.trim();

/** Folders that hold no source of ours. */
const SKIPPED = new Set([
  "node_modules",
  "dist",
  "coverage",
  "test-results",
  "playwright-report",
  ".cache",
]);
/** Every source file below `dir`: stories included, tests, specs and their helpers left out (they name classes to check them). */
function appSources(dir: URL): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory() && SKIPPED.has(entry.name)) return [];
    const at = new URL(entry.isDirectory() ? `${entry.name}/` : entry.name, dir);
    if (entry.isDirectory()) return appSources(at);
    return /\.[cm]?[tj]sx?$/.test(entry.name) &&
      !/\.(test|spec|selftest|test-helpers)\.[cm]?[tj]sx?$/.test(entry.name)
      ? [at.pathname]
      : [];
  });
}
/** Every package of the app (web, e2e, api, core, db), so a class in a story, a fixture or a check is found too. */
const PACKAGES = new URL("../../../../", import.meta.url);
const sources = appSources(PACKAGES).map((file) => ({
  name: file.slice(file.indexOf("/packages/") + 10),
  text: readFileSync(file, "utf8"),
}));
/** The files whose text matches `pattern`, as `name` (without the comment lines, so a rule's own explanation is no offender). */
const offenders = (pattern: RegExp): string[] =>
  sources
    .filter(({ text }) =>
      text.split("\n").some((line) => !/^\s*(\/\/|\*|\/\*)/.test(line) && pattern.test(line)),
    )
    .map(({ name }) => name);

describe("US-QS-32 · SG-TYPE-02 the type scale is the HIG text styles in rem", () => {
  it("US-QS-32 · SG-TYPE-02 the steps are Caption 12, Footnote 13, Subheadline 15, Body 17, Title 2 22 and Large Title 34 px, in rem", () => {
    const steps = ["xs", "label", "sm", "base", "xl", "large-title"].map((n) => decl(`text-${n}`));
    expect(steps).toEqual([
      "0.75rem",
      "0.8125rem",
      "0.9375rem",
      "1.0625rem",
      "1.375rem",
      "2.125rem",
    ]);
    expect(steps.every((value) => value?.endsWith("rem"))).toBe(true);
  });

  it("US-QS-32 · SG-TYPE-02 only these steps exist: the default steps of the theme are removed", () => {
    expect(css).toContain("--text-*: initial;");
    for (const name of ["lg", "2xl", "3xl", "4xl", "5xl"])
      expect(decl(`text-${name}`)).toBeUndefined();
  });

  it("US-QS-32 · SG-TYPE-02 body text is Body, 17 px, with the running-text line height", () => {
    const base = /@layer base\s*{([\s\S]*?)\n}/.exec(css)?.[1] ?? "";
    expect(/body\s*{[^}]*font-size:\s*1\.0625rem/.test(base)).toBe(true);
    expect(decl("text-base--line-height")).toBe("1.4");
  });

  it("US-QS-32 · SG-TYPE-03 no step is below 12 px, and the titles keep the tight line height", () => {
    for (const name of ["xs", "label", "sm", "base", "xl", "large-title"]) {
      expect(parseFloat(decl(`text-${name}`) ?? "0")).toBeGreaterThanOrEqual(0.75);
    }
    expect(decl("text-xl--line-height")).toBe("1.25");
    expect(decl("text-large-title--line-height")).toBe("1.2");
  });

  it("US-QS-32 · SG-TYPE-04 no source uses a size outside the steps: no removed step and no arbitrary text size", () => {
    expect(offenders(/\btext-(lg|2xl|3xl|4xl|5xl|6xl)\b/)).toEqual([]);
    expect(offenders(/\btext-\[[\d.]+(px|rem|em)\]/)).toEqual([]);
  });
});

describe("US-QS-32 · SG-TYPE-01 the weights are 400 and 600, and 700 is for the large title only", () => {
  it("US-QS-32 · SG-TYPE-01 no source uses a weight other than normal and semibold, except bold in the one large-title class", () => {
    expect(offenders(/\bfont-(thin|extralight|light|medium|extrabold|black)\b/)).toEqual([]);
    const bold = sources.filter(({ text }) => /\bfont-bold\b/.test(text)).map(({ name }) => name);
    expect(bold).toEqual(["web/src/shared/patterns/navigation/nav-item.ts"]);
    const nav = sources.find(({ name }) => name === bold[0])?.text ?? "";
    expect(nav.match(/font-bold/g)).toHaveLength(1);
    expect(nav).toContain('export const largeTitleText = "text-large-title font-bold";');
  });

  it("US-QS-32 · SG-TYPE-01 emphasis is 600: b, strong and th are set in the base layer, so the browser's bolder (700) never draws", () => {
    const base = /@layer base\s*{([\s\S]*?)\n}/.exec(css)?.[1] ?? "";
    expect(/\bb,\s*strong,\s*th\s*{[^}]*font-weight:\s*600/.test(base)).toBe(true);
    // A tag that carries a weight of its own does not need the rule, but none may ask for more than 600.
    expect(offenders(/<(strong|b|th)\b[^>]*font-bold/)).toEqual([]);
  });

  it("US-QS-32 · SG-TYPE-01 the variable font carries 400, 600 and 700 in one file (no extra weight is loaded)", () => {
    expect(css).toMatch(/font-weight:\s*300 900/);
    expect(css.match(/@font-face/g)).toHaveLength(1);
  });
});

describe("US-QS-32 · SG-HEAD-03 a screen has three heading levels: the page title, section headers and row titles", () => {
  it("US-QS-32 · SG-HEAD-03 no section heading (h2 to h6) is set at title size: sections are Headline (17 px semibold)", () => {
    expect(offenders(/<h[2-6]\b[^>]*className=["{`][^>]*\btext-(xl|large-title)\b/)).toEqual([]);
    expect(offenders(/\bconst H2 = "[^"]*\btext-(xl|large-title)\b/)).toEqual([]);
  });

  it("US-QS-32 · SG-HEAD-03 a section heading (h2 to h6) is Headline, 17 px: none is set smaller, unless it is for assistive technology only", () => {
    expect(
      offenders(/^(?!.*sr-only).*<h[2-6]\b[^>]*className=["{`][^>]*\btext-(sm|xs|label)\b/),
    ).toEqual([]);
  });

  it("US-QS-32 · SG-HEAD-03 the large title class is used by the header of a tab start page only", () => {
    const users = sources
      .filter(({ text }) => /\blargeTitle(Text)?\b|text-large-title/.test(text))
      .map(({ name }) => name)
      .sort();
    expect(users).toEqual([
      "web/src/app/destinations/account-area/account-area.tsx",
      "web/src/shared/patterns/navigation/nav-item.ts",
      "web/src/shared/patterns/navigation/page-header/large-title/large-title.tsx",
      "web/src/shared/patterns/navigation/page-header/page-title/page-title.tsx",
    ]);
  });
});
