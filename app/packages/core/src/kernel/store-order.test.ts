import { describe, expect, it } from "vitest";
import { oldestFirst } from "./store-order";

// The store answers newest first; of one day the reading recorded last comes first (`MeasurementStore.list`).
const r = (id: string, date: string) => ({ id, date });

describe("US-ACH-05 · US-WAC-03 the store's order, read oldest first", () => {
  it("US-ACH-05 of two readings of one day the one recorded last is the newer one", () => {
    // Recorded: a (first of the day), then b (the same day), then c (a later day).
    const storeOrder = [r("c", "2026-05-01"), r("b", "2026-01-01"), r("a", "2026-01-01")];
    expect(oldestFirst(storeOrder).map((x) => x.id)).toEqual(["a", "b", "c"]);
  });

  it("US-ACH-05 each day keeps the recorded order of its readings, and the days are in date order", () => {
    // Recorded: a, b on day 1; c, d on day 2; the store lists d, c, b, a.
    const storeOrder = [
      r("d", "2026-02-01"),
      r("c", "2026-02-01"),
      r("b", "2026-01-01"),
      r("a", "2026-01-01"),
    ];
    expect(oldestFirst(storeOrder).map((x) => x.id)).toEqual(["a", "b", "c", "d"]);
  });

  it("US-WAC-03 readings of distinct days come out in date order, whatever the store's order", () => {
    expect(
      oldestFirst([r("c", "2026-03-01"), r("a", "2026-01-01"), r("b", "2026-02-01")]).map(
        (x) => x.id,
      ),
    ).toEqual(["a", "b", "c"]);
  });

  it("US-ACH-05 the input is not changed, and an empty list gives an empty list", () => {
    const storeOrder = [r("b", "2026-01-01"), r("a", "2026-01-01")];
    oldestFirst(storeOrder);
    expect(storeOrder.map((x) => x.id)).toEqual(["b", "a"]);
    expect(oldestFirst([])).toEqual([]);
  });
});
