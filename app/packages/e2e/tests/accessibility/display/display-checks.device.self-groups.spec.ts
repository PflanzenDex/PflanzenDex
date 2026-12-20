import { devices as presets, expect, test } from "@playwright/test";
import { SCREENS } from "../../../support/display/one-screen/register";
import {
  DEFAULT_DEVICES,
  DEVICE_GROUPS,
  DEVICE_IDS,
  EMULATED_DEVICES,
  ON_REQUEST_DEVICES,
  emulatedOf,
  type Cell,
  type DeviceId,
} from "../../../support/device-check/device";
import {
  cellCount,
  parseFilters,
  type RawFilters,
} from "../../../support/device-check/device.filters";
import { contextOptionsOf } from "../../../support/device-check/device.open";

// Self-tests of the device check, part 2 (US-DEV-01, issue 3009): the tablets and the desktops, the groups `tablets` and `desktops`,
// the mixed lists and the refusals. Pure: no browser, no server. Part 1 is in display-checks.device.self.spec.ts.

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

const DESKTOP_UA = presets["Desktop Chrome"].userAgent ?? "";
const DESKTOP_IDS: readonly DeviceId[] = DEVICE_GROUPS.desktops;

// The six devices of issue 3009: id, label, width, height, scale and touch flag, as the owner chose them (decision 2026-12-19).
type NewDevice = [DeviceId, string, number, number, number, boolean];
const NEW_DEVICES: readonly NewDevice[] = [
  ["tablet-portrait", "iPad 768 x 1024", 768, 1024, 2, true],
  ["tablet-air", "iPad Air 820 x 1180", 820, 1180, 2, true],
  ["tablet-landscape", "iPad landscape 1024 x 768", 1024, 768, 2, true],
  ["laptop", "Laptop 1280 x 800", 1280, 800, 2, false],
  ["desktop", "Desktop 1920 x 1080", 1920, 1080, 1, false],
  ["wide", "Wide 2560 x 1440", 2560, 1440, 1, false],
];

test.describe("US-DEV-01 self-test: the tablets and the desktops, their size and touch (issue 3009)", () => {
  for (const [id, label, width, height, deviceScaleFactor, touch] of NEW_DEVICES) {
    test(`US-DEV-01 (issue 3009) ${id} is ${label}: its size, scale, touch and user agent`, () => {
      const device = emulatedOf(id);
      expect(device).toMatchObject({
        label,
        width,
        height,
        deviceScaleFactor,
        touch,
        phone: false,
      });
      if (DESKTOP_IDS.includes(id)) expect(device?.userAgent).toBe(DESKTOP_UA);
      else expect(device?.userAgent).toMatch(/iPad/);
    });
  }

  test("US-DEV-01 (issue 3009) the phones and the tablets are touch devices, the desktops are not", () => {
    for (const device of EMULATED_DEVICES)
      expect(device.touch, device.id).toBe(!DESKTOP_IDS.includes(device.id));
  });

  test("US-DEV-01 (issue 3009) a desktop context is neither mobile nor touch, a tablet context is both", () => {
    const cell: Cell = {
      kind: "screen",
      id: "today",
      screen: "today",
      device: "desktop",
      theme: "light",
      text: "100",
      forced: false,
    };
    const desktop = emulatedOf("desktop");
    const tablet = emulatedOf("tablet-air");
    if (!desktop || !tablet)
      throw new Error("device-check: the desktop and the tablet are emulated");
    expect(contextOptionsOf(desktop, cell)).toMatchObject({
      isMobile: false,
      hasTouch: false,
      deviceScaleFactor: 1,
      viewport: { width: 1920, height: 1080 },
    });
    expect(contextOptionsOf(tablet, { ...cell, device: "tablet-air" })).toMatchObject({
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 2,
    });
  });
});

test.describe("US-DEV-01 self-test: the groups and the mixed lists (issue 3009)", () => {
  test("US-DEV-01 (issue 3009) DEVICE=tablets is the three tablets and DEVICE=desktops the three desktops, in the matrix order", () => {
    const tablets = filtersOf({ DEVICE_CHECK_SCREEN: "today", DEVICE_CHECK_DEVICE: "tablets" });
    expect(tablets.devices).toEqual(["tablet-portrait", "tablet-air", "tablet-landscape"]);
    expect(cellCount(tablets)).toBe(6);
    expect(
      filtersOf({ DEVICE_CHECK_SCREEN: "today", DEVICE_CHECK_DEVICE: "desktops" }).devices,
    ).toEqual(["laptop", "desktop", "wide"]);
  });

  test("US-DEV-01 (issue 3009) a mixed list expands its groups in the matrix order, and a device named twice is kept once", () => {
    const devicesOfList = (value: string) =>
      filtersOf({ DEVICE_CHECK_SCREEN: "today", DEVICE_CHECK_DEVICE: value }).devices;
    expect(devicesOfList("tablets,iphone16")).toEqual([
      "iphone16",
      "tablet-portrait",
      "tablet-air",
      "tablet-landscape",
    ]);
    expect(devicesOfList("wide,tablet-air,desktops,laptop")).toEqual([
      "tablet-air",
      "laptop",
      "desktop",
      "wide",
    ]);
    expect(devicesOfList("tablet-air,tablets")).toEqual([
      "tablet-portrait",
      "tablet-air",
      "tablet-landscape",
    ]);
  });

  test("US-DEV-01 (issue 3009) a blank DEVICE is still the three phones, and each new device is on request only", () => {
    expect(filtersOf({ DEVICE_CHECK_SCREEN: "today", DEVICE_CHECK_DEVICE: "" }).devices).toEqual([
      "iphone16",
      "oneplus15r",
      "small-android",
    ]);
    expect(DEVICE_IDS.indexOf("wide")).toBe(DEVICE_IDS.indexOf("phone") - 1);
    expect(DEFAULT_DEVICES).toEqual(["iphone16", "oneplus15r", "small-android"]);
    for (const [id] of NEW_DEVICES) {
      expect(ON_REQUEST_DEVICES, id).toContain(id);
      expect(DEFAULT_DEVICES, id).not.toContain(id);
    }
  });
});

test.describe("US-DEV-01 self-test: the refusals of the groups and of WebKit (issue 3009)", () => {
  test("US-DEV-01 (issue 3009) an unknown group is refused by name, with the groups and the closest ids", () => {
    const message = refusalOf({ DEVICE_CHECK_SCREEN: "today", DEVICE_CHECK_DEVICE: "tablts" });
    expect(message).toContain('unknown device "tablts"');
    expect(message).toContain('"tablets"');
    expect(message).toContain("the groups are: tablets, desktops");
    expect(
      refusalOf({ DEVICE_CHECK_SCREEN: "today", DEVICE_CHECK_DEVICE: "constructor" }),
    ).toContain('unknown device "constructor"');
  });

  test("US-DEV-01 (issue 3009) WebKit refuses each new device and the groups by name, and runs the iPhone 16 only", () => {
    const webkit = (device: string) =>
      refusalOf({
        DEVICE_CHECK_SCREEN: "today",
        DEVICE_CHECK_ENGINE: "webkit",
        DEVICE_CHECK_DEVICE: device,
      });
    for (const [id] of NEW_DEVICES)
      expect(webkit(id), id).toContain(`DEVICE "${id}" is refused with webkit`);
    expect(webkit("tablets")).toContain(
      'DEVICE "tablet-portrait", "tablet-air", "tablet-landscape" is refused with webkit',
    );
    expect(webkit("desktops")).toContain("is refused with webkit");
    expect(webkit("iphone16")).toBe("");
  });
});
