import { expect, test } from "@playwright/test";
import { layoutProblems } from "../../../support/display/display";
import {
  addressCheck,
  barCheck,
  boolCheck,
  floorCheck,
  focusCheck,
  heightCheck,
  liveCheck,
  overflowCheck,
  stillCheck,
  textCheck,
  toastCheck,
  type Boxes,
} from "../../../support/device-check/check";
import { aboveCheck, apartCheck, inViewCheck } from "../../../support/device-check/check.placement";

// Self-tests of the device check (US-DEV-01, issue 2504), part 2: the reusable checks judge fake measurements, and the placement
// checks (issue 3008) judge the boxes of the keyboard, the note and the overlap. Pure: no browser, no server. Part 1 (filters,
// matrix, flows) is display-checks.device.self.spec.ts; part 3 (the summaries and the table) is display-checks.device.self-summary.spec.ts.

/** Boxes of the named controls at the given positions (80 x 44 px each); a name without a position is not shown. */
const boxes = (at: Record<string, { x: number; y: number }>, names: string[]): Boxes =>
  Object.fromEntries(
    names.map((n) => [n, at[n] ? { ...at[n], width: 80, height: 44 } : null]),
  ) as Boxes;

test.describe("US-DEV-01 self-test: the controls and the page do not move under the finger", () => {
  const names = ["messen", "behandeln"];
  const before = boxes({ messen: { x: 10, y: 700 }, behandeln: { x: 150, y: 700 } }, names);

  test("US-DEV-01 a control that moves under the finger fails by name", () => {
    const moved = boxes({ messen: { x: 10, y: 672 }, behandeln: { x: 150, y: 700 } }, names);
    const bad = stillCheck(before, moved);
    expect(bad.ok).toBe(false);
    expect(bad.detail).toContain("messen moved 28 px up");
  });

  test("US-DEV-01 a move within 1 px is no move, and a control that is gone is one", () => {
    const fine = boxes({ messen: { x: 10.4, y: 700.5 }, behandeln: { x: 150, y: 700 } }, names);
    expect(stillCheck(before, fine).ok).toBe(true);
    const gone = stillCheck(before, boxes({ behandeln: { x: 150, y: 700 } }, names));
    expect(gone.detail).toContain("messen is gone");
  });

  test("US-DEV-01 a page that grows by a result line fails the height check", () => {
    expect(heightCheck(1200, 1200).ok).toBe(true);
    expect(heightCheck(1200, 1252).detail).toContain("52 px");
  });
});

test.describe("US-DEV-01 self-test: focus, announcements and toasts", () => {
  test("US-DEV-01 the focus on the body after an action fails; the focus on an element passes", () => {
    expect(focusCheck("BODY").ok).toBe(false);
    expect(focusCheck(null).ok).toBe(false);
    expect(focusCheck('button "Rückgängig"').ok).toBe(true);
  });

  test("US-DEV-01 a result is announced only when a live region says it", () => {
    expect(liveCheck(["„Pflanze“ als gegossen eingetragen."], "als gegossen eingetragen").ok).toBe(
      true,
    );
    expect(liveCheck([], "als gegossen eingetragen").ok).toBe(false);
  });

  test("US-DEV-01 a toast for a success fails the toast check", () => {
    expect(toastCheck(0).ok).toBe(true);
    expect(toastCheck(1).measured).toBe("1 toast");
  });
});

