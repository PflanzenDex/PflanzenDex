// The judgement of the navigation check of the one-screen project (US-QS-32, issue 2748, FX-41): what the bottom bar, the back
// chevron, Back of the browser, Escape and an unknown address must do. Pure, no browser, so the self-test in
// tests/accessibility/routes/one-screen.navigation.self.ts runs without one. The rules are the SG rules of the style guide
// (SG-NAV-04, SG-NAV-05, SG-SHEET-01, SG-HEAD-04, SG-STATE-01, SG-STATE-04) and the findings F-0219, F-0103 and F-0168 of the
// mobile design review. A display tolerance: loosening it turns a red run green (US-QG-07). The browser side that reads the facts is
// facts.page.ts and facts.moves.ts; the comparison with the baseline is baseline.ts; the sheet rules are in judge.sheet.ts.
import type { Tab } from "../one-screen/register.types";
import type { Moves, PageFacts, ScreenFacts, Slot } from "./facts/facts.types";
import type { Finding, Subject } from "./judge.types";
import { sheetFindings } from "./judge.sheet";

/** The words of the destinations in the bottom bar (the labels of `navItems`); a slot may add a mark ("Freunde, Noch gesperrt"). */
export const TAB_LABEL: Record<Tab, string> = {
  today: "Heute",
  collection: "Sammlung",
  discover: "Entdecken",
  friends: "Freunde",
  account: "Konto",
  review: "Prüfliste",
  operator: "Betreiber",
};

const MORE = "Mehr";
const BASE = "http://app.test";

/**
 * Whether the address `landed` is the page `parent` names: the same path and the same query parameters, in any order. A path
 * segment of the parent that is `*` stands for any one segment (`/friends/*`), and a query value that ends with `*` for any value
 * that starts with the text before it (`plant=*`): the id of a thing that the register cannot know.
 */
export function sameAddress(landed: string, parent: string): boolean {
  const have = new URL(landed, BASE);
  const want = new URL(parent, BASE);
  const here = have.pathname.split("/");
  const there = want.pathname.split("/");
  if (here.length !== there.length || !there.every((seg, i) => seg === "*" || seg === here[i]))
    return false;
  const got = new Map(have.searchParams);
  const wanted = [...want.searchParams];
  if (wanted.length !== got.size) return false;
  return wanted.every(([key, value]) => {
    const found = got.get(key);
    if (found === undefined) return false;
    return value.endsWith("*") ? found.startsWith(value.slice(0, -1)) : found === value;
  });
}

/** The slot that a tab expects: its own link, else "Mehr" when the bar holds the destination in its drawer. */
function expectedSlot(tab: Tab, slots: readonly Slot[]): Slot | undefined {
  const own = slots.find((s) => s.tag === "A" && s.name.startsWith(TAB_LABEL[tab]));
  return own ?? slots.find((s) => s.tag === "BUTTON" && s.name === MORE);
}

const quoted = (names: readonly string[]): string =>
  names.length === 0 ? "no destination" : `"${names.join('", "')}"`;

/** The destination that the bar selects (SG-NAV-01, F-0219): the screen's own tab, and no other. */
function tabFindings(subject: Subject, page: PageFacts): Finding[] {
  const selected = page.slots.filter((s) => s.current).map((s) => s.name);
  const found = (message: string): Finding[] => [{ rule: "tab-stack", message }];
  if (subject.tab === null)
    return selected.length === 0
      ? []
      : found(`the bar selects ${quoted(selected)} on a page of no destination`);
  const label = TAB_LABEL[subject.tab];
  if (page.slots.length === 0)
    return found(`the bottom bar is not shown, "${label}" should be selected (SG-NAV-01)`);
  const want = expectedSlot(subject.tab, page.slots);
  if (want && selected.length === 1 && selected[0] === want.name) return [];
  return found(
    `the bar selects ${quoted(selected)}, the screen belongs to "${label}" (F-0219, SG-NAV-01)`,
  );
}

/** The heading of the parent in the name of the chevron: "Zurück zu Freunde" names "Freunde" (SG-HEAD-04, Q-46). */
function labelFinding(label: string, parentTitle: string | null): string | null {
  if (parentTitle === null) return null;
  const named = /^Zurück (?:zu|zum|zur)\s+(.+)$/.exec(label)?.[1];
  if (named === undefined) return `the chevron is named "${label}", not "Zurück zu …" (SG-HEAD-04)`;
  return named.toLowerCase() === parentTitle.toLowerCase()
    ? null
    : `the chevron says "${label}", the parent is titled "${parentTitle}" (SG-HEAD-04)`;
}

