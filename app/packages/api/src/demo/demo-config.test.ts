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
    expect(demoModeFromEnv({ DEMO_MODE: "on" })).toBe(true);
    expect(demoModeFromEnv({ DEMO_MODE: " on " })).toBe(true);
  });

  it("US-ACC-07 stops the start on any other value, so a typo never turns the switch on or off silently", () => {
    for (const value of ["true", "1", "yes", "ON", "production"]) {
      expect(() => demoModeFromEnv({ DEMO_MODE: value })).toThrow(
        /DEMO_MODE must be "on" or "off"/,
      );
    }
  });

  it("US-ACC-07 refuses DEMO_MODE=on in a production environment", () => {
    expect(() => demoModeFromEnv({ DEMO_MODE: "on", PFLANZENDEX_ENV: "prod" })).toThrow(
      /refused when PFLANZENDEX_ENV is "prod"/,
    );
    expect(() => demoModeFromEnv({ DEMO_MODE: "on", PFLANZENDEX_ENV: "production" })).toThrow(
      /refused/,
    );
  });

  it("US-ACC-07 allows the switch in the test environment and keeps production off without it", () => {
    expect(demoModeFromEnv({ DEMO_MODE: "on", PFLANZENDEX_ENV: "test" })).toBe(true);
    expect(demoModeFromEnv({ DEMO_MODE: "off", PFLANZENDEX_ENV: "prod" })).toBe(false);
  });
});
