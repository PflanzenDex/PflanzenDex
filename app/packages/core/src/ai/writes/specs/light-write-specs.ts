// The write tools of the locations and light zones through the AI client (US-KI-15, KI-R10): which references each one takes
// and which fields go to the operation as they are. Meaning and limits stay with the operation (P-03).
import { ZONE, type WriteSpec } from "./write-refs";

/** Each name is its operation in AI_OPERATION_CLASSES (class `write`, FR-KI-12). A delete waits for `confirm` (US-KI-16). */
export const LIGHT_WRITES = [
  "create_location",
  "update_location",
  "create_light_zone",
  "update_light_zone",
  "apply_default_light_zones",
  "apply_default_locations",
] as const;
export type LightWrite = (typeof LIGHT_WRITES)[number];
/** The write whose draft title names a location; the other change of this file names a light zone. */
export const LOCATION_CHANGE_WRITE = "update_location" as const;

/** The two writes without input: their drafts say what the defaults create (US-KI-09, issue 3407). */
export const ZONE_DEFAULT_WRITE = "apply_default_light_zones" as const;
export const LOCATION_DEFAULT_WRITE = "apply_default_locations" as const;

const LOCATION_FIELDS = ["name", "kind"];
/** Without the order: it follows the lux ceiling, as in the form of the app (US-LIC-05, Q-123). */
const ZONE_FIELDS = ["name", "luxCeiling", "ppfd", "daylight"];

export const LIGHT_WRITE_SPECS: Readonly<Record<LightWrite, WriteSpec>> = {
  create_location: { refs: { lightZone: ZONE }, pass: LOCATION_FIELDS },
  update_location: {
    refs: { location: { kind: "location", to: "id" }, lightZone: ZONE },
    pass: LOCATION_FIELDS,
    keeps: true,
  },
  create_light_zone: { refs: {}, pass: ZONE_FIELDS },
  update_light_zone: {
    refs: { lightZone: { kind: "lightZone", to: "id" } },
    pass: ZONE_FIELDS,
    keeps: true,
  },
  apply_default_light_zones: { refs: {}, pass: [] },
  apply_default_locations: { refs: {}, pass: [] },
};

const NAMES: ReadonlySet<string> = new Set(LIGHT_WRITES);
export const isLightWrite = (write: string): write is LightWrite => NAMES.has(write);

/** The writes that show locations; the other ones of this file show light zones. */
export const LOCATION_WRITES: ReadonlySet<LightWrite> = new Set([
  "create_location",
  "update_location",
  "apply_default_locations",
]);
