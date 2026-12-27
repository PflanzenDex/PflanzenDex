import { describe, expect, it } from "vitest";
import { measurementView } from "../../index";
import { SpecimenStub, InMemoryMeasurements, speciesStub } from "../../shared/test-helpers";

const E1 = "00000000-0000-4000-8000-000000000001";

const view = async (rows: readonly [string, number, ("healthy" | "etiolated")?][]) => {
  const measurements = new InMemoryMeasurements({ anna: [E1] });
  for (const [date, value, quality] of rows)
    await measurements.create("anna", {
      specimenId: E1,
      date,
      value,
      quality: quality ?? "healthy",
      note: null,
      ratedBy: "keeper",
    });
  return measurementView(
    { measurements, specimens: new SpecimenStub({ anna: [E1] }), species: speciesStub("height") },
    "anna",
    E1,
  );
};

describe("US-WAC-03 growth rate and trend in the Measure view", () => {
  it("without measurement: count 0, no rate, no trend", async () => {
    expect((await view([]))?.growth).toEqual({
      count: 0,
      ratePerYear: null,
      trend: null,
      signal: null,
    });
  });

  it("derives rate and trend from the specimen's own measurements, however they were back-filled", async () => {
    const v = await view([
      ["2026-07-20", 12.2],
      ["2026-01-01", 10],
      ["2026-04-11", 11],
    ]);
    expect(v?.growth.count).toBe(3);
    expect(v?.growth.ratePerYear).toBeCloseTo((2.2 / 200) * 365, 10);
    expect(v?.growth.trend).toBe("faster");
  });

  it("US-QS-32 · F-0208 readings days apart give no rate and no trend: the view says unknown, never a rate from a slip", async () => {
    const v = await view([
      ["2026-11-12", 44],
      ["2026-11-13", 9999],
      ["2026-11-13", 42],
    ]);
    expect(v?.growth).toEqual({ count: 3, ratePerYear: null, trend: null, signal: null });
  });
});

describe("US-WAC-04 etiolation overrides the trend in the Measure view", () => {
  it("a rising trend with an etiolated last measurement is no success signal", async () => {
    const rows: [string, number, ("healthy" | "etiolated")?][] = [
      ["2026-01-01", 10],
      ["2026-04-11", 11],
      ["2026-07-20", 12.2, "etiolated"],
    ];
    expect((await view(rows))?.growth.signal).toBe("etiolated");
    expect((await view([...rows.slice(0, 2), ["2026-07-20", 12.2]]))?.growth.signal).toBe(
      "success",
    );
  });
});

describe("FR-WAC-05 the growth view also shows cuttings, marked as such", () => {
  const viewOf = async (cuttings: string[]) => {
    const measurements = new InMemoryMeasurements({ anna: [E1] });
    return measurementView(
      {
        measurements,
        specimens: new SpecimenStub({ anna: [E1] }, [], cuttings),
        species: speciesStub("height"),
      },
      "anna",
      E1,
    );
  };

  it("a cutting is in the view with status cutting", async () => {
    expect((await viewOf([E1]))?.status).toBe("cutting");
  });

  it("a plant is a plant, so the web marks only cuttings", async () => {
    expect((await viewOf([]))?.status).toBe("plant");
  });
});

describe("US-WAC-03 · US-ACH-05 two readings of one day in the Measure view (the store's order)", () => {
  // Rows are given in recording order; the in-memory store lists them as the database does (newest first, the day's
  // last recorded reading first). Intervals of 100 days, 200 days from the first to the last reading.
  it("US-WAC-03 the rate starts from the reading recorded first on the first day", async () => {
    const v = await view([
      ["2026-01-01", 10],
      ["2026-01-01", 11],
      ["2026-04-11", 12],
      ["2026-07-20", 14],
    ]);
    expect(v?.growth.ratePerYear).toBeCloseTo((4 / 200) * 365, 10);
  });

  it("US-WAC-03 the trend's last interval starts at the reading recorded last on that day", async () => {
    const v = await view([
      ["2026-01-01", 10],
      ["2026-01-01", 11],
      ["2026-04-11", 12],
      ["2026-07-20", 14],
    ]);
    expect(v?.growth.trend).toBe("faster");
  });

  it("US-ACH-05 the etiolation signal reads the reading recorded last on the last day", async () => {
    const v = await view([
      ["2026-01-01", 10],
      ["2026-07-20", 12],
      ["2026-07-20", 13, "etiolated"],
    ]);
    expect(v?.growth.signal).toBe("etiolated");
  });
});
