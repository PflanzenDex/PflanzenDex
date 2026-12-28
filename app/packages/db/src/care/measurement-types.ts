// The shapes of a measurement row as the adapters read and write it. They match the interfaces in `core` (structurally
// equal; `db` does not import `core`).
export interface MeasurementRow {
  readonly id: string;
  readonly specimenId: string;
  readonly date: string;
  readonly value: number;
  readonly quality: "healthy" | "etiolated" | "conspicuous";
  readonly note: string | null;
  readonly ratedBy: "keeper" | "ai_adopted";
  readonly photo: string | null;
}
export type MeasurementValues = Omit<MeasurementRow, "id" | "photo">;

/** The values of a restored row; its photo name comes from the tombstone (US-WAC-08). */
export type RestoreValues = Omit<MeasurementRow, "photo">;

/** Why a restore writes nothing: no deleted row of the account, the id is taken, or the specimen is not the account's. */
export type RestoreRefusal = "not_found" | "id_taken" | "specimen_unknown";
