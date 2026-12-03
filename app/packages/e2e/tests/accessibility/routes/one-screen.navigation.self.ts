import { expect } from "@playwright/test";
import { test } from "../../../support/display/one-screen/sign-in";
import { TABS } from "../../../support/display/one-screen/register.check";
import { TAB_LABEL, judgeNavigation, sameAddress } from "../../../support/display/navigation/judge";
import { baselineSelfTests } from "./one-screen.navigation.baseline.self";
import { bar, moves, page, rulesOf, slot, subject } from "./one-screen.navigation.facts";
import { sheetSelfTests } from "./one-screen.navigation.sheet.self";

// Self-test of the navigation check (US-QS-32, issue 2748, FX-41): pure, no browser. The tab, the address and the ways out of a page are
// here; the sheets and the addresses that name nothing are in one-screen.navigation.sheet.self.ts, the baseline and the entries of the
// register in one-screen.navigation.baseline.self.ts. Registered from one-screen.spec.ts.

function tabTests(): void {
  test("US-QS-32 F-0219 the bar selects the tab of the screen: its own destination passes, another one fails and names both", () => {
    expect(judgeNavigation(subject(), { page: page(), moves: moves() })).toEqual([]);
    const found = judgeNavigation(subject(), {
      page: page({ slots: bar("Entdecken") }),
      moves: moves(),
    });
    expect(rulesOf(found)).toEqual(["tab-stack"]);
    expect(found[0]?.message).toContain('selects "Entdecken"');
    expect(found[0]?.message).toContain('belongs to "Freunde"');
    expect(found[0]?.message).toContain("F-0219");
  });

  test("US-QS-32 SG-NAV-01 no destination selected, no bar, or a bar that selects two are findings; a destination in the drawer is selected as Mehr", () => {
    const none = judgeNavigation(subject(), { page: page({ slots: bar(null) }), moves: moves() });
    expect(none[0]?.message).toContain("no destination");
    const hidden = judgeNavigation(subject(), { page: page({ slots: [] }), moves: moves() });
    expect(hidden[0]?.message).toContain("not shown");
    const drawer = [...bar(null).slice(0, 4), slot("Mehr", true, "BUTTON")];
    const review = subject({ tab: "review", parent: null });
    expect(judgeNavigation(review, { page: page({ slots: drawer }), moves: moves() })).toEqual([]);
    const own = subject({ tab: "friends", parent: null });
    const two = [slot("Freunde", true), slot("Mehr", true, "BUTTON")];
    expect(rulesOf(judgeNavigation(own, { page: page({ slots: two }), moves: moves() }))).toEqual([
      "tab-stack",
    ]);
  });

  test("US-QS-32 a page that belongs to no destination (the welcome page) selects none; a mark on a slot keeps its destination found", () => {
    const welcome = subject({ tab: null, parent: null });
    expect(judgeNavigation(welcome, { page: page({ slots: [] }), moves: moves() })).toEqual([]);
    expect(rulesOf(judgeNavigation(welcome, { page: page(), moves: moves() }))).toEqual([
      "tab-stack",
    ]);
    const marked = [slot("Heute"), slot("Sammlung"), slot("FreundeFreunde, Noch gesperrt", true)];
    expect(
      judgeNavigation(subject({ parent: null }), { page: page({ slots: marked }), moves: moves() }),
    ).toEqual([]);
    expect(Object.keys(TAB_LABEL)).toEqual([...TABS]);
  });
}

function addressTests(): void {
  test("US-QS-32 two addresses are the same page when path and query agree, in any order; * stands for an id", () => {
    expect(
      sameAddress("/collection?view=plants&group=phase", "/collection?group=phase&view=plants"),
    ).toBe(true);
    expect(sameAddress("/collection?view=plants&x=1", "/collection?view=plants")).toBe(false);
    expect(sameAddress("/collection", "/collection?view=plants")).toBe(false);
    expect(sameAddress("/friends/abc-1", "/friends/*")).toBe(true);
    expect(sameAddress("/friends/exchange", "/friends/*/x")).toBe(false);
    expect(sameAddress("/c?view=plants&plant=0f3", "/c?view=plants&plant=*")).toBe(true);
    expect(sameAddress("/c?view=plants&sheet=plant-9", "/c?view=plants&sheet=plant-*")).toBe(true);
    expect(sameAddress("/c?view=plants&sheet=notes-9", "/c?view=plants&sheet=plant-*")).toBe(false);
  });
}

function backTests(): void {
  test("US-QS-32 SG-NAV-05 the chevron, Back and Back after a reload that land on the parent pass", () => {
    expect(judgeNavigation(subject(), { page: page(), moves: moves() })).toEqual([]);
    // A way that was not tried (no link from the parent) is never a failure.
    const untried = moves({ back: null, reload: null });
    expect(judgeNavigation(subject(), { page: page(), moves: untried })).toEqual([]);
  });

  test("US-QS-32 SG-NAV-05 a chevron, Back or Back after a reload that lands elsewhere fails and names where", () => {
    const found = judgeNavigation(subject(), {
      page: page(),
      moves: moves({ chevron: "/today", back: "about:blank", reload: "/collection" }),
    });
    expect(rulesOf(found)).toEqual(["back-parity", "back-parity", "back-parity"]);
    expect(found[0]?.message).toContain("the chevron lands on /today");
    expect(found[1]?.message).toContain("Back of the browser lands on about:blank");
    expect(found[2]?.message).toContain("Back after a reload lands on /collection");
  });

  test("US-QS-32 SG-HEAD-04 a page below a parent needs a chevron, and its name carries the title of the parent", () => {
    const missing = judgeNavigation(subject(), {
      page: page({ back: null }),
      moves: moves({ label: null, chevron: null }),
    });
    expect(missing[0]?.message).toContain("shows no back chevron");
    const wrong = judgeNavigation(subject(), {
      page: page(),
      moves: moves({ label: "Zurück zur Suche", parentTitle: "Sammlung" }),
    });
    expect(wrong[0]?.message).toContain('"Zurück zur Suche"');
    expect(wrong[0]?.message).toContain('titled "Sammlung"');
    const named = judgeNavigation(subject({ parent: "/collection" }), {
      page: page(),
      moves: moves({
        label: "Zurück zur Sammlung",
        parentTitle: "Sammlung",
        chevron: "/collection",
        back: "/collection",
        reload: "/collection",
      }),
    });
    expect(named).toEqual([]);
    const plain = judgeNavigation(subject(), { page: page(), moves: moves({ label: "Zurück" }) });
    expect(plain[0]?.message).toContain('not "Zurück zu …"');
  });

  test("US-QS-32 SG-NAV-05 a page of a destination itself (no parent) has no way out to judge", () => {
    expect(
      judgeNavigation(subject({ parent: null }), {
        page: page({ back: null }),
        moves: moves({ label: null, chevron: null, back: null, reload: null }),
      }),
    ).toEqual([]);
  });
}

export function navigationSelfTests(): void {
  test.describe("US-QS-32 self-test: the navigation check (FX-41)", () => {
    tabTests();
    addressTests();
    backTests();
    sheetSelfTests();
    baselineSelfTests();
  });
}
