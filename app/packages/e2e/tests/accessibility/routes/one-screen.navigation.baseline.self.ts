import { expect } from "@playwright/test";
import { test } from "../../../support/display/one-screen/sign-in";
import { SCREENS, type Screen } from "../../../support/display/one-screen/register";
import {
  NAVIGATION_PENDING,
  navigationOf,
  registerProblems,
} from "../../../support/display/one-screen/register.check";
import {
  buildBaseline,
  judgeBaseline,
  judgeFindings,
  type NavigationBaseline,
} from "../../../support/display/navigation/baseline";
import { readNavigationBaseline } from "../../../support/display/navigation/files";
import { RULES } from "../../../support/display/navigation/judge.types";
import { UNKNOWN_ADDRESSES } from "../../../support/display/navigation/unknown";

// Self-test of the navigation check (US-QS-32, issue 2748): how a finding meets the baseline (FR-QG-17), and the entries of the register
// that the check reads (tab, parent, the addresses that name nothing). Pure, no browser. Registered by one-screen.navigation.self.ts.

const found = [{ rule: "tab-stack" as const, message: "m" }];
const listed: NavigationBaseline = {
  maxEntries: 1,
  entries: [{ screen: "s", rule: "tab-stack" }],
};
const empty: NavigationBaseline = { maxEntries: 0, entries: [] };

function baselineJudge(): void {
  test("US-QS-32 FR-QG-17 a finding that the baseline does not list fails by screen, rule and message; a listed one passes", () => {
    expect(judgeFindings("s", found, empty)[0]).toBe("s: tab-stack: m");
    expect(judgeFindings("s", found, listed)).toEqual([]);
    expect(judgeFindings("s", [...found, { rule: "back-parity", message: "x" }], listed)).toEqual([
      "s: back-parity: x",
    ]);
    expect(judgeFindings("other", found, listed)).toEqual(["other: tab-stack: m"]);
  });

  test("US-QS-32 FR-QG-17 a listed rule that passes now is stale and fails until its entry is removed, unless the screen is unstable", () => {
    const stale = judgeFindings("s", [], listed);
    expect(stale[0]).toContain("s: tab-stack passes now, remove its entry");
    expect(stale[0]).toContain("navigation-baseline.json");
    expect(judgeFindings("s", [], listed, true)).toEqual([]);
    expect(judgeFindings("s", [], empty)).toEqual([]);
  });
}

function baselineShape(): void {
  test("US-QS-32 FR-QG-17 the baseline only shrinks, lists a rule once for a screen and names only screens and rules that exist", () => {
    const screens = new Set(["s"]);
    const entry = { screen: "s", rule: "tab-stack" as const };
    expect(judgeBaseline({ maxEntries: 0, entries: [entry] }, screens)[0]).toContain(
      "only shrinks",
    );
    expect(judgeBaseline({ maxEntries: 2, entries: [entry] }, screens)[0]).toContain(
      "lower maxEntries to 1",
    );
    expect(judgeBaseline({ maxEntries: 1, entries: [entry] }, screens)).toEqual([]);
    expect(judgeBaseline({ maxEntries: 1, entries: [entry] }, new Set())[0]).toContain(
      "unknown screen",
    );
    const twice = judgeBaseline({ maxEntries: 2, entries: [entry, entry] }, screens);
    expect(twice.join(" ")).toContain("twice");
    const bad = judgeBaseline(
      { maxEntries: 1, entries: [{ screen: "s", rule: "x" as never }] },
      screens,
    );
    expect(bad.join(" ")).toContain("unknown rule x");
    const issue = judgeBaseline({ maxEntries: 1, entries: [{ ...entry, issue: 0 }] }, screens);
    expect(issue.join(" ")).toContain("no valid issue");
  });

  test("US-QS-32 FR-QG-17 a full run writes one entry for each screen and rule that breaks", () => {
    const built = buildBaseline([
      {
        screen: "a",
        findings: [
          found[0] as { rule: "tab-stack"; message: string },
          found[0] as { rule: "tab-stack"; message: string },
          { rule: "back-parity", message: "x" },
        ],
      },
      { screen: "b", findings: [] },
    ]);
    expect(built).toEqual({
      maxEntries: 2,
      entries: [
        { screen: "a", rule: "tab-stack" },
        { screen: "a", rule: "back-parity" },
      ],
    });
    expect(RULES).toContain("empty-address");
  });

  test("US-QS-32 the checked-in baseline fits the register, and its entries are real screens or addresses that name nothing", () => {
    const names = new Set([...SCREENS.map((s) => s.id), ...UNKNOWN_ADDRESSES.map((u) => u.id)]);
    expect(judgeBaseline(readNavigationBaseline(), names)).toEqual([]);
  });
}

function registerTests(): void {
  const entry = (over: Partial<Screen> & Pick<Screen, "id">): Screen => ({
    account: "test2",
    path: "/",
    kind: "overview",
    state: "many",
    tab: "today",
    parent: null,
    ...over,
  });

  test("US-QS-32 every screen of the register has a tab and a parent, or is pending (FX-41.1, issue 2755) with the same two values", () => {
    for (const s of SCREENS) expect(navigationOf(s), s.id).not.toBeNull();
    expect(Object.keys(NAVIGATION_PENDING).sort()).toEqual([
      "species-profile",
      "species-profile-care",
    ]);
    for (const id of Object.keys(NAVIGATION_PENDING)) {
      const own = SCREENS.find((s) => s.id === id) as Screen;
      expect(own.tab, id).toBeUndefined();
      expect(own.parent, id).toBeUndefined();
      expect(NAVIGATION_PENDING[id]).toEqual({
        tab: "collection",
        parent: "/collection?view=species",
      });
    }
  });

  test("US-QS-32 a missing, unknown or odd tab and parent in an entry of the register is named", () => {
    const bare: Screen = { id: "a", account: "test2", path: "/", kind: "overview", state: "many" };
    const without = registerProblems([bare]);
    expect(without[0]).toContain("tab and parent are both needed");
    const odd = registerProblems([
      entry({ id: "t", tab: "arten" as never }),
      entry({ id: "p", parent: "today" }),
      entry({ id: "n", tab: null, parent: "/today" }),
    ]);
    expect(odd.some((p) => p.includes('tab "arten"'))).toBe(true);
    expect(odd.some((p) => p.includes('parent "today" is no address'))).toBe(true);
    expect(odd.some((p) => p.includes("belongs to a tab"))).toBe(true);
    expect(registerProblems([entry({ id: "ok", tab: "friends", parent: "/friends/*" })])).toEqual(
      [],
    );
  });

  test("US-QS-32 the addresses that name nothing have ids of their own, a home screen that exists, and a register screen opens nothing twice", () => {
    const screens = new Set(SCREENS.map((s) => s.id));
    const ids = UNKNOWN_ADDRESSES.map((u) => u.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const u of UNKNOWN_ADDRESSES) {
      expect(screens.has(u.id), u.id).toBe(false);
      expect(screens.has(u.home), `${u.id}: home ${u.home}`).toBe(true);
    }
  });
}

export function baselineSelfTests(): void {
  baselineJudge();
  baselineShape();
  registerTests();
}
