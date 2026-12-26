// The write tools of the collection through the AI client (US-KI-14, KI-R10): the specimens, their measurements (US-WAC-01)
// and the watering of several specimens (US-MON-05). For each tool: which app operation it runs, which of its arguments
// are references the server resolves by id or by name (FR-KI-15) and which fields go to the operation as they are.
// Everything else is dropped before the operation sees it, so a field that is human-only (the private notes, FR-KI-22)
// never reaches it. Meaning and limits of the fields stay with the operation (P-03).

/** The write tools of the collection; each name is its operation in AI_OPERATION_CLASSES (class `write`, FR-KI-12). */
export const SPECIMEN_WRITES = [
  "create_specimen",
  "set_specimen_marker",
  "correct_catch_date",
  "set_specimen_location",
  "set_specimen_light_zone",
  "repot_specimen",
  "restore_specimen",
  "record_measurement",
  "record_watering",
] as const;
export type SpecimenWrite = (typeof SPECIMEN_WRITES)[number];

/** The one write that adds a plant: every other write of the collection changes a plant the account has (US-KI-14). */
export const CREATE_WRITE = "create_specimen" as const;
/** The write whose draft title also names the new marker (US-KI-09, issue 3208). */
export const MARKER_WRITE = "set_specimen_marker" as const;
/** The two writes with their own before/after and data rules (US-KI-14, US-WAC-01, US-MON-05): named once, compared by name. */
export const MEASUREMENT_WRITE = "record_measurement" as const;
export const WATERING_WRITE = "record_watering" as const;
/** The most specimens one watering takes: the bound of monitoring.water (MAX_WATERED); ai imports no monitoring code. */
export const WATERED_MAX = 100;

export type RefKind = "species" | "specimen" | "location" | "lightZone";

/** A reference argument: what it names, the id field of the operation it fills and whether it is a list of them. */
export interface Ref {
  readonly kind: RefKind;
  readonly to: string;
  readonly list?: true;
  /** The most entries a list takes; a longer list is refused before any entry is resolved (FR-KI-20). */
  readonly max?: number;
}

export interface WriteSpec {
  readonly refs: Readonly<Record<string, Ref>>;
  /** Fields of the operation taken as they are; the operation checks them. */
  readonly pass: readonly string[];
  /**
   * A draft stores today's local date when the keeper gave none: the day the client delivered the entry, not the day it
   * is adopted (US-KI-09, NFR-08).
   */
  readonly draftDate?: true;
}

const SPECIMEN: Readonly<Record<string, Ref>> = {
  specimen: { kind: "specimen", to: "specimenId" },
};
const LOCATION: Ref = { kind: "location", to: "locationId" };
const ZONE: Ref = { kind: "lightZone", to: "lightZoneId" };

export const SPECIMEN_WRITE_SPECS: Readonly<Record<SpecimenWrite, WriteSpec>> = {
  create_specimen: {
    refs: { species: { kind: "species", to: "speciesId" }, location: LOCATION, lightZone: ZONE },
    pass: ["timeZone", "marker", "markers", "status", "catchDate"],
  },
  set_specimen_marker: { refs: SPECIMEN, pass: ["marker"] },
  correct_catch_date: { refs: SPECIMEN, pass: ["timeZone", "catchDate"] },
  set_specimen_location: { refs: { ...SPECIMEN, location: LOCATION }, pass: [] },
  set_specimen_light_zone: { refs: { ...SPECIMEN, lightZone: ZONE }, pass: [] },
  repot_specimen: { refs: SPECIMEN, pass: ["timeZone", "date", "potId"] },
  restore_specimen: { refs: SPECIMEN, pass: [] },
  record_measurement: {
    refs: SPECIMEN,
    pass: ["timeZone", "date", "value", "quality", "note"],
    draftDate: true,
  },
  record_watering: {
    refs: { specimens: { kind: "specimen", to: "specimenIds", list: true, max: WATERED_MAX } },
    pass: ["timeZone"],
    draftDate: true,
  },
};

/** The longest reference the server resolves (the read tools take the same, US-KI-11). */
export const REFERENCE_LENGTH = { min: 1, max: 200 } as const;
