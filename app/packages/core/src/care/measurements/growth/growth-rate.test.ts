import { describe, expect, it } from "vitest";
import { DAYS_PER_YEAR } from "../../../kernel";
import { MIN_GROWTH_SPAN_DAYS, growthRate } from "./growth-rate";

const at = (date: string, value: number) => ({ date, value });

describe("US-QS-32 · US-WAC-03 growth rate: one derivation, known only from the minimum span (Q-34, F-0208)", () => {
  it("US-QS-32 the minimum span is 90 days and the one place that says so", () => {
    expect(MIN_GROWTH_SPAN_DAYS).toBe(90);
  });

  it("US-QS-32 a span of exactly 90 days gives the rate in cm/year, (delta value / delta days) x 365", () => {
    // 2026-01-01 to 2026-04-01 are 90 days
    expect(growthRate(at("2026-01-01", 10), at("2026-04-01", 12))).toBeCloseTo(
      (2 / 90) * DAYS_PER_YEAR,
      10,
    );
  });

  it("US-QS-32 · F-0208 a span below 90 days is unknown, however big the step: a slip never becomes 3.633.575 cm/year", () => {
    // 2026-01-01 to 2026-03-31 are 89 days
    expect(growthRate(at("2026-01-01", 10), at("2026-03-31", 12))).toBeNull();
    expect(growthRate(at("2026-11-12", 44), at("2026-11-13", 9999))).toBeNull();
    expect(growthRate(at("2026-11-12", 25), at("2026-12-21", 26))).toBeNull();
  });

  it("US-QS-32 the same day, a reversed pair and the same reading twice are unknown (P-08)", () => {
    expect(growthRate(at("2026-01-01", 10), at("2026-01-01", 12))).toBeNull();
    expect(growthRate(at("2026-06-01", 10), at("2026-01-01", 12))).toBeNull();
    const reading = at("2026-01-01", 10);
    expect(growthRate(reading, reading)).toBeNull();
  });

  it("US-QS-32 · P-08 a malformed or empty date is unknown, never NaN or a rate", () => {
    for (const bad of ["", "not-a-date", "2026-13-45", "01.01.2026"]) {
      expect(growthRate(at(bad, 10), at("2026-12-01", 12))).toBeNull();
      expect(growthRate(at("2026-01-01", 10), at(bad, 12))).toBeNull();
    }
    expect(growthRate(at("", 10), at("", 12))).toBeNull();
  });

  it("US-QS-32 the rate can be negative and zero", () => {
    expect(growthRate(at("2026-01-01", 10), at("2026-07-01", 9))).toBeLessThan(0);
    expect(growthRate(at("2026-01-01", 10), at("2026-07-01", 10))).toBe(0);
  });
});
