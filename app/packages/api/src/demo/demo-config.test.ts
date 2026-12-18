import { describe, expect, it } from "vitest";
import { demoModeFromEnv } from "./demo-config";

// US-ACC-07: the demo switch of the test host. Off by default; any other value stops the start (P-10).
describe("US-ACC-07 the demo switch", () => {
  it("US-ACC-07 is off when DEMO_MODE is unset, empty or off", () => {
    expect(demoModeFromEnv({})).toBe(false);
    expect(demoModeFromEnv({ DEMO_MODE: "" })).toBe(false);
    expect(demoModeFromEnv({ DEMO_MODE: "  " })).toBe(false);
    expect(demoModeFromEnv({ DEMO_MODE: "off" })).toBe(false);
  });

  it("US-ACC-07 is on only with DEMO_MODE=on", () => {
    expect(demoModeFromEnv({ DEMO_MODE: "on", PFLANZENDEX_ENV: "test" })).toBe(true);
    expect(demoModeFromEnv({ DEMO_MODE: " on ", PFLANZENDEX_ENV: "test" })).toBe(true);
  });

  it("US-ACC-07 stops the start on any other value, so a typo never turns the switch on or off silently", () => {
    for (const value of ["true", "1", "yes", "ON", "production"]) {
      expect(() => demoModeFromEnv({ DEMO_MODE: value })).toThrow(
        /DEMO_MODE must be "on" or "off"/,
      );
    }
  });

  it("US-ACC-07 refuses DEMO_MODE=on unless PFLANZENDEX_ENV names the test host or a developer's machine", () => {
    for (const environment of ["prod", "production", "staging", ""]) {
      expect(() => demoModeFromEnv({ DEMO_MODE: "on", PFLANZENDEX_ENV: environment })).toThrow(
        /DEMO_MODE=on needs PFLANZENDEX_ENV "test" or "local"/,
      );
    }
    // Unset counts as unknown: a host that never set the variable (every production host does not) gets no demo.
    expect(() => demoModeFromEnv({ DEMO_MODE: "on" })).toThrow(/needs PFLANZENDEX_ENV/);
  });

  it("US-ACC-07 allows the switch on the test host and on a developer's machine, and keeps production off without it", () => {
    expect(demoModeFromEnv({ DEMO_MODE: "on", PFLANZENDEX_ENV: "test" })).toBe(true);
    expect(demoModeFromEnv({ DEMO_MODE: "on", PFLANZENDEX_ENV: "local" })).toBe(true);
    expect(demoModeFromEnv({ DEMO_MODE: "off", PFLANZENDEX_ENV: "prod" })).toBe(false);
  });
});
