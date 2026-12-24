import { describe, expect, it } from "vitest";
import { ok } from "../../../kernel";
import { streamRequestOf } from "./query";

/** The field the refusal names, or `undefined` for an accepted request. */
const refusedField = (result: ReturnType<typeof streamRequestOf>): string | undefined => {
  if (result === null || result.ok) return undefined;
  expect(result.error.code).toBe("input.invalid");
  return result.error.details?.[0]?.field;
};

describe("US-ENT-12 the request of the stack", () => {
  it("US-ENT-12 keeps the deck mode when the request names neither limit nor hold", () => {
    expect(streamRequestOf({})).toBeNull();
    expect(streamRequestOf({ deck: "1" })).toBeNull();
  });

  it("US-ENT-12 answers with the stack when the request names a hold and no limit: limit 3", () => {
    expect(streamRequestOf({ hold: [] })).toEqual(ok({ limit: 3, hold: [] }));
  });

  it("US-ENT-12 keeps the order of the held names", () => {
    expect(streamRequestOf({ limit: "2", hold: ["Ficus b", "Ficus a"] })).toEqual(
      ok({ limit: 2, hold: ["Ficus b", "Ficus a"] }),
    );
  });

  it("US-ENT-12 accepts a limit from 1 to 10 only", () => {
    for (const limit of ["1", "5", "10"]) {
      expect(streamRequestOf({ limit })).toEqual(ok({ limit: Number(limit), hold: [] }));
    }
    for (const limit of ["0", "11", "-1", "1.5", "abc", ""]) {
      expect(refusedField(streamRequestOf({ limit }))).toBe("limit");
    }
  });

  it("US-ENT-12 refuses deck together with limit or hold, naming deck", () => {
    expect(refusedField(streamRequestOf({ deck: "1", limit: "3" }))).toBe("deck");
    expect(refusedField(streamRequestOf({ deck: "1", hold: [] }))).toBe("deck");
  });

  it("US-ENT-12 accepts up to 30 held names of 1 to 200 characters", () => {
    const thirty = Array.from({ length: 30 }, (_, i) => `Ficus s${i}`);
    expect(streamRequestOf({ hold: thirty })).toEqual(ok({ limit: 3, hold: thirty }));
    expect(streamRequestOf({ hold: ["x".repeat(200)] })?.ok).toBe(true);
  });

  it("US-ENT-12 refuses more than 30 held names, an empty name or a name over 200 characters, naming hold", () => {
    const thirtyOne = Array.from({ length: 31 }, (_, i) => `Ficus s${i}`);
    expect(refusedField(streamRequestOf({ hold: thirtyOne }))).toBe("hold");
    expect(refusedField(streamRequestOf({ hold: [""] }))).toBe("hold");
    expect(refusedField(streamRequestOf({ hold: ["x".repeat(201)] }))).toBe("hold");
  });
});
