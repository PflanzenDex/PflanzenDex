import { beforeEach, describe, expect, it, vi } from "vitest";
import { variegationView } from "../index";
import { SpecimenStub } from "../shared/test-helpers";
import { InMemoryVariegation, variegatedSpecies } from "../shared/variegation-test-helpers";

const E1 = "00000000-0000-4000-8000-000000000001";
const E2 = "00000000-0000-4000-8000-000000000002";
const ownership = { anna: [E1], ben: [E2] };

let events: InMemoryVariegation;

const view = (userId: string, specimenId: string, variegated = true, off = false) =>
  variegationView(
    {
      events,
      specimens: new SpecimenStub(ownership),
      species: variegatedSpecies(variegated),
      keeperOff: async () => off,
    },
    userId,
    specimenId,
  );
const add = (date: string, type: "all_white_leaf" | "half_moon_leaf") =>
  events.create("anna", { specimenId: E1, date, type, note: null });

beforeEach(() => {
  events = new InMemoryVariegation(ownership);
});

describe("US-VAR-07 the variegation history of a plant", () => {
  it("US-VAR-07 lists the events with date and type, newest first", async () => {
    await add("2026-09-01", "all_white_leaf");
    await add("2026-10-01", "half_moon_leaf");
    const r = await view("anna", E1);
    expect(r?.events.map((e) => [e.date, e.type])).toEqual([
      ["2026-10-01", "half_moon_leaf"],
      ["2026-09-01", "all_white_leaf"],
    ]);
    expect(r).toMatchObject({ specimenId: E1, variegated: true, keeperOff: false });
  });

  it("US-VAR-07 a plant that is not a variegated cultivar says so, so the app offers no logging", async () => {
    expect(await view("anna", E1, false)).toMatchObject({ variegated: false, events: [] });
  });

  it("US-VAR-07 with the switch off the logged events stay readable (US-ONB-09)", async () => {
    await add("2026-10-01", "half_moon_leaf");
    expect(await view("anna", E1, true, true)).toMatchObject({
      keeperOff: true,
      events: [{ type: "half_moon_leaf" }],
    });
  });

  it("US-VAR-07 another keeper's plant answers like a missing one (P-04)", async () => {
    await add("2026-10-01", "half_moon_leaf");
    expect(await view("ben", E1)).toBeNull();
    expect(await view("anna", "00000000-0000-4000-8000-000000000099")).toBeNull();
  });

  it("US-VAR-07 a malformed plant id answers like a missing one and reaches no store (P-04)", async () => {
    const find = vi.fn(async () => Promise.reject(new Error("invalid input syntax for type uuid")));
    const r = await variegationView(
      {
        events,
        specimens: { find },
        species: variegatedSpecies(true),
        keeperOff: async () => false,
      },
      "anna",
      "abc",
    );
    expect(r).toBeNull();
    expect(find).not.toHaveBeenCalled();
  });
});
