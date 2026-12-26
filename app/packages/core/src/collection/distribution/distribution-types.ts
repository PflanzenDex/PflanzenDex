// Distribution of the specimens over the light zones (US-LIC-02, FR-LIC-04): shapes of the derived view.
import type { LightLocationStore, LightZone, ZoneStore } from "../../light";
import type { CareProfileReader } from "../care-profile/care-profile-types";
import type { SpeciesSource, SpecimenStore } from "../shared/types";

/** One plant behind a count: enough to name it, open it and tell where it stands (P-08: `location` is null where it has none). */
export interface ZonePlant {
  readonly id: string;
  readonly speciesId: string;
  readonly name: string;
  readonly location: string | null;
}

export interface ZoneCount {
  readonly zone: LightZone;
  readonly count: number;
  /** The plants that make up `count`, by name in the German order (issue 1917); the list is as long as the count. */
  readonly plants: readonly ZonePlant[];
}

/**
 * Why a plant stands in no zone row: its zone cannot be derived (FR-LIC-02, P-08), or it is a cutting in an account that has no
 * cutting light zone to list it behind.
 */
export type UncountedReason = "cuttingLight" | "zoneUnknown";

/** A plant that stands behind no zone row, with the reason (P-10); archived plants have their own list and are not named. */
export interface UncountedPlant extends ZonePlant {
  readonly reason: UncountedReason;
}

/** What does not go into the count is named anyway (P-10); zones that cannot be derived are called "unknown" (P-08). */
export interface NotCounted {
  readonly cuttingLight: number;
  readonly archived: number;
  readonly zoneUnknown: number;
}

/** A species whose specimens stand in no zone, because its lux need or default level is unknown (US-LIC-01, P-08). */
export interface LightNeedGap {
  readonly speciesId: string;
  readonly speciesName: string;
}

export interface DistributionHint {
  readonly text: string;
  readonly nextAction: string;
}

export interface Distribution {
  /** Zones 2 to 4 (all except cutting light) in the order of the account, also with count 0. */
  readonly zones: readonly ZoneCount[];
  /** All zones with the smallest count (several with a tie); empty as long as nothing is counted. */
  readonly thinnest: readonly LightZone[];
  readonly notCounted: NotCounted;
  /**
   * The lowest zone of the account, the cutting light, with the plants that stand in it; `null` without zones (P-08). It
   * is no zone of the comparison and never the thinnest (Q-88).
   */
  readonly cuttingLight: ZoneCount | null;
  /**
   * The plants behind `notCounted.zoneUnknown`, one entry per plant, by name (P-10). The plants behind `notCounted.cuttingLight`
   * are in `cuttingLight.plants` only, while the account has a cutting light zone: every active plant stands behind one count
   * (FX-41.7).
   */
  readonly uncounted: readonly UncountedPlant[];
  /** The species behind `notCounted.zoneUnknown` whose lux need is unknown, by name; the next step per species (US-LIC-01). */
  readonly lightNeedUnknown: readonly LightNeedGap[];
  readonly hint: DistributionHint;
}

/** The counts of a `Distribution` without the plants behind them, the shape of the AI read (US-KI-12). */
export type DistributionCounts = Omit<Distribution, "zones" | "cuttingLight" | "uncounted"> & {
  readonly zones: readonly { readonly zone: LightZone; readonly count: number }[];
};

/** Reading ports; every call applies to the account only (P-04). */
export interface DistributionDependencies {
  readonly specimens: SpecimenStore;
  readonly species: SpeciesSource;
  readonly locations: LightLocationStore;
  readonly zones: ZoneStore;
  /** My zone override per species (US-BES-09); without it the derived zone of the catalog applies. */
  readonly profiles?: CareProfileReader;
}
