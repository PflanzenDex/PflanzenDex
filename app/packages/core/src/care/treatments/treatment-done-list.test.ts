import { describe, expect, it } from "vitest";
import { treatmentDoneList } from "../index";
import type { SpecimenRow, SpecimenStore } from "../../collection";
import { InMemoryTreatments } from "../treatment-data/treatment-test-helpers";

const row = (
  id: string,
  name: string,
  status: SpecimenRow["status"] = "plant",
  marker: string | null = null,
): SpecimenRow => ({
  id,
  speciesId: "species-1",
  name,
  marker,
  locationId: null,
  status,
  caughtAt: "2026-10-01",
  createdAt: "2026-10-01T10:00:00Z",
  archivedAt: status === "archived" ? "2026-10-02" : null,
  archivedReason: status === "archived" ? "eingegangen" : null,
});
const OWN: Readonly<Record<string, readonly SpecimenRow[]>> = {
  anna: [row("e1", "Bogenhanf"), row("e2", "Aloe"), row("e3", "Alt", "archived")],
  ben: [row("e9", "Fremd")],
};
const specimens: Pick<SpecimenStore, "list"> = { list: async (u) => OWN[u] ?? [] };

function seeded() {
  const treatments = new InMemoryTreatments({ anna: ["e1", "e2", "e3"], ben: ["e9"] });
  const done = (userId: string, specimenId: string, dueAt: string, doneAt: string | null) =>
    treatments.rows.push({
      id: `${specimenId}-${dueAt}`,
      userId,
      specimenId,
      reason: "Wollläuse",
      agent: null,
      courseId: null,
      dueAt,
      done: doneAt !== null,
      doneAt,
    });
  done("anna", "e1", "2026-10-01", "2026-10-03");
  done("anna", "e2", "2026-10-02", "2026-10-05");
  done("anna", "e2", "2026-10-09", null);
  done("anna", "e3", "2026-09-01", "2026-09-02");
  done("ben", "e9", "2026-09-01", "2026-10-07");
  return treatments;
}

describe("US-BEH-03 the done treatments of all plants", () => {
  it("US-BEH-03 lists the done treatments of every own plant, latest done date first, with the plant's name", async () => {
    const r = await treatmentDoneList({ treatments: seeded(), specimens }, "anna");
    expect(r.ok && r.value.map((t) => [t.specimenName, t.doneAt])).toEqual([
      ["Aloe", "2026-10-05"],
      ["Bogenhanf", "2026-10-03"],
      ["Alt", "2026-09-02"],
    ]);
  });

  it("US-BEH-03 an open treatment is no history, and an archived plant keeps its done ones (P-10)", async () => {
    const r = await treatmentDoneList({ treatments: seeded(), specimens }, "anna");
    expect(r.ok && r.value.some((t) => t.done === false)).toBe(false);
    expect(r.ok && r.value.some((t) => t.specimenName === "Alt")).toBe(true);
  });

  it("US-BEH-03 P-04 another account's treatments never appear, and an account without plants has none", async () => {
    const a = await treatmentDoneList({ treatments: seeded(), specimens }, "anna");
    expect(a.ok && a.value.some((t) => t.specimenId === "e9")).toBe(false);
    expect(await treatmentDoneList({ treatments: seeded(), specimens }, "nobody")).toEqual({
      ok: true,
      value: [],
    });
  });

  it("US-BEH-03 a plant with an own name is listed by it, as on the page Gießen, and the ties sort by that name", async () => {
    const treatments = new InMemoryTreatments({ anna: ["m1", "m2"] });
    const add = (id: string, specimenId: string) =>
      treatments.rows.push({
        id,
        userId: "anna",
        specimenId,
        reason: "Neemöl",
        agent: null,
        courseId: null,
        dueAt: "2026-10-02",
        done: true,
        doneAt: "2026-10-05",
      });
    add("t-1", "m1");
    add("t-2", "m2");
    const named: Pick<SpecimenStore, "list"> = {
      // "Zamie" is the species name of both; the own names decide: "Eddi" before "Zora".
      list: async () => [row("m1", "Zamie", "plant", "Zora"), row("m2", "Zamie", "plant", "Eddi")],
    };
    const r = await treatmentDoneList({ treatments, specimens: named }, "anna");
    expect(r.ok && r.value.map((t) => t.specimenName)).toEqual(["Eddi", "Zora"]);
  });

  it("US-BEH-03 equal done dates go to the later due date, then the plant name, then the id", async () => {
    const treatments = seeded();
    const add = (id: string, specimenId: string, dueAt: string) =>
      treatments.rows.push({
        id,
        userId: "anna",
        specimenId,
        reason: "Neemöl",
        agent: null,
        courseId: null,
        dueAt,
        done: true,
        doneAt: "2026-10-05",
      });
    add("t-b", "e1", "2026-10-02");
    add("t-a", "e2", "2026-10-02");
    const r = await treatmentDoneList({ treatments, specimens }, "anna");
    expect(r.ok && r.value.slice(0, 3).map((t) => t.id)).toEqual(["e2-2026-10-02", "t-a", "t-b"]);
  });
});
