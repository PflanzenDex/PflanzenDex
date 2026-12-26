import { expect, test } from "@playwright/test";
import type { Cell } from "../../../support/device-check/device";
import { mediaOptionsOf } from "../../../support/device-check/device.open";
import { needsFreshSession } from "../../../support/device-check/device.phone.run";

// Self-tests of the device check (US-DEV-01, issue 2703), part 4: what the real phone is told about its media and when it starts
// from an empty session. Pure: no browser, no server, no phone. Parts 1 to 3 are the sibling specs display-checks.device.self*.spec.ts.

const cell = (over: Partial<Cell> = {}): Cell => ({
  kind: "screen",
  id: "today",
  screen: "today",
  device: "phone",
  theme: "dark",
  text: "100",
  forced: false,
  ...over,
});

test.describe("US-DEV-01 self-test: the media of a cell (issue 2703)", () => {
  test("US-DEV-01 the real phone keeps its own night mode: no colour scheme is pinned (colorScheme null)", () => {
    expect(mediaOptionsOf(cell({ theme: "dark" }), false)).toEqual({
      colorScheme: null,
      forcedColors: "none",
    });
    expect(mediaOptionsOf(cell({ theme: "light" }), false).colorScheme).toBeNull();
  });

  test("US-DEV-01 an emulated device gets the theme of its cell", () => {
    expect(mediaOptionsOf(cell({ device: "iphone16", theme: "dark" }), true).colorScheme).toBe(
      "dark",
    );
    expect(
      mediaOptionsOf(cell({ device: "small-android", theme: "light" }), true).colorScheme,
    ).toBe("light");
  });

  test("US-DEV-01 forced colors are active only when the cell asks for them, on the phone and emulated", () => {
    for (const emulateTheme of [false, true]) {
      expect(mediaOptionsOf(cell({ forced: true }), emulateTheme).forcedColors).toBe("active");
      expect(mediaOptionsOf(cell({ forced: false }), emulateTheme).forcedColors).toBe("none");
    }
  });
});

test.describe("US-DEV-01 self-test: when a phone cell starts from an empty session (issue 2703)", () => {
  test("US-DEV-01 a signed-out screen after a named account starts signed out (the old session is cleared)", () => {
    expect(needsFreshSession("anon", "test")).toBe(true);
  });

  test("US-DEV-01 a signed-out screen after a signed-out screen keeps the empty session", () => {
    expect(needsFreshSession("anon", "anon")).toBe(false);
  });

  test("US-DEV-01 a named account after a signed-out screen starts fresh, so does another account", () => {
    expect(needsFreshSession("test", "anon")).toBe(true);
    expect(needsFreshSession("test", "other")).toBe(true);
  });

  test("US-DEV-01 the same named account keeps its session", () => {
    expect(needsFreshSession("test", "test")).toBe(false);
  });

  test("US-DEV-01 an unknown state (empty, the start of a run) clears for every account, signed out included", () => {
    expect(needsFreshSession("anon", "")).toBe(true);
    expect(needsFreshSession("test", "")).toBe(true);
  });
});
