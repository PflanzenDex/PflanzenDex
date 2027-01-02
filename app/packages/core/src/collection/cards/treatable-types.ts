// The slim list of the plants a treatment is planned for (US-BEH-01).

/** An active specimen for the treatment form: cuttings included; `location` is `null` when unknown (P-08). */
export interface TreatableSpecimen {
  readonly id: string;
  readonly name: string;
  readonly location: string | null;
  /** The plant's own name and its species, as a card gives them, so a row titles it as the Sammlung does (SG-TYPE-08). */
  readonly marker: string | null;
  readonly speciesName: string | null;
  readonly speciesLatinName: string | null;
  readonly speciesGermanName: string | null;
}

/** The rows of the treatment list as the database answers them: species and location by ID; `core` resolves the names. */
export interface TreatableRow {
  readonly id: string;
  readonly name: string;
  readonly marker: string | null;
  readonly speciesId: string;
  readonly locationId: string | null;
}
