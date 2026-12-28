// Every write tool of the AI client that runs an operation of the app (KI-R10): the specimens and their care (US-KI-14) and the
// locations and light zones (US-KI-15). Such a change arises only through its tool, never through `propose_draft`.
import { CARE_WRITE_SPECS, CARE_WRITES } from "./care-write-specs";
import { LIGHT_WRITE_SPECS, LIGHT_WRITES } from "./light-write-specs";
import { SPECIMEN_WRITE_SPECS, SPECIMEN_WRITES } from "./specimen-write-specs";
import type { WriteSpec } from "./write-refs";

export const CLIENT_WRITES = [...SPECIMEN_WRITES, ...CARE_WRITES, ...LIGHT_WRITES] as const;
export type ClientWrite = (typeof CLIENT_WRITES)[number];

export const WRITE_SPECS: Readonly<Record<ClientWrite, WriteSpec>> = {
  ...SPECIMEN_WRITE_SPECS,
  ...CARE_WRITE_SPECS,
  ...LIGHT_WRITE_SPECS,
};
