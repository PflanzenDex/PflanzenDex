import {
  careProfileLocations,
  phaseSwitchConfirm,
  phaseTargets,
  type PhaseLocationSource,
} from "@pflanzendex/core";
import { CareProfilePostgres, SpeciesPostgres, SpecimenPostgres } from "@pflanzendex/db";
import type { Pool } from "pg";

export interface PhaseOptions {
  /** The clock for "today" (NFR-08); tests pin it. */
  readonly clock?: (() => Date) | undefined;
  /** Replaces the care profile as source of the location per phase (tests); by default it is the keeper's own care profile (US-BES-09). */
  readonly phaseLocation?: PhaseLocationSource | undefined;
}

/** What the phase list and the confirmation of a move read, so that both agree about phase and target (US-PHA-03). */
export function phaseDependencies(pool: Pool, opt: PhaseOptions) {
  const profiles = new CareProfilePostgres(pool);
  return {
    specimens: new SpecimenPostgres(pool),
    species: new SpeciesPostgres(pool),
    profiles,
    targets: opt.phaseLocation ?? careProfileLocations(profiles),
    clock: opt.clock ?? (() => new Date()),
  };
}

/**
 * "Moved now" (US-PHA-03), built once for the app's route and the AI client's write tool (KI-R10, FR-KI-14), and the targets
 * such a move would use on a day, for the inbox of drafts (US-KI-09).
 */
export function phaseOperations(pool: Pool, opt: PhaseOptions) {
  const deps = phaseDependencies(pool, opt);
  return {
    confirm: phaseSwitchConfirm(deps),
    targets: (userId: string, day: string) => phaseTargets(deps, userId, day),
  };
}