const landing = (what: string, landed: string | null, parent: string): string | null =>
  landed === null || sameAddress(landed, parent)
    ? null
    : `${what} lands on ${landed}, the parent is ${parent} (SG-NAV-05)`;

/** The way out of a page: its chevron, Back and Back after a reload all land on the parent (SG-NAV-05, SG-HEAD-04). */
function pageBack(parent: string, moves: Moves): string[] {
  const out: (string | null)[] = [
    moves.label === null
      ? `a page below ${parent} shows no back chevron (SG-HEAD-04)`
      : labelFinding(moves.label, moves.parentTitle),
    landing("the chevron", moves.chevron, parent),
    landing("Back of the browser", moves.back, parent),
    landing("Back after a reload", moves.reload, parent),
  ];
  return out.filter((m): m is string => m !== null);
}

/** The way out of a sheet: Escape closes it onto the parent, Back and Back after a reload land there too (SG-NAV-05). */
function sheetBack(parent: string, moves: Moves): string[] {
  const out: (string | null)[] = [
    moves.escape && moves.escape.open === 0
      ? landing("Escape", moves.escape.address, parent)
      : null,
    landing("Back of the browser", moves.back, parent),
    landing("Back after a reload", moves.reload, parent),
  ];
  return out.filter((m): m is string => m !== null);
}

/** The sheet that the address names (`?sheet=<id>`), or `null`. */
export const sheetOf = (address: string): string | null =>
  new URL(address, BASE).searchParams.get("sheet");

/**
 * An address that names a sheet that does not open and says nothing: the page shows its list as if nothing was asked
 * (F-0103, F-0168). The frame's notice (`[data-sheet-notice]`: an empty state with its reason, or the lock line) says why.
 */
function silentSheet(page: PageFacts): string | null {
  const sheet = sheetOf(page.address);
  return sheet !== null && page.dialogs.length === 0 && !page.notice
    ? `the address names the sheet "${sheet}", no sheet opens and nothing says why (F-0103, F-0168, SG-STATE-01)`
    : null;
}

/** The findings of one screen (US-QS-32): its tab, its ways out, and what its open sheets do. */
export function judgeNavigation(subject: Subject, facts: ScreenFacts): Finding[] {
  const { page, moves } = facts;
  const found: Finding[] = tabFindings(subject, page);
  const isSheet = page.dialogs.length > 0;
  if (subject.parent !== null && (isSheet || sheetOf(page.address) === null)) {
    const messages = isSheet ? sheetBack(subject.parent, moves) : pageBack(subject.parent, moves);
    for (const message of messages) found.push({ rule: "back-parity", message });
  }
  const silent = silentSheet(page);
  if (silent) found.push({ rule: "empty-address", message: silent });
  if (isSheet) found.push(...sheetFindings(page, moves, subject.end ?? null));
  return found;
}

/**
 * An address that names nothing (US-QS-32, SG-STATE-01, SG-STATE-04, F-0103, F-0168): it stays as it is, the page has a heading and a
 * text that says why nothing is shown, and no sheet shows only its title.
 */
export function judgeUnknown(requested: string, page: PageFacts): Finding[] {
  const found: string[] = [];
  if (!sameAddress(page.address, requested))
    found.push(`the address ${requested} became ${page.address}: no silent fallback (F-0103)`);
  if (page.heading === null) found.push("the page has no heading (SG-STATE-01)");
  const silent = silentSheet(page);
  if (silent) found.push(silent);
  const bare = page.dialogs.filter((d) => d.body === 0).map((d) => `"${d.title}"`);
  if (bare.length > 0)
    found.push(`the sheet ${bare.join(", ")} shows only its title (F-0168, SG-STATE-01)`);
  if (page.dialogs.length === 0 && sheetOf(requested) === null && page.text.length < 12)
    found.push("the page says nothing about why nothing is shown (SG-STATE-01, SG-STATE-04)");
  return found.map((message) => ({ rule: "empty-address", message }));
}
