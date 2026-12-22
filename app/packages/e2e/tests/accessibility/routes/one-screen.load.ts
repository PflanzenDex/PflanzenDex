import { mkdirSync, writeFileSync } from "node:fs";
import { expect } from "@playwright/test";
import {
  DEFAULT_DEVICES,
  EMULATED_DEVICES,
  THEMES,
  type Theme,
} from "../../../support/device-check/device";
import type { Shift } from "../../../support/display/one-screen/judge.shift";
import { SCREENS, type Screen } from "../../../support/display/one-screen/register";
import { signInState, test } from "../../../support/display/one-screen/sign-in";
import {
  LOADING_LINE_MS,
  LOAD_CASES,
  SKELETON_DELAY_MS,
  SLOW_4G,
  lineDelay,
  shiftSum,
  shiftsOfView,
  type LoadCase,
  type ShiftDetail,
} from "./one-screen.load.cases";
import { trace } from "./one-screen.load.hold";
import { heldLoad, type HeldLoad, type Target } from "./one-screen.load.run";
import type { Snapshot } from "./one-screen.load.snapshot";

// The load check of US-QS-32 (SG-STATE-02, F-0113, F-0139), registered from one-screen.checks.ts: its cases and values are in
// one-screen.load.cases.ts, the cold load of one view in one-screen.load.run.ts.

function dump(t: Target, result: HeldLoad): void {
  const dir = process.env["LOAD_DEBUG_DIR"];
  if (!dir) return;
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- the debug folder that the tester names, a scratch folder
  mkdirSync(dir, { recursive: true });
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- a file of the debug folder, named by this tool
  writeFileSync(
    `${dir}/${t.screen.id}-${t.device.id}-${t.theme}.json`,
    JSON.stringify(result, null, 2),
  );
}

/** The shifts of a load as one line each, for the failure text: when, how much, which elements moved. */
function describeShifts(shifts: readonly Shift[]): string[] {
  return shifts
    .filter((s) => !s.recent)
    .map((s) => `${Math.round(s.t)} ms: ${s.value.toFixed(4)} ${s.sources.join(" ")}`);
}

// The quiet line of a sheet or a pushed page (US-QS-32): "Lädt …" 1 s after the box of the line mounted, in place of its first skeleton line.
function expectQuietLine(screen: Screen, result: HeldLoad): void {
  const slow = result.snapshots[1] as Snapshot;
  expect(slow.line, `${screen.id}: the quiet line after 1 s`).toBe("Lädt …");
  const wait = lineDelay(result.at);
  expect(wait, `${screen.id}: the box of the quiet line and the line both showed`).not.toBeNull();
  // A page shows its skeleton when it mounts, so the line comes 1 s later. The body of a sheet mounts into a detached node before the
  // lazy panel (Vaul) is there (`ResponsiveModal`), so the skeleton shows when the panel arrives and the line comes at most 1 s later.
  expect(wait, `${screen.id}: the quiet line is not there at once`).toBeGreaterThanOrEqual(
    result.sheet ? 1 : LOADING_LINE_MS - 50,
  );
  expect(wait, `${screen.id}: the quiet line comes at 1 s`).toBeLessThan(LOADING_LINE_MS + 1000);
}

// A view that fills its values in place (`inPlace`, issue 3109): the labels stand while the data is held, and every block
// keeps its place and height when the data arrives. The width of a line may grow with its value.
function expectInPlace(screen: Screen, load: NonNullable<LoadCase["inPlace"]>, result: HeldLoad) {
  const [open, , loaded] = result.snapshots as [Snapshot, Snapshot, Snapshot];
  const places = (s: Snapshot) => s.places.map(({ x, y, height }) => ({ x, y, height }));
  const held = open.places.map((p) => p.text).join(" ");
  for (const label of load.labels)
    expect(held, `${screen.id}: the label stands while its value is held`).toContain(label);
  expect(places(loaded), `${screen.id}: a block moved when the value arrived`).toEqual(
    places(open),
  );
}

// What a held load must show (US-QS-32): the skeleton at once for a sheet, the quiet line 1 s after the skeleton (not on a destination
// page, `noLine`), the skeleton gone with the data, and no layout shift from the opening of the view on.
function expectLoad(screen: Screen, load: LoadCase, result: HeldLoad): void {
  const [open, slow, loaded] = result.snapshots as [Snapshot, Snapshot, Snapshot];
  expect(
    describeShifts(shiftsOfView(result.shifts, result.detail, result.sheet)),
    `${screen.id}: layout shift`,
  ).toEqual([]);
  if (load.inPlace) return expectInPlace(screen, load.inPlace, result);
  expect(open.skeletons, `${screen.id}: no skeleton while its data is held`).toBeGreaterThan(0);
  expect(slow.skeletons, `${screen.id}: the skeleton stays after 1 s`).toBeGreaterThan(0);
  if (!load.noLine) expectQuietLine(screen, result);
  if (result.sheet)
    expect(
      (result.at.skeleton ?? Infinity) - result.from,
      `${screen.id}: the skeleton of a sheet shows at once, before the delay of a part`,
    ).toBeLessThan(SKELETON_DELAY_MS - 50);
  expect(loaded.skeletons, `${screen.id}: the skeleton goes with the data`).toBe(0);
}

