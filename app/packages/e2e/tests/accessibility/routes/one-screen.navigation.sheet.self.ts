import { expect } from "@playwright/test";
import { test } from "../../../support/display/one-screen/sign-in";
import { judgeNavigation, judgeUnknown } from "../../../support/display/navigation/judge";
import { sheetEndOf } from "../../../support/display/navigation/judge.sheet";
import type { PageFacts } from "../../../support/display/navigation/facts/facts.types";
import type { RegisterLayer } from "../../../support/display/navigation/judge.types";
import { bar, dialog, moves, page, rulesOf, subject } from "./one-screen.navigation.facts";

// Self-test of the navigation check (US-QS-32, issue 2748): what a sheet must have and do (SG-SHEET-01 to SG-SHEET-04, SG-NAV-04,
// SG-NAV-05), and an address that names nothing (SG-STATE-01, F-0103, F-0168). Pure, no browser. Registered by one-screen.navigation.self.ts.

const open = (over: Partial<PageFacts> = {}) =>
  page({ address: "/today?sheet=plan", slots: bar("Heute"), dialogs: [dialog()], ...over });
const sheet = subject({ tab: "today", parent: "/today" });
// Every way out of the sheet lands on its parent: the rules below judge the sheet itself.
const closed = moves({
  chevron: null,
  back: "/today",
  reload: "/today",
  escape: { address: "/today", open: 0 },
});

function sheetWays(): void {
  test("US-QS-32 SG-SHEET-02 Escape closes a sheet onto its parent; Escape that leaves a dialog open, or lands elsewhere, fails", () => {
    expect(judgeNavigation(sheet, { page: open(), moves: closed })).toEqual([]);
    const stuck = moves({ ...closed, escape: { address: "/today?sheet=plan", open: 1 } });
    expect(rulesOf(judgeNavigation(sheet, { page: open(), moves: stuck }))).toEqual([
      "sheet-escape",
    ]);
    const away = moves({ ...closed, escape: { address: "/collection", open: 0 } });
    expect(judgeNavigation(sheet, { page: open(), moves: away })[0]?.message).toContain(
      "Escape lands on /collection",
    );
  });

  test("US-QS-32 SG-SHEET-01 SG-SHEET-03 two dialogs open at once fail and name both", () => {
    const two = open({ dialogs: [dialog({ title: "A" }), dialog({ title: "B" })] });
    const found = judgeNavigation(sheet, { page: two, moves: closed });
    expect(rulesOf(found)).toContain("sheet-one");
    expect(found.find((f) => f.rule === "sheet-one")?.message).toContain('"A", "B"');
  });

  test("US-QS-32 SG-SHEET-02 a sheet needs a visible control that closes it, and no way back inside it (SG-NAV-04, SG-NAV-05)", () => {
    const noClose = open({ dialogs: [dialog({ buttons: ["Gerät sichern"] })] });
    expect(rulesOf(judgeNavigation(sheet, { page: noClose, moves: closed }))).toContain(
      "sheet-close",
    );
    const withBack = open({ dialogs: [dialog({ back: ["Zurück zu Heute"] })] });
    const found = judgeNavigation(sheet, { page: withBack, moves: closed });
    expect(found.find((f) => f.rule === "sheet-chevron")?.message).toContain("Zurück zu Heute");
  });
}

