import { expect, test } from "@playwright/test";
import { SCREENS } from "../../../support/display/one-screen/register";
import {
  cellName,
  DEFAULT_DEVICES,
  EMULATED_DEVICES,
  type Cell,
} from "../../../support/device-check/device";
import {
  cellCount,
  cellsOf,
  listOf,
  parseFilters,
  similarOf,
  type RawFilters,
} from "../../../support/device-check/device.filters";
import { checkFlow, flowFilesOf, loadFlows } from "../../../support/device-check/flow";
import { writesSelfTests } from "./display-checks.device.writes";

// Self-tests of the device check (US-DEV-01, issue 2504), part 1: the filters refuse an unknown value before anything starts, the
// matrix and the flows. Pure: no browser, no server. The checks and the summary are in display-checks.device.self-checks.spec.ts.

const SCREEN_IDS = SCREENS.map((s) => s.id);
/** The flows of the folder (issue 2937 added the five navigation flows), sorted by name as loadFlows returns them. */
const FLOW_NAMES = [
  "archived-plant",
  "back-at-tab-start",
  "back-vs-chevron",
  "cold-start-restore",
  "empty-address-fallback",
  "friend-request",
  "friends-unlock-tap",
  "growth-line-after-measure",
  "import-result-d234",
  "location-delete-undo",
  "password-reset-view",
  "plant-archive-reason",
  "plant-create-step-two",
  "rest-period-hint",
  "sign-in-keyboard",
  "sign-up-view",
  "undo-show-all",
  "water-plant",
  "wish-bought-device",
  "zone-delete",
];
const filtersOf = (raw: RawFilters, flows: string[] = []) =>
  parseFilters(raw, { screens: SCREEN_IDS, flows });
const refusalOf = (raw: RawFilters, flows: string[] = []): string => {
  try {
    filtersOf(raw, flows);
  } catch (error) {
    return (error as Error).message;
  }
  return "";
};

test.describe("US-DEV-01 self-test: the filters refuse unknown values and default to the matrix", () => {
  test("US-DEV-01 the defaults are the three emulated devices, both themes and 100 % text", () => {
    const f = filtersOf({ DEVICE_CHECK_SCREEN: "today" });
    expect(f.devices).toEqual(DEFAULT_DEVICES);
    expect(DEFAULT_DEVICES).toEqual(["iphone16", "oneplus15r", "small-android"]);
    expect(f.themes).toEqual(["light", "dark"]);
    expect(f.texts).toEqual(["100"]);
    expect(f.forced).toBe(false);
  });

  test("US-DEV-01 one screen on the matrix is 3 devices x 2 themes x 1 text size = 6 cells", () => {
    const f = filtersOf({ DEVICE_CHECK_SCREEN: "today" });
    expect(cellCount(f)).toBe(6);
    expect(cellsOf(f, () => "").length).toBe(6);
  });

  test("US-DEV-01 an unknown screen id is refused by name, with the closest ids", () => {
    const message = refusalOf({ DEVICE_CHECK_SCREEN: "todya" });
    expect(message).toContain('unknown screen "todya"');
    expect(message).toContain('did you mean "today"');
  });

  test("US-DEV-01 an unknown device, theme or text size is refused with the valid values", () => {
    expect(refusalOf({ DEVICE_CHECK_SCREEN: "today", DEVICE_CHECK_DEVICE: "pixel9" })).toContain(
      "iphone16, oneplus15r, small-android, tablet, phone",
    );
    expect(refusalOf({ DEVICE_CHECK_SCREEN: "today", DEVICE_CHECK_THEME: "sepia" })).toContain(
      "light, dark",
    );
    expect(refusalOf({ DEVICE_CHECK_SCREEN: "today", DEVICE_CHECK_TEXT: "150" })).toContain(
      "100, 200",
    );
  });

  test("US-DEV-01 a run with neither SCREEN nor FLOW is refused: the whole register is not a run of this tool", () => {
    expect(refusalOf({})).toContain("give SCREEN=<id>");
    expect(refusalOf({ DEVICE_CHECK_SCREEN: "  " })).toContain("give SCREEN=<id>");
  });

  test("US-DEV-01 an unknown flow name is refused, and FORCED takes only 0 or 1", () => {
    expect(refusalOf({ DEVICE_CHECK_FLOW: "water" }, ["water-plant"])).toContain(
      'unknown flow "water"',
    );
    expect(refusalOf({ DEVICE_CHECK_SCREEN: "today", DEVICE_CHECK_FORCED: "yes" })).toContain(
      'FORCED "yes"',
    );
  });

  test("US-DEV-01 blank values mean all, and repeated values are kept once in their first order", () => {
    expect(listOf(" a, ,a ,b")).toEqual(["a", "b"]);
    expect(listOf("")).toEqual([]);
    const f = filtersOf({
      DEVICE_CHECK_SCREEN: "today,today",
      DEVICE_CHECK_THEME: "dark,dark",
      DEVICE_CHECK_TEXT: "",
    });
    expect(f.screens).toEqual(["today"]);
    expect(f.themes).toEqual(["dark"]);
    expect(f.texts).toEqual(["100"]);
  });
});

