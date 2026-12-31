import { randomUUID } from "node:crypto";
import { createFixtureSpecimenAt } from "../collection/index.ts";
import type { Fixtures } from "../kernel/index.ts";

// Tables of the module `care` (FR-QG-07). The measurement, its deleted row and the treatment belong to a specimen of the
// same account.
export const FIXTURES_CARE: Fixtures = {
  measurement: async (k) => ({
    specimen_id: await createFixtureSpecimenAt(k),
    date: "2026-10-03",
    value: 12.5,
  }),
  measurement_deleted: async (k) => ({
    id: randomUUID(),
    specimen_id: await createFixtureSpecimenAt(k),
    created_at: "2026-10-03T08:00:00Z",
    photo: null,
  }),
  leaf: async (k) => ({
    specimen_id: await createFixtureSpecimenAt(k),
    date: "2026-10-03",
    length_mm: 40,
    width_mm: 12,
    note: null,
  }),
  variegation_event: async (k) => ({
    specimen_id: await createFixtureSpecimenAt(k),
    date: "2026-10-03",
    type: "reverted_green_leaf",
    note: null,
    photo: null,
  }),
  treatment: async (k) => ({
    specimen_id: await createFixtureSpecimenAt(k),
    reason: "Wollläuse",
    due_at: "2026-10-10",
  }),
};