function sheetEnds(): void {
  test("US-QS-32 SG-SHEET-04 a form sheet has a confirming verb in its bar (any step), a picker or filter ends with its close control, an alert needs none", () => {
    const fill = { cls: "fill-in" as const, endsWith: "Gerät sichern" };
    expect(judgeNavigation({ ...sheet, end: fill }, { page: open(), moves: closed })).toEqual([]);
    const lost = open({
      dialogs: [dialog({ bar: ["Abbrechen"], buttons: ["Abbrechen", "Gerät sichern"] })],
    });
    const found = judgeNavigation({ ...sheet, end: fill }, { page: lost, moves: closed });
    expect(found.find((f) => f.rule === "sheet-confirm")?.message).toContain(
      'no confirming verb in its bar, the register names "Gerät sichern"',
    );
    const inContent = open({
      dialogs: [dialog({ bar: [], buttons: ["Schließen", "Gerät sichern"] })],
    });
    expect(
      rulesOf(judgeNavigation({ ...sheet, end: fill }, { page: inContent, moves: closed })),
    ).toEqual(["sheet-confirm"]);
    // A sheet of steps shows the verb of its current step ("Weiter"), and a verb may name its object.
    const step = open({ dialogs: [dialog({ bar: ["Abbrechen", "Weiter"] })] });
    expect(judgeNavigation({ ...sheet, end: fill }, { page: step, moves: closed })).toEqual([]);
    const named = open({ dialogs: [dialog({ bar: ["Abbrechen", "Gerät sichern: Aroid-Mix"] })] });
    expect(judgeNavigation({ ...sheet, end: fill }, { page: named, moves: closed })).toEqual([]);
    const filter = { cls: "filter" as const, endsWith: "Fertig" };
    const done = open({ dialogs: [dialog({ buttons: ["Schließen", "Fertig"], bar: [] })] });
    expect(judgeNavigation({ ...sheet, end: filter }, { page: done, moves: closed })).toEqual([]);
    const alert = open({
      dialogs: [dialog({ role: "alertdialog", bar: [], buttons: ["Abbrechen"] })],
    });
    expect(judgeNavigation({ ...sheet, end: fill }, { page: alert, moves: closed })).toEqual([]);
  });

  test("US-QS-32 the register gives a sheet its end by id and file; a read layer, a family and an id that other files use for other layers", () => {
    const layer = (
      id: string,
      file: string,
      cls: RegisterLayer["class"],
      endsWith: string,
    ): RegisterLayer => ({ id, file, class: cls, endsWith });
    const layers = [
      layer("plan", "packages/web/src/care/plan.tsx", "fill-in", "Behandlung sichern"),
      layer("notes-*", "packages/web/src/collection/notes.tsx", "fill-in", "Notiz sichern"),
      layer("hints", "packages/web/src/wishlist/layers.tsx", "fill-in", "Umbenennen"),
      layer("hints", "packages/web/src/light/layers.tsx", "pick", "Schließen"),
    ];
    expect(sheetEndOf(layers, "plan", "care/plan.tsx")).toEqual({
      cls: "fill-in",
      endsWith: "Behandlung sichern",
    });
    expect(sheetEndOf(layers, "plan", undefined)).toBeNull();
    expect(sheetEndOf(layers, "notes-0f3", "collection/notes.tsx")?.endsWith).toBe("Notiz sichern");
    expect(sheetEndOf(layers, "hints", "light/layers.tsx")).toEqual({
      cls: "pick",
      endsWith: "Schließen",
    });
    expect(sheetEndOf(layers, "hints", "today/today.tsx")).toBeNull();
    expect(sheetEndOf(layers, "treatments", "care/treatments.tsx")).toBeNull();
  });
}

function unknownTests(): void {
  test("US-QS-32 SG-STATE-01 F-0103 an address that names nothing keeps its address, and a redirect fails and names where it went", () => {
    const kept = page({ address: "/friends/0000", back: null });
    expect(judgeUnknown("/friends/0000", kept)).toEqual([]);
    const moved = judgeUnknown("/friends/0000", page({ address: "/today" }));
    expect(moved.map((f) => f.rule)).toEqual(["empty-address"]);
    expect(moved[0]?.message).toContain("became /today");
  });

  test("US-QS-32 SG-STATE-01 SG-STATE-04 a page that names nothing has a heading and a line that says why", () => {
    const bare = page({ address: "/unlock/x", heading: null, text: "" });
    const found = judgeUnknown("/unlock/x", bare);
    expect(found.map((f) => f.message).join(" ")).toContain("no heading");
    expect(found.map((f) => f.message).join(" ")).toContain("says nothing");
    expect(
      judgeUnknown(
        "/unlock/x",
        page({ address: "/unlock/x", text: "Diese Funktion gibt es hier nicht." }),
      ),
    ).toEqual([]);
  });

  test("US-QS-32 F-0168 a sheet that shows only its title fails; a sheet that does not open, and says nothing, fails too", () => {
    const only = page({
      address: "/today?sheet=hints",
      dialogs: [dialog({ title: "Hinweise", body: 0 })],
    });
    expect(judgeUnknown("/today?sheet=hints", only)[0]?.message).toContain(
      '"Hinweise" shows only its title',
    );
    const full = page({
      address: "/today?sheet=hints",
      dialogs: [dialog({ title: "Hinweise", body: 40 })],
    });
    expect(judgeUnknown("/today?sheet=hints", full)).toEqual([]);
    const silent = page({ address: "/today?sheet=anniversaries", dialogs: [] });
    expect(judgeUnknown("/today?sheet=anniversaries", silent)[0]?.message).toContain(
      "no sheet opens",
    );
    const noticed = page({ address: "/today?sheet=anniversaries", dialogs: [], notice: true });
    expect(judgeUnknown("/today?sheet=anniversaries", noticed)).toEqual([]);
    const registered = judgeNavigation(subject({ tab: "friends", parent: "/friends" }), {
      page: page({ address: "/friends?sheet=news", dialogs: [] }),
      moves: moves(),
    });
    expect(rulesOf(registered)).toEqual(["empty-address"]);
  });
}

export function sheetSelfTests(): void {
  sheetWays();
  sheetEnds();
  unknownTests();
}
