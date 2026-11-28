import type { JSHandle, Page } from "@playwright/test";
import type { Found, Tools } from "./fit.layout";
import type { Layout } from "./judge.types";

// The boxes that are shorter than their content, for the one-screen gate (issue 2645, #2637, US-QS-15, QG-U8): read in the page
// from the content boxes of fit.layout.ts, judged in judge.layout.ts.
//
// A box is shorter than its content when its `scrollHeight` is above its `clientHeight` (also with `overflow: visible`, where the
// content then lies outside the box: in #2637 the card wrapper was 16 px high around 553 px of card), content of its own flow
// (a line of text, a picture, a control, a surface of its scope) lies below its bottom edge, and that content lies in the area of
// a box that follows it in the flow (a sibling, side by side with it): the card lay under the row of decision buttons. Not
// counted: a marked `data-scroll-region`, a scroll region that the frame rule names already (`overflow` auto or scroll, 80 px or
// more), the page itself, a visually hidden box (1 px wide), a box clipped by `overflow` (a line clamp, a rounded picture: what it
// cuts is not there), what is hidden or inert, a text box of a tight line (a quarter of the font size), and content that lies in
// the gap before the next box (the bleed of a region with a negative margin, which keeps a focus ring whole).

/** The pixel tolerance of a box that is shorter than its content: sub-pixel rounding, as in the frame rule. */
const SHORT_TOLERANCE_PX = 1;

/** The boxes of the page that are shorter than their content and whose content lies over the box that follows them. */
export async function shortOf(
  page: Page,
  tools: JSHandle<Tools>,
  found: JSHandle<Found>,
): Promise<Layout["short"]> {
  return page.evaluate(
    ({ t, f, tolerance }) => {
      // The first box that follows `el` in the flow and lies in the way of its content: beside it, and over the part of the
      // area under `el` that the content reaches.
      const inTheWay = (el: Element, edge: number, reach: number): Element | null => {
        const box = el.getBoundingClientRect();
        for (let next = el.nextElementSibling; next; next = next.nextElementSibling) {
          const st = getComputedStyle(next);
          if (st.position === "absolute" || st.position === "fixed") continue;
          if (t.infoOf(next).hidden || !t.shown(next)) continue;
          const b = next.getBoundingClientRect();
          const across = Math.min(b.right, box.right) - Math.max(b.left, box.left);
          const into = Math.min(b.bottom, reach) - Math.max(b.top, edge);
          if (b.height > 0 && across > 0 && into > tolerance) return next;
        }
        return null;
      };
      const lowestIn = (el: Element, scope: number) =>
        f.hosts
          .filter((h) => h.scope === scope && el.contains(h.host))
          .reduce((a, b) => (b.bottom > a.bottom ? b : a), { bottom: -Infinity, name: "" });
      const candidate = (el: Element) => {
        if (el.scrollHeight <= el.clientHeight + tolerance) return false;
        if (el.hasAttribute("data-scroll-region") || el.closest("svg")) return false;
        const st = getComputedStyle(el);
        if (/^(inline|contents)$/.test(st.display) || el.clientWidth <= 1) return false;
        if (/(auto|scroll)/.test(st.overflowY) && el.clientHeight >= 80) return false; // the frame rule names it
        return !t.infoOf(el).hidden && t.shown(el);
      };
      const short: Layout["short"] = [];
      for (const el of document.querySelectorAll("body *")) {
        if (!candidate(el)) continue;
        const edge =
          el.getBoundingClientRect().bottom - parseFloat(getComputedStyle(el).borderBottomWidth);
        const lowest = lowestIn(el, t.infoOf(el).scope);
        const next = lowest.bottom > edge + tolerance ? inTheWay(el, edge, lowest.bottom) : null;
        if (!next) continue;
        short.push({
          el: t.describe(el),
          scroll: el.scrollHeight,
          client: el.clientHeight,
          lowest: lowest.name,
          into: t.describe(next),
        });
      }
      return short;
    },
    { t: tools, f: found, tolerance: SHORT_TOLERANCE_PX },
  );
}
