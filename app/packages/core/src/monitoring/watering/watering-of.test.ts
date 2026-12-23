import { describe, expect, it } from "vitest";
import type { SpecimenRow } from "../../collection";
import { InMemoryWatering } from "../test-helpers";
import { wateringOf } from "./watering-of";

const row = (id: string, status: SpecimenRow["status"]) => ({ id, status }) as SpecimenRow;
const PLANT = "00000000-0000-4000-8000-000000000001";
const ARCHIVED = "00000000-0000-4000-8000-000000000003";
const OTHER = "00000000-0000-4000-8000-000000000004";

const setup = () => {
  const watering = new InMemoryWatering();
  const mine = [row(PLANT, "plant"), row(ARCHIVED, "archived")];
  // Only the keeper "anna" owns plants; another account gets nothing (P-04).
  const specimens = {
    find: async (u: string, id: string) =>
      u === "anna" ? (mine.find((s) => s.id === id) ?? null) : null,
  };
  return { watering, deps: { specimens, watering } };
};

describe("US-MON-05 · US-QS-32 the page of a plant reads when it was last watered (issue 3124)", () => {
  it("US-MON-05 gives the date of the latest entry, or null when there is none (P-08)", async () => {
    const { watering, deps } = setup();
    expect(await wateringOf(deps, "anna", PLANT)).toEqual({
      ok: true,
      value: { lastWateredOn: null },
    });
    await watering.record("anna", [
      { specimenId: PLANT, date: "2026-11-02" },
      { specimenId: PLANT, date: "2026-10-01" },
    ]);
    expect(await wateringOf(deps, "anna", PLANT)).toEqual({
      ok: true,
      value: { lastWateredOn: "2026-11-02" },
    });
  });

  it("US-MON-05 an archived plant is still read; a foreign, unknown or malformed id is not found (P-04, P-05)", async () => {
    const { watering, deps } = setup();
    await watering.record("anna", [{ specimenId: PLANT, date: "2026-11-02" }]);
    expect(await wateringOf(deps, "anna", ARCHIVED)).toMatchObject({ ok: true });
    for (const [user, id] of [
      ["ben", PLANT],
      ["anna", OTHER],
      ["anna", "x"],
    ] as const) {
      const r = await wateringOf(deps, user, id);
      expect(r).toMatchObject({ ok: false, error: { code: "specimen.not_found" } });
      expect(JSON.stringify(r)).not.toContain("2026-11-02");
    }
  });
});
