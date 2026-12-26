import type { JSHandle, Page } from "@playwright/test";
import { shortOf } from "./fit.short";
import type { Content, Layout } from "./judge.types";

// The content boxes of the frame, for the one-screen gate (issue 2645, #2637, US-QS-15, QG-U8): read in the page, judged in
// judge.layout.ts. The boxes that are shorter than their content are read by fit.short.ts from the same data.
//
// A content box is one line of text (the client rects of a text node), a picture (`img`, `svg`, `canvas`, `video`, `iframe`), a form
// control or a surface: a box that paints something of its own (a background or a border: a card, a button, the placeholder of a
// picture). It counts when it is shown: not `aria-hidden` (that is decoration), not `inert`, not `visibility: hidden`, not
// transparent, and not clipped away by an ancestor with `overflow` other than visible (a scrolled region, a line clamp); a box
// that is only partly clipped counts as far as it shows. A box does not intersect the surfaces that hold it (`within`). Its
// `scope` is the nearest ancestor that is out of the flow of the page: `position: fixed`, `sticky` or `absolute`, an open dialog
// or menu. What lies in one scope is compared with itself only, because a bar, a sheet, a badge on a picture or a stamp on a
// card lies over the page on purpose.
//
// The page code is split into small steps that pass what they build as handles (the functions of one step must stay small, and
// a step cannot see another step's variables): the tools (labels, visibility, what an element and its ancestors do to a box),
// the boxes of text, pictures and controls, and the surfaces.

type Clip = { left: number; top: number; right: number; bottom: number };
/** What an element and its ancestors do to a box inside them: hidden, clipped, and the scope it lies in. */
export type Info = { hidden: boolean; clip: Clip; scope: number };
export type Tools = {
  describe(el: Element): string;
  shown(el: Element): boolean;
  infoOf(el: Element): Info;
};
/** Where a content box lives in the DOM: its host element and the bottom of its text lines, less the slack of a tight line. */
export type Host = { host: Element; scope: number; bottom: number; name: string };
/** The boxes found so far; `add` appends one of the current `owner`, clipped by the regions that hold it. */
export type Found = {
  contents: Content[];
  hosts: Host[];
  owner: number;
  add(el: Element, rect: DOMRect, info: Info, slack?: number): void;
};

const basicTools = (page: Page) =>
  page.evaluateHandle(() => {
    // The name of a box in a failure: tag, id, label or the first two classes, and the start of its text.
    const describe = (el: Element): string => {
      const aria = el.getAttribute("aria-label");
      const classes = [...el.classList].slice(0, 2).map((c) => `.${c}`);
      const name = aria ? `[aria-label="${aria.slice(0, 30)}"]` : classes.join("");
      const text = (el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 24);
      return `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""}${name}${text ? ` "${text}"` : ""}`;
    };
    const shown = (el: Element) =>
      el.checkVisibility({ contentVisibilityAuto: true, visibilityProperty: true });
    return { describe, shown };
  });

// Memoized: the ancestors of the lines of a page are the same few hundred elements.
const withInfo = (page: Page, basic: JSHandle) =>
  page.evaluateHandle((tools) => {
    const OPEN = { left: -Infinity, top: -Infinity, right: Infinity, bottom: Infinity };
    const LAYERS =
      "[role='dialog'], [role='alertdialog'], [role='menu'], [role='listbox'], [role='tooltip']";
    let scopes = 0;
    const known = new Map<Element, Info>();
    const hiddenBy = (el: Element, st: CSSStyleDeclaration) =>
      el.getAttribute("aria-hidden") === "true" ||
      el.hasAttribute("inert") ||
      st.display === "none" ||
      Number(st.opacity) === 0;
    // A fixed box escapes the clip of its ancestors; the others stay inside them.
    const clipOf = (el: Element, st: CSSStyleDeclaration, up: Clip): Clip => {
      const clip = st.position === "fixed" ? OPEN : up;
      const boxed = !/^(inline|contents)$/.test(st.display);
      const [x, y] = [boxed && st.overflowX !== "visible", boxed && st.overflowY !== "visible"];
      if (!x && !y) return clip;
      const r = el.getBoundingClientRect();
      const [left, top] = [r.left + el.clientLeft, r.top + el.clientTop];
      return {
        left: Math.max(clip.left, x ? left : -Infinity),
        top: Math.max(clip.top, y ? top : -Infinity),
        right: Math.min(clip.right, x ? left + el.clientWidth : Infinity),
        bottom: Math.min(clip.bottom, y ? top + el.clientHeight : Infinity),
      };
    };
    const infoOf = (el: Element): Info => {
      const cached = known.get(el);
      if (cached) return cached;
      const up = el.parentElement
        ? infoOf(el.parentElement)
        : { hidden: false, clip: OPEN, scope: 0 };
      const st = getComputedStyle(el);
      const out = ["fixed", "sticky", "absolute"].includes(st.position) || el.matches(LAYERS);
      const info = {
        hidden: up.hidden || hiddenBy(el, st),
        clip: clipOf(el, st, up.clip),
        scope: out ? ++scopes : up.scope,
      };
      known.set(el, info);
      return info;
    };
    return { ...tools, infoOf };
  }, basic);