/** The phones of the load check: the devices of a blank DEVICE, without the on-request tablet (issue 2937). */
const LOAD_DEVICES = EMULATED_DEVICES.filter((d) => DEFAULT_DEVICES.includes(d.id));

export function loadTests(screens: readonly Screen[], api: string): void {
  // Both themes only while the shots are taken (LOAD_SHOTS_DIR): the layout does not depend on the colours.
  const themes: readonly Theme[] = process.env["LOAD_SHOTS_DIR"] ? THEMES : ["light"];
  test.describe("US-QS-32 load check: a view with held data keeps its shape (SG-STATE-02, F-0113, F-0139)", () => {
    for (const load of LOAD_CASES) {
      const screen = screens.find((s) => s.id === load.screen);
      if (!screen) continue;
      for (const device of LOAD_DEVICES) {
        test(`US-QS-32 load check: ${screen.id} on ${device.label} shows its skeleton and does not move`, async ({
          browser,
        }) => {
          test.setTimeout(180_000);
          trace(screen.id, "sign in");
          const state = await signInState(browser, screen.account);
          trace(screen.id, "signed in");
          for (const theme of themes) {
            const target: Target = { browser, state, api, screen, load, device, theme };
            const result = await heldLoad(target);
            dump(target, result);
            expectLoad(screen, load, result);
          }
        });
      }
    }
  });
}

export function loadSelfTests(): void {
  test("US-QS-32 the load check runs on the three emulated phones over slow 4G with the values of Lighthouse", () => {
    expect(LOAD_DEVICES.map((d) => d.id)).toEqual(["iphone16", "oneplus15r", "small-android"]);
    expect(SLOW_4G).toEqual({
      offline: false,
      latency: 150,
      downloadThroughput: 209_715.2,
      uploadThroughput: 96_000,
    });
    expect(LOADING_LINE_MS).toBe(1000);
  });

  test("US-QS-32 every view of the load check is a screen of the register, once", () => {
    const ids = LOAD_CASES.map((c) => c.screen);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(SCREENS.map((s) => s.id)).toContain(id);
    for (const c of LOAD_CASES)
      if (c.byStep)
        expect(SCREENS.find((s) => s.id === c.screen)?.steps?.length).toBeGreaterThan(0);
  });

  test("US-QS-32 only the destination page Heute is exempt from the quiet line; every sheet and pushed page of the load check has it", () => {
    const exempt = LOAD_CASES.filter((c) => c.noLine);
    expect(exempt.map((c) => c.screen)).toEqual(["today-new-keeper", "today-hint"]);
    for (const c of exempt) expect(SCREENS.find((s) => s.id === c.screen)?.path).toBe("/today");
  });

  test("US-QS-32 · US-MON-05 only the facts of a plant (last watering, repot) fill in in place, for one plant with data and one without", () => {
    const inPlace = LOAD_CASES.filter((c) => c.inPlace);
    expect(inPlace.map((c) => c.screen)).toEqual([
      "collection-plant-layer",
      "collection-plant-layer-hint",
    ]);
    expect(inPlace.map((c) => c.answer !== undefined)).toEqual([true, false]);
    for (const c of inPlace)
      for (const read of ["repot-plan", "watering"])
        expect(c.held.test(`/specimens/e1/${read}`)).toBe(true);
  });

  test("US-QS-32 a sheet counts the shifts of its own boxes, a page all of them", () => {
    const shift = (t: number): Shift => ({ t, value: 0.1, recent: false, sources: [] });
    const detail = (inDialog: boolean): ShiftDetail => ({
      t: 0,
      value: 0.1,
      recent: false,
      sources: [{ node: "div", class: "", inDialog, from: [0, 0, 1, 1], to: [0, 9, 1, 1] }],
    });
    const shifts = [shift(100), shift(900), shift(1200)];
    const boxes = [detail(false), detail(true), detail(true)];
    expect(shiftsOfView(shifts, boxes, true).map((s) => s.t)).toEqual([900, 1200]);
    expect(shiftsOfView(shifts, boxes, false).map((s) => s.t)).toEqual([100, 900, 1200]);
  });

  test("US-QS-32 the wait for the quiet line is the time from the mount of its box to the line, and unknown while one is missing", () => {
    expect(lineDelay({ skeleton: 100, box: 120, line: 1130 })).toBe(1010);
    expect(lineDelay({ skeleton: 120, box: 120 })).toBeNull();
    expect(lineDelay({})).toBeNull();
  });

  test("US-QS-32 the shift of a load is the plain sum, and a shift that input caused does not count", () => {
    const shift = (value: number, recent = false): Shift => ({ t: 0, value, recent, sources: [] });
    expect(shiftSum([])).toBe(0);
    expect(shiftSum([shift(0.004), shift(0.0004)])).toBeCloseTo(0.0044, 6);
    expect(shiftSum([shift(0.3, true)])).toBe(0);
  });
}
