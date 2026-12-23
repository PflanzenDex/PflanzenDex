import { describe, expect, it } from "vitest";
import { decodeCursor, encodeCursor } from "./cursor";
import { streamRequestOf } from "./query";

const CURSOR = encodeCursor({ day: "2026-12-23", zone: 2, position: 14 });

/** The field the refusal names (`input.invalid` with one detail). */
const refusedField = (query: Parameters<typeof streamRequestOf>[0]) => {
  const result = streamRequestOf(query);
  if (result === null || result.ok) return null;
  expect(result.error.code).toBe("input.invalid");
  return result.error.details?.[0]?.field ?? null;
};

describe("US-ENT-08 the deck contract stays as it is without limit and cursor", () => {
  it("US-ENT-08 a request without limit or cursor is a deck request, with or without deck", () => {
    expect(streamRequestOf({})).toBeNull();
    expect(streamRequestOf({ deck: "2" })).toBeNull();
  });

  it("US-ENT-08 refuses deck together with limit or cursor, naming deck", () => {
    expect(refusedField({ deck: "1", limit: "3" })).toBe("deck");
    expect(refusedField({ deck: "1", cursor: CURSOR })).toBe("deck");
  });
});

describe("US-ENT-12 the page size and the cursor of the stream", () => {
  it("US-ENT-12 gives three cards when only the cursor is sent and reads the cursor", () => {
    expect(streamRequestOf({ cursor: CURSOR })).toEqual({
      ok: true,
      value: { limit: 3, cursor: { day: "2026-12-23", zone: 2, position: 14 } },
    });
  });

  it("US-ENT-12 accepts a limit from 1 to 10 and no cursor for the first page of the day", () => {
    for (const limit of ["1", "10"]) {
      expect(streamRequestOf({ limit })).toEqual({
        ok: true,
        value: { limit: Number(limit), cursor: null },
      });
    }
  });

  it("US-ENT-12 refuses a limit outside 1 to 10 or not a whole number, naming limit", () => {
    for (const limit of ["0", "11", "2.5", "-1", "", "ten"]) {
      expect(refusedField({ limit })).toBe("limit");
    }
  });

  it("US-ENT-12 refuses a cursor that is not of this form, naming cursor", () => {
    for (const cursor of [
      "",
      "garbage",
      "2026-12-23.5.1",
      "2026-12-23.-.-1",
      "2026-12-23.2.1000001",
      "2026-12-23.2.01",
    ]) {
      expect(refusedField({ cursor })).toBe("cursor");
    }
  });

  it("US-ENT-12 round-trips the cursor and keeps the zone and the day of the place", () => {
    const place = { day: "2026-12-23", zone: null, position: 0 };
    expect(decodeCursor(encodeCursor(place))).toEqual(place);
    expect(encodeCursor(place)).toBe("2026-12-23.-.0");
    expect(decodeCursor(CURSOR)).toEqual({ day: "2026-12-23", zone: 2, position: 14 });
  });
});