/** The lines of text (one box per line of each text node) and the pictures and form controls: their own boxes. */
const linesAndMedia = (page: Page, tools: JSHandle<Tools>) =>
  page.evaluateHandle((t) => {
    const found: Found = {
      contents: [],
      hosts: [],
      owner: 0,
      add(el, rect, info, slack = 0) {
        const box = {
          left: Math.max(rect.left, info.clip.left),
          top: Math.max(rect.top, info.clip.top),
          right: Math.min(rect.right, info.clip.right),
          bottom: Math.min(rect.bottom, info.clip.bottom),
        };
        // A line or box of 2 px or less is a rule, a hairline or a visually hidden box, not content.
        if (box.right - box.left <= 2 || box.bottom - box.top <= 2) return;
        const name = t.describe(el);
        this.contents.push({ el: name, ...box, scope: info.scope, owner: this.owner, within: [] });
        this.hosts.push({ host: el, scope: info.scope, bottom: box.bottom - slack, name });
      },
    };
    const SKIPPED =
      "script, style, noscript, template, option, select, textarea, svg, canvas, [hidden]";
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (!parent || (node.textContent ?? "").trim() === "" || parent.closest(SKIPPED)) continue;
      const info = t.infoOf(parent);
      if (info.hidden || !t.shown(parent)) continue;
      range.selectNodeContents(node);
      found.owner += 1;
      // The text box of a tight line (`leading-none`) is a little higher than its line: a quarter of the font size is no overflow.
      const slack = 0.25 * parseFloat(getComputedStyle(parent).fontSize);
      for (const rect of range.getClientRects()) found.add(parent, rect, info, slack);
    }
    const media = "img, svg, canvas, video, iframe, input:not([type='hidden']), select, textarea";
    for (const el of document.querySelectorAll(media)) {
      const info = t.infoOf(el);
      if (el.parentElement?.closest("svg") || info.hidden || !t.shown(el)) continue;
      found.owner += 1;
      found.add(el, el.getBoundingClientRect(), info);
    }
    return found;
  }, tools);

/** The surfaces (boxes with a background or a border of their own), and for every box the surfaces that hold it. */
const addSurfaces = (page: Page, tools: JSHandle<Tools>, found: JSHandle<Found>) =>
  page.evaluate(
    ({ t, f }) => {
      const media = "img, svg, canvas, video, iframe, input:not([type='hidden']), select, textarea";
      const clear = /^(rgba\(0, 0, 0, 0\)|transparent|.*\/ 0\))$/;
      const painted = (st: CSSStyleDeclaration) =>
        !clear.test(st.backgroundColor) ||
        st.backgroundImage !== "none" ||
        ["top", "right", "bottom", "left"].some(
          (side) =>
            parseFloat(st.getPropertyValue(`border-${side}-width`)) > 0 &&
            st.getPropertyValue(`border-${side}-style`) !== "none",
        );
      const surfaces = new Map<Element, number>();
      for (const el of document.querySelectorAll("body *")) {
        const st = getComputedStyle(el);
        if (el.matches(media) || el.closest("svg") || /^(inline|contents)$/.test(st.display))
          continue;
        const info = t.infoOf(el);
        if (!painted(st) || info.hidden || !t.shown(el)) continue;
        const before = f.contents.length;
        f.owner += 1;
        f.add(el, el.getBoundingClientRect(), info);
        if (f.contents.length > before) surfaces.set(el, f.owner);
      }
      f.contents.forEach((content, i) => {
        const held: number[] = [];
        for (let up = f.hosts[i]?.host ?? null; up; up = up.parentElement) {
          const id = surfaces.get(up);
          if (id !== undefined && id !== content.owner) held.push(id);
        }
        content.within = held;
      });
    },
    { t: tools, f: found },
  );

/** Measures the open page at its current window size; the result is judged by `layoutFound` (judge.layout.ts). */
export async function layoutOf(page: Page): Promise<Layout> {
  const basic = await basicTools(page);
  const tools = (await withInfo(page, basic)) as JSHandle<Tools>;
  const found = (await linesAndMedia(page, tools)) as JSHandle<Found>;
  await addSurfaces(page, tools, found);
  const contents = await found.evaluate((f) => f.contents);
  const short = await shortOf(page, tools, found);
  await Promise.all([basic.dispose(), tools.dispose(), found.dispose()]);
  return { contents, short };
}
