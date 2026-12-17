// US-QS-14 · ADR 0011 decision 5: the motion rules in tokens.css (route cross-fade, list entry, reduced motion).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("../../../styles/tokens.css", import.meta.url), "utf8");

/** The body of the first rule that starts with `selector` (the text up to its closing brace). */
const ruleOf = (selector: string): string => {
  const start = css.indexOf(selector);
  expect(start, selector).toBeGreaterThan(-1);
  return css.slice(start, css.indexOf("}", start));
};
const SLIDES = ["route-in-trailing", "route-out-leading", "route-in-leading", "route-out-trailing"];
/** The properties that the keyframes of `name` set (`from` and `to` blocks). */
const keyframeProps = (name: string): string[] => {
  const start = css.indexOf(`@keyframes ${name} {`);
  expect(start, name).toBeGreaterThan(-1);
  const body = css.slice(start, css.indexOf("\n}\n", start));
  return [...body.matchAll(/^\s+([a-z-]+):/gm)].map((m) => m[1] as string);
};

describe("US-QS-14 · motion in tokens.css", () => {
  it("US-QS-14 the page is limited to the main content and slides over the slow motion token, for a push and a pop only", () => {
    expect(css).toMatch(
      /:root:is\(\[data-route-transition="push"\], \[data-route-transition="pop"\]\) main \{\s*view-transition-name: page;/,
    );
    expect(css).toMatch(
      /::view-transition-old\(page\),\s*::view-transition-new\(page\) \{[^}]*animation-duration: var\(--motion-slow\);/,
    );
    // A tab switch cuts and the photo has its own marker: neither names `main`, so the page never covers the viewer's backdrop.
    expect(css).not.toMatch(/data-route-transition="(tab|photo)"\] main/);
  });

  it("US-QS-14 SG-MOTION-09 push: the new page comes from the trailing edge, the old one moves a little to the leading edge and dims", () => {
    expect(ruleOf(':root[data-route-transition="push"]::view-transition-new(page)')).toMatch(
      /animation-name: route-in-trailing;/,
    );
    expect(ruleOf(':root[data-route-transition="push"]::view-transition-old(page)')).toMatch(
      /animation-name: route-out-leading;/,
    );
    expect(css).toMatch(
      /@keyframes route-in-trailing \{\s*from \{\s*transform: translateX\(calc\(var\(--route-dir\) \* 100%\)\);/,
    );
    expect(css).toMatch(
      /@keyframes route-out-leading \{\s*to \{\s*opacity: [\d.]+;\s*transform: translateX\(calc\(var\(--route-dir\) \* -[\d.]+%\)\);/,
    );
  });

  it("US-QS-14 SG-MOTION-09 pop: the reverse, and the leaving page lies above the page that comes back", () => {
    expect(ruleOf(':root[data-route-transition="pop"]::view-transition-new(page)')).toMatch(
      /animation-name: route-in-leading;/,
    );
    const old = ruleOf(':root[data-route-transition="pop"]::view-transition-old(page)');
    expect(old).toMatch(/animation-name: route-out-trailing;/);
    expect(old).toMatch(/z-index: 1;/);
    expect(css).toMatch(
      /@keyframes route-out-trailing \{\s*to \{\s*transform: translateX\(calc\(var\(--route-dir\) \* 100%\)\);/,
    );
  });

  it("US-QS-14 the slides move only transform and opacity, so nothing shifts (SG-MOTION-01)", () => {
    for (const name of SLIDES) {
      const props = keyframeProps(name).filter((p) => p !== "from" && p !== "to");
      expect(props, name).toContain("transform");
      expect(
        props.every((p) => p === "transform" || p === "opacity"),
        name,
      ).toBe(true);
    }
  });

  it("US-QS-14 right-to-left mirrors the direction: --route-dir is 1, and -1 where the writing direction is rtl", () => {
    expect(css).toMatch(/:root \{\s*--route-dir: 1;/);
    expect(css).toMatch(/:root:dir\(rtl\) \{\s*--route-dir: -1;/);
    // Every offset of the slides runs through the property, never a fixed sign.
    for (const name of SLIDES) {
      const start = css.indexOf(`@keyframes ${name} {`);
      const body = css.slice(start, css.indexOf("\n}\n", start));
      const offsets = [...body.matchAll(/translateX\(([^;]+)\);/g)].map((m) => m[1]);
      expect(offsets.length, name).toBeGreaterThan(0);
      for (const offset of offsets)
        expect(offset, name).toMatch(/^calc\(var\(--route-dir\) \* -?[\d.]+%\)$/);
    }
  });

  it("US-QS-14 the pages are opaque and do not blend, so the old text never shows through the new page", () => {
    const pages = ruleOf("::view-transition-old(page),\n::view-transition-new(page) {");
    expect(pages).toMatch(/background: var\(--background\);/);
    expect(pages).toMatch(/mix-blend-mode: normal;/);
    // The page slides inside the box of the main region: beside the sidebar it never paints over the navigation.
    expect(css).toMatch(/::view-transition-group\(page\) \{\s*overflow: clip;/);
  });

  it("US-QS-14 SG-MOTION-09 push and pop: the top bar and the tab bar stand still in groups above the page group (issue 2963)", () => {
    // Prettier breaks the long pseudo-element selectors over lines: compare the text on one line, without space inside parentheses.
    const flat = css.replace(/\s+/g, " ").replace(/\( /g, "(").replace(/ \)/g, ")");
    const flatRuleOf = (selector: string): string => {
      const start = flat.indexOf(selector);
      expect(start, selector).toBeGreaterThan(-1);
      return flat.slice(start, flat.indexOf("}", start));
    };
    const marker = ':root:is([data-route-transition="push"], [data-route-transition="pop"])';
    // The top bar is the global header: the bar of a sheet (`data-top-bar`) must not take the name, or two elements share it.
    expect(flatRuleOf(`${marker} [data-global-header] {`)).toContain(
      "view-transition-name: top-bar;",
    );
    expect(flatRuleOf(`${marker} [data-bottom-bar] {`)).toContain(
      "view-transition-name: bottom-bar;",
    );
    expect(flat).not.toMatch(/\[data-top-bar\][^{}]*\{[^}]*view-transition-name/);
    const groups = flatRuleOf(`${marker}::view-transition-group(top-bar)`);
    expect(groups).toContain("::view-transition-group(bottom-bar)");
    expect(groups).toMatch(/animation: none;/);
    // The page group has no z-index (or 0); the bars lie above it, and above the leaving page (z-index 1) of a pop.
    expect(Number(/z-index: (\d+);/.exec(groups)?.[1])).toBeGreaterThan(1);
    expect(ruleOf("::view-transition-group(page) {")).not.toMatch(/z-index/);
    const snapshots = flatRuleOf(`${marker}::view-transition-old(top-bar)`);
    for (const bar of ["top-bar", "bottom-bar"])
      for (const side of ["old", "new"])
        expect(snapshots, `${side} ${bar}`).toContain(`::view-transition-${side}(${bar})`);
    expect(snapshots).toMatch(/animation: none;/);
    expect(snapshots).toMatch(/mix-blend-mode: normal;/);
    // A tab switch and the photo transition do not name the bars.
    expect(flat).not.toMatch(
      /data-route-transition="(tab|photo)"\][^{]*\[data-(global-header|bottom-bar)\]/,
    );
  });

  it("US-QS-14 SG-MOTION-04 the photo group morphs over the slow token, and the page behind it fades with it", () => {
    const rule = ruleOf(':root[data-route-transition="photo"]::view-transition-group(*)');
    expect(rule).toMatch(/animation-duration: var\(--motion-slow\);/);
    expect(rule).toContain(':root[data-route-transition="photo"]::view-transition-old(root)');
    expect(rule).toContain(':root[data-route-transition="photo"]::view-transition-new(root)');
    const fit = ruleOf(':root[data-route-transition="photo"]::view-transition-old(*)');
    expect(fit).toMatch(/object-fit: cover;/);
    expect(fit).toMatch(/height: 100%;/);
  });

  it("US-QS-14 the old and the new page keep their end state until the slide ends, so the old page never flashes back (issue 1641)", () => {
    const body = ruleOf("::view-transition-old(page),\n::view-transition-new(page) {");
    expect(body).toMatch(/animation-fill-mode: both;/);
  });

  it("US-QS-14 reduced motion: the transition pseudo-elements get no duration, the list entry follows the token", () => {
    const reduced = css.slice(css.lastIndexOf("@media (prefers-reduced-motion: reduce)"));
    expect(reduced).toMatch(/::view-transition-old\(\*\)/);
    expect(reduced).toMatch(/animation-duration: 0s !important/);
    expect(css).toMatch(/--animate-list-in: list-in var\(--motion-base\)/);
    expect(css).toMatch(/--motion-base: 0ms/);
  });

  it("US-QS-14 · F13 a sheet and its overlay run the slow motion token, not Vaul's 500 ms default, without !important", () => {
    // Vaul injects its own rules (500 ms on the drawer and the overlay); these selectors are more specific and unlayered.
    const start = css.indexOf("[data-vaul-drawer][data-state],");
    expect(start).toBeGreaterThan(-1);
    const block = css.slice(start, css.indexOf("}", start) + 1);
    expect(block).toContain("[data-vaul-overlay][data-vaul-snap-points][data-state]");
    expect(block).toMatch(/animation-duration: var\(--motion-slow\);/);
    expect(block).not.toContain("!important");
  });

  it("US-QS-14 list entry moves only transform and opacity, so nothing shifts", () => {
    const keyframes = css.slice(css.indexOf("@keyframes list-in"));
    const body = keyframes.slice(0, keyframes.indexOf("\n  }\n") + 5);
    const props = [...body.matchAll(/^\s+([a-z-]+):/gm)].map((m) => m[1]);
    expect(props.filter((p) => p !== "from")).toEqual(["opacity", "transform"]);
  });
});

describe("US-QS-12 · the focus ring under reduced motion in tokens.css", () => {
  // Issue 2687: the 1 ms transition of every element also ran on the box shadow and the outline of a focused element
  // (`transition-property` is `all` unless a class narrows it), so the ring was not painted in the frame where the focus
  // arrived. The keyboard walk of `make a11y-routes` reads the computed `box-shadow` at that moment.
  const rule = (selector: string): string => {
    const start = css.indexOf(`${selector} {`);
    expect(start, selector).toBeGreaterThan(-1);
    return css.slice(start, css.indexOf("}", start));
  };

  it("US-QS-12 with the device setting, a focus-visible element takes no transition, so its ring shows at once", () => {
    const reduced = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce) {\n  :root {"));
    const block = reduced.slice(0, reduced.indexOf("\n}\n"));
    expect(block).toContain("transition-duration: 1ms !important;");
    const focus = css.slice(
      css.indexOf("@media (prefers-reduced-motion: reduce) {\n  :focus-visible {"),
    );
    expect(focus.slice(0, focus.indexOf("}"))).toMatch(/transition-property: none !important;/);
  });

  it("US-QS-12 with 'Bewegung aus', a focus-visible element takes no transition either", () => {
    expect(rule(':root[data-motion="reduced"] :focus-visible')).toMatch(
      /transition-property: none !important;/,
    );
  });

  it("US-QS-12 the rest keeps its 1 ms transitions, so scripts that wait for transitionend still get the event", () => {
    const all = css.slice(css.indexOf(':root[data-motion="reduced"] *,'));
    expect(all.slice(0, all.indexOf("}"))).toMatch(/transition-duration: 1ms !important;/);
    expect(css).not.toMatch(/\n\s*\*,\s*::before,\s*::after \{[^}]*transition-property: none/);
  });
});

describe("US-QS-33 · 'Bewegung aus' in tokens.css", () => {
  it("US-QS-33 the page marked data-motion=reduced gets zero motion tokens and ends every animation and transition at once", () => {
    const start = css.indexOf(':root[data-motion="reduced"] {');
    expect(start).toBeGreaterThan(-1);
    const tokens = css.slice(start, css.indexOf("}", start));
    expect(tokens).toMatch(/--motion-fast: 0ms;/);
    expect(tokens).toMatch(/--motion-base: 0ms;/);
    expect(tokens).toMatch(/--motion-slow: 0ms;/);
    const all = css.slice(css.indexOf(':root[data-motion="reduced"] *,'));
    const body = all.slice(0, all.indexOf("}"));
    expect(body).toContain(':root[data-motion="reduced"] ::before');
    expect(body).toMatch(/animation-duration: 1ms !important;/);
    expect(body).toMatch(/transition-duration: 1ms !important;/);
    expect(body).toMatch(/scroll-behavior: auto !important;/);
  });

  it("US-QS-33 the view transition pseudo-elements get no duration under 'Bewegung aus'", () => {
    expect(css).toMatch(
      /:root\[data-motion="reduced"\]::view-transition-group\(\*\),\s*:root\[data-motion="reduced"\]::view-transition-old\(\*\),\s*:root\[data-motion="reduced"\]::view-transition-new\(\*\) \{\s*animation-duration: 0s !important;/,
    );
  });

  it("US-QS-33 the motion-reduce variant of the classes covers the device setting and the account choice", () => {
    const start = css.indexOf("@custom-variant motion-reduce {");
    expect(start).toBeGreaterThan(-1);
    const block = css.slice(start, css.indexOf("\n}\n", start));
    expect(block).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*@slot;/);
    expect(block).toMatch(/:root\[data-motion="reduced"\] & \{\s*@slot;/);
  });
});
