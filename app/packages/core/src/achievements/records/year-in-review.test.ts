import { describe, expect, it } from "vitest";
import {
  yearInReview as review,
  type RateOf,
  type YearInput,
  type YearMeasurement,
} from "../index";

/**
 * Stand-in for `growthRate` of the care module (the module `achievements` imports nothing from it; US-QS-32): the rate is
 * 10 times the growth in cm, unknown for readings of one day or when the first is after the last. The span rule itself is
 * tested with `growthRate`.
 */
const rateOf: RateOf = (first, last) =>
  last.date > first.date ? (last.value - first.value) * 10 : null;
const yearInReview = (input: YearInput, rate: RateOf = rateOf) => review(input, rate);

const m = (over: Partial<YearMeasurement> & { id: string; date: string }): YearMeasurement => ({
  specimenId: "a",
  value: 10,
  quality: "healthy",
  photo: null,
  ...over,
});
const base: YearInput = {
  year: 2025,
  specimens: [
    { id: "a", name: "Alma", caughtOn: "2025-03-01", cuttingRootedOn: null },
    { id: "b", name: "Bert", caughtOn: "2024-12-31", cuttingRootedOn: "2025-06-01" },
    { id: "c", name: "Cleo", caughtOn: null, cuttingRootedOn: null },
  ],
  measurements: [],
  treatmentCourses: [],
  handoverDates: [],
  earned: [],
};

describe("US-ACH-07 year in review", () => {
  it("US-ACH-07 counts only events dated in the year, from the keeper's data", () => {
    const r = yearInReview({
      ...base,
      measurements: [m({ id: "1", date: "2025-01-02" }), m({ id: "2", date: "2026-01-01" })],
      treatmentCourses: [
        { doneOn: ["2025-05-01", "2025-05-08"] },
        { doneOn: ["2025-05-01", null] },
        { doneOn: ["2024-12-30", "2025-01-06"] },
        { doneOn: ["2024-11-01"] },
      ],
      handoverDates: ["2025-08-01", "2024-08-01"],
      earned: [
        { id: "cutting-rooted", earnedOn: "2025-06-01" },
        { id: "first-handover", earnedOn: null },
      ],
    });
    expect(r.counts).toEqual({
      speciesCaught: 1,
      cuttingsRooted: 1,
      treatmentsCompleted: 2,
      measurements: 1,
      handovers: 1,
      achievementsEarned: 1,
    });
    expect(r.hasData).toBe(true);
  });

  it("US-ACH-07 a year without data says so and shows unknown instead of zero growth", () => {
    const r = yearInReview({ ...base, year: 2020 });
    expect(r.hasData).toBe(false);
    expect(r.growth).toBeNull();
    expect(r.photos).toBeNull();
  });

  it("US-QS-32 · US-ACH-07 the largest healthy growth uses the own rate; etiolated, a rate the care module calls unknown and no growth are unknown", () => {
    const r = yearInReview({
      ...base,
      measurements: [
        m({ id: "1", date: "2025-01-01", value: 10 }),
        m({ id: "2", date: "2025-07-01", value: 14 }),
        // etiolated growth never counts (US-WAC-04)
        m({ id: "3", date: "2025-01-01", specimenId: "b", value: 5 }),
        m({ id: "4", date: "2025-12-01", specimenId: "b", value: 50, quality: "etiolated" }),
        // conspicuous growth does not count either
        m({ id: "7", date: "2025-01-01", specimenId: "d", value: 5 }),
        m({ id: "8", date: "2025-12-01", specimenId: "d", value: 60, quality: "conspicuous" }),
        // no rate: readings of one day
        m({ id: "5", date: "2025-02-01", specimenId: "c", value: 1 }),
        m({ id: "6", date: "2025-02-01", specimenId: "c", value: 9 }),
      ],
    });
    expect(r.growth?.specimenId).toBe("a");
    expect(r.growth?.growth).toBe(4);
    expect(r.growth?.ratePerYear).toBe(40);
    const none = yearInReview({ ...base, measurements: [m({ id: "1", date: "2025-01-01" })] });
    expect(none.growth).toBeNull();
  });

  it("US-QS-32 · US-ACH-07 a growth for which the care module has no rate (a span below its minimum) is not shown, however large (P-08)", () => {
    const measurements = [
      m({ id: "1", date: "2025-01-01", value: 1 }),
      m({ id: "2", date: "2025-02-01", value: 90 }),
    ];
    expect(yearInReview({ ...base, measurements }, () => null).growth).toBeNull();
    expect(yearInReview({ ...base, measurements }).growth).toMatchObject({ growth: 89 });
  });

  it("US-ACH-07 the photo pair is the first and last photo of the year of one specimen", () => {
    const r = yearInReview({
      ...base,
      measurements: [
        m({ id: "1", date: "2025-09-01", photo: "1.webp" }),
        m({ id: "2", date: "2025-02-01", photo: "2.webp" }),
        m({ id: "3", date: "2025-05-01", photo: "3.webp" }),
        m({ id: "4", date: "2024-05-01", photo: "4.webp" }),
        m({ id: "5", date: "2025-04-01", specimenId: "b", photo: "5.webp" }),
      ],
    });
    expect(r.photos).toMatchObject({
      specimenId: "a",
      first: { measurementId: "2", date: "2025-02-01", photo: "2.webp" },
      last: { measurementId: "1", date: "2025-09-01", photo: "1.webp" },
    });
    expect(
      yearInReview({ ...base, measurements: [m({ id: "1", date: "2025-02-01", photo: "1.webp" })] })
        .photos,
    ).toBeNull();
  });

  it("US-ACH-07 the result holds counted facts only: no percentage, rating or rank (FR-ACH-04)", () => {
    const keys = Object.keys(yearInReview(base)).sort();
    expect(keys).toEqual(["counts", "growth", "hasData", "photos", "year"]);
  });

  // The measurements are in the store's order: newest first, and of one day the reading recorded last comes first.
  it("US-ACH-05 · US-ACH-07 the growth starts at the reading recorded first on the first day and ends at the latest (store order)", () => {
    const r = yearInReview({
      ...base,
      measurements: [
        m({ id: "z", date: "2025-07-01", value: 15 }),
        m({ id: "y", date: "2025-01-01", value: 12 }), // first day, recorded last
        m({ id: "x", date: "2025-01-01", value: 10 }), // first day, recorded first: the start
      ],
    });
    expect(r.growth).toMatchObject({
      specimenId: "a",
      from: "2025-01-01",
      until: "2025-07-01",
      growth: 5,
      ratePerYear: 50,
    });
  });

  it("US-ACH-05 · US-ACH-07 the photo pair takes the photos of the first and the last day in the order they were recorded (store order)", () => {
    const r = yearInReview({
      ...base,
      measurements: [
        m({ id: "4", date: "2025-07-01", photo: "4.webp" }), // last day, recorded last: the last photo
        m({ id: "3", date: "2025-07-01", photo: "3.webp" }), // last day, recorded first
        m({ id: "2", date: "2025-01-01", photo: "2.webp" }), // first day, recorded last
        m({ id: "1", date: "2025-01-01", photo: "1.webp" }), // first day, recorded first: the first photo
      ],
    });
    expect(r.photos).toMatchObject({
      specimenId: "a",
      first: { measurementId: "1", date: "2025-01-01", photo: "1.webp" },
      last: { measurementId: "4", date: "2025-07-01", photo: "4.webp" },
    });
  });
});