test.describe("US-DEV-01 self-test: the device list and similar ids", () => {
  test("US-DEV-01 the tablet (issue 2937) runs only when DEVICE names it, never in a blank DEVICE", () => {
    const named = filtersOf({ DEVICE_CHECK_SCREEN: "today", DEVICE_CHECK_DEVICE: "tablet" });
    expect(named.devices).toEqual(["tablet"]);
    expect(cellCount(named)).toBe(2);
    expect(DEFAULT_DEVICES).not.toContain("tablet");
    expect(filtersOf({ DEVICE_CHECK_SCREEN: "today" }).devices).toEqual(DEFAULT_DEVICES);
  });

  test("US-DEV-01 DEVICE=phone is a device of the matrix, next to the emulated ones", () => {
    const f = filtersOf({ DEVICE_CHECK_SCREEN: "today", DEVICE_CHECK_DEVICE: "phone,iphone16" });
    expect(f.devices).toEqual(["iphone16", "phone"]);
    expect(cellCount(f)).toBe(4);
  });

  test("US-DEV-01 a similar id is found by a shared prefix or a small edit", () => {
    expect(similarOf("todya", SCREEN_IDS)).toContain("today");
    expect(similarOf("collection-plant-layr", SCREEN_IDS)).toContain("collection-plant-layer");
  });
});

test.describe("US-DEV-01 self-test: the matrix and the flows", () => {
  test("US-DEV-01 a flow runs on the screen it opens, and the cells carry the forced flag", () => {
    const f = filtersOf(
      { DEVICE_CHECK_FLOW: "water-plant", DEVICE_CHECK_TEXT: "200", DEVICE_CHECK_FORCED: "1" },
      ["water-plant"],
    );
    const cells = cellsOf(f, () => "collection-plant-overview");
    expect(cells.length).toBe(6);
    expect(
      cells.every((c) => c.kind === "flow" && c.screen === "collection-plant-overview" && c.forced),
    ).toBe(true);
  });

  test("US-DEV-01 a cell name is its id, device, theme and text size, with -forced when forced colors are on", () => {
    const cell: Cell = {
      kind: "screen",
      id: "today",
      screen: "today",
      device: "small-android",
      theme: "dark",
      text: "200",
      forced: true,
    };
    expect(cellName(cell)).toBe("today-small-android-dark-200-forced");
    expect(cellName({ ...cell, forced: false })).toBe("today-small-android-dark-200");
  });

  test("US-DEV-01 the flows folder loads: every flow has a kebab name and a screen of the register", async () => {
    const flows = await loadFlows();
    expect(flows.map((f) => f.name)).toEqual(FLOW_NAMES);
    for (const flow of flows) expect(SCREEN_IDS).toContain(flow.screen);
    expect(flowFilesOf().length).toBe(FLOW_NAMES.length);
  });

  test("US-DEV-01 a flow file that names an unknown screen, has no run or a bad name is refused", () => {
    const run = async () => undefined;
    expect(() =>
      checkFlow("x.flow.ts", { name: "x", title: "x", screen: "nowhere", run }, SCREEN_IDS),
    ).toThrow('opens screen "nowhere"');
    expect(() =>
      checkFlow("x.flow.ts", { name: "x", title: "x", screen: "today" }, SCREEN_IDS),
    ).toThrow("defineFlow");
    expect(() =>
      checkFlow("x.flow.ts", { name: "Not Kebab", title: "x", screen: "today", run }, SCREEN_IDS),
    ).toThrow("kebab");
  });

  test("US-DEV-01 the emulated devices are 393, 424 and 360 px wide (issue 2908)", () => {
    const widths = EMULATED_DEVICES.filter((d) => d.id !== "tablet").map((d) => d.width);
    expect(widths).toEqual([393, 424, 360]);
  });

  test("US-DEV-01 the tablet is the portrait iPad mini: 744 px wide, 2x, a tablet user agent (issue 2937)", () => {
    const tablet = EMULATED_DEVICES.find((d) => d.id === "tablet");
    expect(tablet).toMatchObject({ width: 744, height: 1133, deviceScaleFactor: 2, phone: false });
    expect(tablet?.userAgent).toMatch(/iPad/);
  });
});

writesSelfTests();
