import type { SpecimenLocationReattach } from "./locate";
import { SPECIMEN_STATUS_ARCHIVED } from "../shared/types";
import type { InMemorySpecimens } from "../shared/test-helpers";

/**
 * In-memory adapter of the undo port for tests only (the real adapter is `specimenReattachLocations` in `db`). It works
 * on the rows of an `InMemorySpecimens`; known locations replace the foreign key.
 */
export class ReattachStub implements SpecimenLocationReattach {
  constructor(
    private readonly specimens: InMemorySpecimens,
    private readonly locations: Readonly<Record<string, readonly string[]>>,
  ) {}

  async reattachLocations(userId: string, locationId: string, specimenIds: readonly string[]) {
    if (!this.locations[userId]?.includes(locationId)) return "location_unknown" as const;
    const placed: string[] = [];
    this.specimens.rows.forEach((row, i) => {
      if (row.userId !== userId || !specimenIds.includes(row.id) || row.locationId !== null) return;
      this.specimens.rows[i] = { ...row, locationId };
      this.specimens.writes += 1;
      placed.push(row.id);
    });
    return placed;
  }

  /** What the delete of a location does to the archived plants there: they lose it (US-LIC-05). */
  releaseLocation(userId: string, locationId: string): void {
    this.specimens.rows.forEach((row, i) => {
      if (
        row.userId !== userId ||
        row.locationId !== locationId ||
        row.status !== SPECIMEN_STATUS_ARCHIVED
      )
        return;
      this.specimens.rows[i] = { ...row, locationId: null };
    });
  }
}
