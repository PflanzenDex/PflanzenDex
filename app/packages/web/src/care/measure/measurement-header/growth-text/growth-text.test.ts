import { describe, expect, it } from "vitest";
import { growthLines, TREND_TEXT } from "./growth-text";

// The one wording of the growth that the plant page and its page "Verlauf" read (US-QS-32, Q-34): Messen no longer reads it.
describe("US-WAC-03 growth rate and trend in the wording of the views", () => {
  it('zero measurements: "noch keine Messung", no rate, no reason, no trend', () => {
    expect(growthLines({ count: 0, ratePerYear: null, trend: null, signal: null })).toEqual({
      rate: "noch keine Messung",
      reason: null,
      trend: null,
    });
  });

  it("US-QS-32 · Q-34 one measurement: Wachstum unbekannt, with the one reason line and no trend line", () => {
    expect(growthLines({ count: 1, ratePerYear: null, trend: null, signal: null })).toEqual({
      rate: "unbekannt",
      reason: "ab 90 Tagen zwischen zwei Messungen",
      trend: null,
    });
  });

  it("two measurements: rate in cm/year and the hint that the trend comes with the 3rd measurement", () => {
    expect(growthLines({ count: 2, ratePerYear: 36.5, trend: null, signal: null })).toEqual({
      rate: "36,5\u00a0cm/Jahr",
      reason: null,
      trend: "ab der 3. Messung siehst du hier einen Trend",
    });
  });

  it("US-QS-32 · Q-34 · F-0208 two measurements without a rate (the same day or less than 90 days apart): unknown with its reason, no cm/Jahr, no trend", () => {
    const lines = growthLines({ count: 2, ratePerYear: null, trend: null, signal: null });
    expect(lines.rate).toBe("unbekannt");
    expect(lines.reason).toBe("ab 90 Tagen zwischen zwei Messungen");
    expect(lines.rate).not.toMatch(/cm\/Jahr/);
    expect(lines.trend).toBeNull();
  });

  it.each([
    ["faster", "schneller als dein bisheriger Schnitt"],
    ["slower", "langsamer als dein bisheriger Schnitt"],
    ["stable", "stabil"],
  ] as const)("trend %s is compared with the own average only (P-08)", (trend, text) => {
    const lines = growthLines({ count: 3, ratePerYear: 20, trend, signal: null });
    expect(lines.trend).toBe(text);
    expect(TREND_TEXT[trend]).toBe(text);
    expect(JSON.stringify(lines)).not.toMatch(/Artdurchschnitt/);
  });

  it("three measurements without a usable trend: unknown, nothing invented", () => {
    const lines = growthLines({ count: 3, ratePerYear: 20, trend: null, signal: null });
    expect(lines.trend).toMatch(/noch kein Trend/);
  });
});

describe("US-WAC-04 etiolation overrides the trend in the wording of the views", () => {
  it("etiolated last measurement: says so instead of the trend, the rate stays", () => {
    const lines = growthLines({ count: 3, ratePerYear: 20, trend: "faster", signal: "etiolated" });
    expect(lines.trend).toMatch(/Wuchs vergeilt\/dünn — trotz Wachstum kein Erfolgssignal/);
    expect(lines.rate).toBe("20\u00a0cm/Jahr");
    expect(lines.trend).not.toMatch(/schneller/);
  });

  it("etiolated even with a single measurement and no rate: the growth is unknown and the etiolation text stays", () => {
    const lines = growthLines({ count: 1, ratePerYear: null, trend: null, signal: "etiolated" });
    expect(lines.rate).toBe("unbekannt");
    expect(lines.trend).toMatch(/Wuchs vergeilt\/dünn/);
  });

  it("US-WAC-04 a conspicuous last measurement: its text stands in place of the trend, the rate stays", () => {
    const lines = growthLines({
      count: 3,
      ratePerYear: 20,
      trend: "faster",
      signal: "conspicuous",
    });
    expect(lines.trend).toBe("Auffällig: Wachstum zählt gerade nicht als Erfolg.");
    expect(lines.rate).toBe("20\u00a0cm/Jahr");
  });

  it("US-WAC-04 the conspicuous text needs no rate", () => {
    const lines = growthLines({ count: 1, ratePerYear: null, trend: null, signal: "conspicuous" });
    expect(lines.rate).toBe("unbekannt");
    expect(lines.trend).toBe("Auffällig: Wachstum zählt gerade nicht als Erfolg.");
  });

  it("US-QS-32 · Q-34 faster and healthy: the success signal shows no text, the trend reads as without it", () => {
    const lines = growthLines({ count: 3, ratePerYear: 20, trend: "faster", signal: "success" });
    expect(lines.trend).toBe("schneller als dein bisheriger Schnitt");
    expect(JSON.stringify(lines)).not.toMatch(/Erfolgssignal/);
  });
});
