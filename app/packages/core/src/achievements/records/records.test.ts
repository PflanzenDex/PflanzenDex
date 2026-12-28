import { describe, expect, it } from "vitest";
import { growthMoments, type GrowthDerivation, type RecordPoint } from "../index";

const p = (
  id: string,
  date: string,
  value: number,
  quality: RecordPoint["quality"] = "healthy",
): RecordPoint => ({
  id,
  date,
  value,
  quality,
});
/**
 * Stand-in for the rate and the trend of the care module (the module `achievements` imports nothing from it; US-QS-32): the
 * rate is the growth in cm, and unknown for two readings of one day. The span rule itself is tested with `growthRate`.
 */
const derive = (over: Partial<GrowthDerivation> = {}): GrowthDerivation => ({
  rateOf: (first, last) => (first.date === last.date ? null : last.value - first.value),
  trendOf: () => null,
  ...over,
});
const flat = derive();

describe("US-ACH-05 growth moments and personal records", () => {
  it("US-ACH-05 fewer than 2 measurements: unknown, not a record (P-08)", () => {
    expect(growthMoments([], flat).latest).toEqual({ kind: "unknown" });
    expect(growthMoments([p("a", "2026-01-01", 10)], flat).latest).toEqual({ kind: "unknown" });
  });

  it("US-QS-32 · US-ACH-05 a pair without a rate (a span below the minimum of the care module's growthRate): unknown, so a short interval cannot make an extreme yearly rate", () => {
    const unknownRate = derive({ rateOf: () => null });
    const r = growthMoments([p("a", "2026-01-01", 10), p("b", "2026-03-31", 30)], unknownRate);
    expect(r.latest).toEqual({ kind: "unknown" });
    expect(r.records).toEqual([]);
  });

  it("US-QS-32 · US-ACH-05 the rate of a moment is the one the care module derives, from the first to this measurement", () => {
    const asked: string[] = [];
    const spy = derive({
      rateOf: (first, last) => {
        asked.push(`${first.date}>${last.date}`);
        return last.value - first.value;
      },
    });
    growthMoments(
      [p("b", "2026-02-01", 12), p("a", "2026-01-01", 10), p("c", "2026-06-01", 20)],
      spy,
    );
    expect(asked).toEqual(["2026-01-01>2026-02-01", "2026-01-01>2026-06-01"]);
  });

  it("US-ACH-05 healthy, 90 days or more: N cm since the first measurement", () => {
    const r = growthMoments([p("a", "2026-01-01", 10), p("b", "2026-04-01", 14)], flat);
    expect(r.latest).toMatchObject({
      kind: "moment",
      since: "2026-01-01",
      growth: 4,
      record: null,
    });
  });

  it("US-ACH-05 an etiolated last measurement shows nothing, whatever the growth (US-WAC-04)", () => {
    const r = growthMoments(
      [p("a", "2026-01-01", 10), p("b", "2026-06-01", 40, "etiolated")],
      flat,
    );
    expect(r.latest).toEqual({ kind: "none" });
    expect(r.records).toEqual([]);
  });

  it("US-ACH-05 a conspicuous last measurement shows nothing either, and its rate is not the best to beat (US-WAC-04)", () => {
    const last = [p("a", "2026-01-01", 10), p("b", "2026-06-01", 40, "conspicuous")];
    expect(growthMoments(last, flat)).toMatchObject({ latest: { kind: "none" }, records: [] });
    const later = [
      p("a", "2025-01-01", 10),
      p("b", "2025-07-01", 40, "conspicuous"),
      p("c", "2026-01-01", 20),
    ];
    expect(growthMoments(later, flat).latest).toMatchObject({ kind: "moment", record: null });
  });

  it("US-ACH-05 a slower trend shows nothing", () => {
    const r = growthMoments(
      [p("a", "2026-01-01", 10), p("b", "2026-06-01", 20)],
      derive({ trendOf: () => "slower" }),
    );
    expect(r.latest).toEqual({ kind: "none" });
  });

  it("US-ACH-05 no growth (equal or smaller value) is no success", () => {
    const r = growthMoments([p("a", "2026-01-01", 10), p("b", "2026-06-01", 10)], flat);
    expect(r.latest).toEqual({ kind: "none" });
  });

  it("US-ACH-05 a yearly rate above the own earlier best is a new personal record", () => {
    const list = [
      p("a", "2025-01-01", 10),
      p("b", "2025-07-01", 16), // rate since the first: 6
      p("c", "2026-01-01", 40), // rate since the first: 30, beats 6
    ];
    const r = growthMoments(list, flat);
    expect(r.latest).toMatchObject({ kind: "moment", growth: 30 });
    expect(r.latest.kind === "moment" && r.latest.record?.ratePerYear).toBe(30);
    expect(r.records).toEqual(["c"]);
  });

  it("US-ACH-05 the first usable rate has no earlier best: a growth moment but no record", () => {
    const r = growthMoments([p("a", "2025-01-01", 10), p("b", "2025-07-01", 16)], flat);
    expect(r.latest).toMatchObject({ kind: "moment", record: null });
    expect(r.records).toEqual([]);
  });

  it("US-ACH-05 an equal or lower rate is no record; an etiolated earlier rate is not the best to beat", () => {
    const list = [
      p("a", "2025-01-01", 10),
      p("b", "2025-07-01", 40, "etiolated"),
      p("c", "2026-01-01", 20),
    ];
    const r = growthMoments(list, flat);
    expect(r.latest).toMatchObject({ kind: "moment", record: null });
  });

  it("US-ACH-05 order does not matter and only the own history counts", () => {
    const shuffled = [p("c", "2026-01-01", 40), p("a", "2025-01-01", 10), p("b", "2025-07-01", 16)];
    expect(growthMoments(shuffled, flat).records).toEqual(["c"]);
  });

  // The input is the store's order: newest first, and of one day the reading recorded last comes first.
  it("US-ACH-05 two readings of one day: the one recorded last is the latest (input newest first, 10 cm 120 days ago, 12 cm and then 15 cm today: growth 5)", () => {
    const storeOrder = [
      p("c", "2026-05-01", 15), // today, recorded last
      p("b", "2026-05-01", 12), // today, recorded first
      p("a", "2026-01-01", 10), // 120 days ago
    ];
    expect(growthMoments(storeOrder, flat).latest).toMatchObject({
      kind: "moment",
      since: "2026-01-01",
      growth: 5,
    });
  });

  it("US-ACH-05 two readings of the first day: the start value is the one recorded first", () => {
    const storeOrder = [
      p("c", "2026-06-01", 15),
      p("b", "2026-01-01", 12), // first day, recorded last
      p("a", "2026-01-01", 10), // first day, recorded first: the start
    ];
    expect(growthMoments(storeOrder, flat).latest).toMatchObject({
      kind: "moment",
      since: "2026-01-01",
      growth: 5,
    });
  });

  it("US-ACH-05 the trend gets the readings up to each measurement in the store's order (newest first, the day's last recorded first)", () => {
    const seen: string[] = [];
    const spy = derive({
      trendOf: (upTo) => {
        seen.push(upTo.map((x) => x.id).join(","));
        return null;
      },
    });
    growthMoments(
      [p("c", "2026-05-01", 15), p("b", "2026-05-01", 12), p("a", "2026-01-01", 10)],
      spy,
    );
    expect(seen).toEqual(["b,a", "c,b,a"]);
  });
});
