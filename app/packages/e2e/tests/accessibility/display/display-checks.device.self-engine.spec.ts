import { expect, test } from "@playwright/test";
import { SCREENS } from "../../../support/display/one-screen/register";
import { DEFAULT_DEVICES, ENGINE_DEVICES } from "../../../support/device-check/device";
import {
  cellCount,
  engineOf,
  parseFilters,
  type RawFilters,
} from "../../../support/device-check/device.filters";
import {
  summaryJson,
  summaryMarkdown,
  type RunMeta,
} from "../../../support/device-check/report.render";

// Self-tests of the device check (US-DEV-01, issue 2911): the browser engine. ENGINE picks Chromium (the default, the whole matrix)
// or WebKit (the iPhone 16 size only). Pure: no browser, no server. The other filters are in display-checks.device.self.spec.ts.

const SCREEN_IDS = SCREENS.map((s) => s.id);
const filtersOf = (raw: RawFilters) => parseFilters(raw, { screens: SCREEN_IDS, flows: [] });
const refusalOf = (raw: RawFilters): string => {
  try {
    filtersOf(raw);
  } catch (error) {
    return (error as Error).message;
  }
  return "";
};

test.describe("US-DEV-01 self-test: the engine of the run (issue 2911)", () => {
  test("US-DEV-01 a blank ENGINE is Chromium, and Chromium keeps the defaults of the matrix", () => {
    expect(engineOf(undefined)).toBe("chromium");
    expect(engineOf("   ")).toBe("chromium");
    const f = filtersOf({ DEVICE_CHECK_SCREEN: "today" });
    expect(f.engine).toBe("chromium");
    expect(f.devices).toEqual(DEFAULT_DEVICES);
  });

  test("US-DEV-01 ENGINE=webkit runs the iPhone 16 size only: one screen is 1 device x 2 themes x 1 text size = 2 cells", () => {
    const f = filtersOf({ DEVICE_CHECK_SCREEN: " today ", DEVICE_CHECK_ENGINE: "webkit" });
    expect(f.engine).toBe("webkit");
    expect(ENGINE_DEVICES.webkit.defaults).toEqual(["iphone16"]);
    expect(f.devices).toEqual(["iphone16"]);
    expect(cellCount(f)).toBe(2);
  });

  test("US-DEV-01 an unknown ENGINE is refused by name, with the closest engine and the valid values", () => {
    const message = refusalOf({ DEVICE_CHECK_SCREEN: "today", DEVICE_CHECK_ENGINE: "webkt" });
    expect(message).toContain('unknown engine "webkt"');
    expect(message).toContain('did you mean "webkit"');
    expect(message).toContain("the valid values are: chromium, webkit");
  });

  test("US-DEV-01 a list of engines is refused: one engine per run", () => {
    const message = refusalOf({
      DEVICE_CHECK_SCREEN: "today",
      DEVICE_CHECK_ENGINE: "chromium,webkit",
    });
    expect(message).toContain('unknown engine "chromium,webkit"');
  });

  test("US-DEV-01 WebKit refuses a device other than the iPhone 16 by name, and accepts DEVICE=iphone16", () => {
    const message = refusalOf({
      DEVICE_CHECK_SCREEN: "today",
      DEVICE_CHECK_ENGINE: "webkit",
      DEVICE_CHECK_DEVICE: "oneplus15r,iphone16",
    });
    expect(message).toContain("engine webkit runs only iphone16");
    expect(message).toContain('DEVICE "oneplus15r" is refused with webkit');
    expect(
      refusalOf({
        DEVICE_CHECK_SCREEN: "today",
        DEVICE_CHECK_ENGINE: "webkit",
        DEVICE_CHECK_DEVICE: "phone",
      }),
    ).toContain('DEVICE "phone" is refused with webkit');
    expect(
      filtersOf({
        DEVICE_CHECK_SCREEN: "today",
        DEVICE_CHECK_ENGINE: "webkit",
        DEVICE_CHECK_DEVICE: "iphone16",
      }).devices,
    ).toEqual(["iphone16"]);
  });
});

test.describe("US-DEV-01 self-test: the summaries name the engine (issue 2911)", () => {
  test("US-DEV-01 the Markdown and JSON summaries carry the engine of the run", () => {
    const meta: RunMeta = {
      startedAt: "2026-12-15T10-00-00",
      engine: "webkit",
      filters: "SCREEN=today",
      phone: "not asked",
      notes: [],
    };
    expect(summaryMarkdown([], meta)).toContain("Engine: webkit.");
    expect((JSON.parse(summaryJson([], meta)) as { engine: string }).engine).toBe("webkit");
  });
});
