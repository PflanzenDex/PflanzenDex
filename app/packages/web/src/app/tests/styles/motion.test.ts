// US-QS-14 · ADR 0011 decision 5: the motion rules in tokens.css (route cross-fade, list entry, reduced motion).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("../../../styles/tokens.css", import.meta.url), "utf8");

describe("US-QS-14 · motion in tokens.css", () => {
  it("US-QS-14 the cross-fade is limited to the main content and uses the slow motion token", () => {
    expect(css).toMatch(/:root\[data-route-transition\] main \{\s*view-transition-name: page;/);
    expect(css).toMatch(
      /::view-transition-old\(page\),\s*::view-transition-new\(page\) \{\s*animation-duration: var\(--motion-slow\);/,
    );
  });

  it("US-QS-14 the old and the new page keep their end state until the cross-fade ends, so the old page never flashes back (issue 1641)", () => {
    const rule = css.slice(
      css.indexOf("::view-transition-old(page),\n::view-transition-new(page) {"),
    );
    const body = rule.slice(0, rule.indexOf("}"));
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
