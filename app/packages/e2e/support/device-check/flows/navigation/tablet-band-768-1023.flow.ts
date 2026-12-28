import { settle } from "../../../display/one-screen/fit";
import { boolCheck, overflowCheck } from "../../check";
import { defineFlow, type FlowContext } from "../../flow";

// q-251 (issue 3009, issue 3041): the band from 768 to 1023 px (a tablet held upright, or a narrow window) keeps the layout of the
// phone: no sideways overflow, the bottom navigation fixed inside the window, and the header sticky at the top and not taller than
// 64 px. The flow sets its own widths (800 and 1023 px, 1100 px high) and gives the window back when it ends.

const WIDTHS = [800, 1023] as const;
const HEIGHT = 1100;
const HEADER_MAX_PX = 64;
const ROUTES: readonly (readonly [string, string])[] = [
  ["today", "/today"],
  ["collection", "/collection?view=plants"],
  ["discover", "/discover?view=catalog"],
  ["friends", "/friends/match"],
  ["account", "/account"],
];

type Page = FlowContext["page"];

/** The layout of one page as the band judges it: the sideways widths, the header and the bottom navigation, in CSS pixels. */
function layoutOf(page: Page) {
  return page.evaluate(() => {
    const fixed = Array.from(document.querySelectorAll("nav")).find(
      (n) => getComputedStyle(n).position === "fixed",
    );
    const header = document.querySelector("header");
    const headerStyle = header ? getComputedStyle(header) : null;
    const headerBox = header?.getBoundingClientRect();
    const navBox = fixed?.getBoundingClientRect();
    return {
      sw: document.documentElement.scrollWidth,
      cw: document.documentElement.clientWidth,
      innerHeight: window.innerHeight,
      header:
        headerStyle && headerBox
          ? { position: headerStyle.position, top: headerBox.top, height: headerBox.height }
          : null,
      nav: navBox ? { top: navBox.top, bottom: navBox.bottom } : null,
    };
  });
}

type Layout = Awaited<ReturnType<typeof layoutOf>>;

const headerPinned = (h: Layout["header"]): boolean =>
  h !== null &&
  (h.position === "sticky" || h.position === "fixed") &&
  h.top <= 1 &&
  h.height <= HEADER_MAX_PX;

/** The header sticks to the top and stays low. */
function checkHeader(check: FlowContext["check"], tag: string, header: Layout["header"]): void {
  check(
    boolCheck(
      `header: ${tag} sticks to the top and is at most ${HEADER_MAX_PX} px high`,
      headerPinned(header),
      header
        ? `${header.position} at ${Math.round(header.top)} px, ${Math.round(header.height)} px high`
        : "not shown",
    ),
  );
}

/** No sideways overflow, the bottom navigation inside the window, the header on top. */
function checkBand(check: FlowContext["check"], tag: string, m: Layout): void {
  check(
    overflowCheck(m.sw > m.cw + 1 ? [`the page sticks out sideways by ${m.sw - m.cw} px`] : []),
  );
  check({
    ...overflowCheck([]),
    name: `overflow: ${tag} has no horizontal overflow`,
    ok: m.sw <= m.cw + 1,
    measured: `${m.sw} px wide page, ${m.cw} px window`,
  });
  const navOk = m.nav !== null && m.nav.bottom <= m.innerHeight + 1;
  check(
    boolCheck(
      `nav: ${tag} the bottom navigation is fixed inside the window`,
      navOk,
      m.nav ? `bottom ${Math.round(m.nav.bottom)} of ${m.innerHeight} px` : "not shown",
    ),
  );
  checkHeader(check, tag, m.header);
}

export default defineFlow({
  name: "tablet-band-768-1023",
  title:
    "Band 768 bis 1023 px: kein Überlauf, die Navigation unten und die Kopfzeile oben (q-251, issue 3041)",
  screen: "today",
  run: async (ctx) => {
    const { page, base, check } = ctx;
    const original = page.viewportSize();
    try {
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: HEIGHT });
        for (const [name, path] of ROUTES) {
          await page.goto(`${base}${path}`);
          await settle(page);
          checkBand(check, `${name} at ${width} px`, await layoutOf(page));
        }
      }
    } finally {
      if (original) await page.setViewportSize(original);
    }
  },
});