test.describe("US-DEV-01 self-test: overflow, floors, text size and yes-or-no checks", () => {
  test("US-DEV-01 a sideways problem fails the overflow check; a vertical cut-off does not", () => {
    expect(overflowCheck(["page scrolls sideways (420 > 393)"]).ok).toBe(false);
    expect(overflowCheck(["sticks out (380..420 of 393): button"]).ok).toBe(false);
    expect(overflowCheck(["cuts off below (300 > 200): div"]).ok).toBe(true);
  });

  test("US-DEV-01 a size below the floor fails the floor check; other findings do not", () => {
    expect(floorCheck([["frame", "frame: page 1.20"]]).ok).toBe(true);
    const low = floorCheck([["size", "size: row li is 20 px high (at least 36 px)"]]);
    expect(low.ok).toBe(false);
    expect(low.detail).toContain("at least 36 px");
  });

  test("US-DEV-01 the text size check reads 32 px as 200 % and 16 px as 100 %", () => {
    expect(textCheck(32, "200").ok).toBe(true);
    expect(textCheck(16, "200").ok).toBe(false);
    expect(textCheck(16, "100").ok).toBe(true);
  });

  test("US-QS-15 · SG-HEAD-04 the top bar is one row of 45 px: 48.6 px or a bar of two rows fails, 45 px passes", () => {
    expect(barCheck(45, "100").ok).toBe(true);
    expect(barCheck(45.4, "100").ok).toBe(true);
    const grown = barCheck(100.6, "100");
    expect(grown.ok).toBe(false);
    expect(grown.measured).toBe("100.6 px");
    expect(grown.detail).toContain("56 px too high");
    expect(barCheck(48.6, "100").ok).toBe(false);
  });

  test("US-QS-15 · SG-HEAD-04 no bar from lg, and no judgement at 200 % text (optional, owner decision 2026-12-13)", () => {
    expect(barCheck(null, "100")).toMatchObject({ ok: true, measured: "no top bar shown" });
    expect(barCheck(97, "200").ok).toBe(true);
  });

  test("US-DEV-01 a yes-or-no property fails when the page reports no", () => {
    expect(boolCheck("online: navigator.onLine is true (PF-040)", false, "false").ok).toBe(false);
  });

  test("US-DEV-01 an address that lands elsewhere fails by name; the same address passes (issue 2937)", () => {
    const list = "/collection?view=plants";
    const name = "back: the chevron leads to the list";
    expect(addressCheck(name, list, list).ok).toBe(true);
    const other = addressCheck(name, list, "/today");
    expect(other.ok).toBe(false);
    expect(other.measured).toBe("/today");
    expect(other.detail).toContain("/collection?view=plants");
  });
});

test.describe("US-DEV-01 self-test: the keyboard, the note and the overlap (issue 3008)", () => {
  const view = { width: 360, height: 400 };
  const at = (y: number, height = 44) => ({ x: 16, y, width: 200, height });

  test("US-DEV-01 a control above the keyboard passes the in-view check; one under it fails", () => {
    expect(inViewCheck("Sichern", at(300), view).ok).toBe(true);
    const under = inViewCheck("Sichern", at(380), view);
    expect(under.ok).toBe(false);
    expect(under.detail).toContain("under the on-screen keyboard");
    expect(inViewCheck("Sichern", null, view).ok).toBe(false);
  });

  test("US-DEV-01 a note under the title passes the above check; a note reaching into the title fails", () => {
    expect(aboveCheck("note under title", at(60, 30), at(90, 20)).ok).toBe(true);
    expect(aboveCheck("note under title", at(60, 40), at(80, 20)).ok).toBe(false);
    expect(aboveCheck("note under title", null, at(80)).ok).toBe(false);
  });

  test("US-DEV-01 two controls side by side pass the apart check; covered ones fail", () => {
    expect(apartCheck("side by side", at(10), { ...at(10), x: 240 }).ok).toBe(true);
    expect(apartCheck("covered", at(10), { ...at(20) }).ok).toBe(false);
    expect(apartCheck("apart below", at(10), at(60)).ok).toBe(true);
  });
});

test.describe("US-DEV-01 self-test: intentional sideways scrollers", () => {
  const rows = `<style>body{margin:0}.row{display:flex;gap:8px;overflow-x:auto;width:300px}
    .row>*{flex:none;width:200px;height:40px}</style>
    <div class="row" data-scroll-x="cards"><div>a</div><div>b</div><div>c</div></div>
    <div class="row" data-scroll-x="chips"><span>x</span><span>y</span><span>z</span></div>`;

  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
  });

  test("US-DEV-01 a card row and a chip row pass the overflow check", async ({ page }) => {
    await page.setContent(rows);
    expect((await layoutProblems(page, { skipScrollX: true })).join("\n")).toBe("");
  });

  test("US-DEV-01 a real overflow next to the scrollers still fails", async ({ page }) => {
    await page.setContent(`${rows}<p style="width:600px;margin:0">sticks out</p>`);
    const problems = await layoutProblems(page, { skipScrollX: true });
    expect(overflowCheck(problems).ok).toBe(false);
    expect(problems.join("\n")).toContain("sticks out");
  });

  test("US-DEV-01 without the mark, a scroller's content still counts", async ({ page }) => {
    await page.setContent(rows.replaceAll("data-scroll-x", "data-x"));
    expect(overflowCheck(await layoutProblems(page, { skipScrollX: true })).ok).toBe(false);
  });
});
