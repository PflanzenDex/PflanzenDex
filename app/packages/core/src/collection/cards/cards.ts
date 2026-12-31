// Specimen cards (US-BES-06): a pure derivation from specimens, locations, zones and the ports for measurements and
// treatments (P-01: computed, never stored). What is missing stays `null` and means "unknown" (P-08).
import type { Species } from "../../catalog";
import { lightNeedUnknown, type LightLocationStore, type ZoneStore } from "../../light";
import type {
  TreatmentSource,
  SpecimenCard,
  DueDate,
  CardMeasurementView,
  MeasurementSource,
  OpenTreatment,
  ProvenanceSource,
  MeasuredSource,
} from "./cards-types";
import type { GrowthFigure, GrowthFigureSource } from "./growth-figure";
import type { CareProfileReader } from "../care-profile/care-profile-types";
import { effectiveZone, zoneOverrides, type ZoneContext } from "../placement/effective-zone";
import { speciesFields } from "../shared/name";
import {
  isActive,
  type SpeciesSource,
  type SpecimenStore,
  type SpecimenRow,
} from "../shared/types";
import { MS_PER_DAY } from "../../kernel";

export interface CardsDependencies {
  readonly specimens: SpecimenStore;
  readonly species: SpeciesSource;
  readonly locations: LightLocationStore;
  readonly zones: ZoneStore;
  readonly measurements: MeasurementSource;
  readonly treatments: TreatmentSource;
  /** From whom received specimens came (US-SOZ-13); without it no card has a provenance. */
  readonly provenance?: ProvenanceSource;
  /** My zone override per species (US-BES-09); without it the derived zone of the catalog applies. */
  readonly profiles?: CareProfileReader;
  /** The growth since the first reading (US-ACH-05); without it no card carries a figure. */
  readonly growth?: GrowthFigureSource | undefined;
}

/** Until WAC and BEH deliver their data, there are no measurements and no treatments (nothing is invented). */
export const NO_MEASUREMENTS: MeasurementSource = { forSpecimens: async () => new Map() };
export const NO_TREATMENTS: TreatmentSource = { open: async () => new Map() };
export const NO_PROVENANCE: ProvenanceSource = { forSpecimens: async () => new Map() };
export const NO_MEASURED: MeasuredSource = { measuredSpecimenIds: async () => [] };

const dayNumber = (date: string): number => {
  const [j, m, t] = date.split("-").map(Number);
  return Date.UTC(j ?? 0, (m ?? 1) - 1, t ?? 1) / MS_PER_DAY;
};

/**
 * Due date of a treatment as calendar days between two local dates `YYYY-MM-DD` (NFR-08): overdue since N d., due
 * today, in N d. The calculation knows no time of day and no time zone.
 */
export function dueDate(dueAt: string, today: string): DueDate {
  const diff = dayNumber(dueAt) - dayNumber(today);
  if (diff < 0) {
    return { kind: "overdue", days: -diff, text: `überfällig seit ${-diff} Tg.` };
  }
  if (diff === 0) return { kind: "today", days: 0, text: "heute fällig" };
  return { kind: "soon", days: diff, text: `in ${diff} Tg.` };
}

const afterDueDate = (a: OpenTreatment, b: OpenTreatment) =>
  a.dueAt.localeCompare(b.dueAt) || a.id.localeCompare(b.id);

function treatmentDisplay(open: readonly OpenTreatment[], today: string) {
  const [first, ...more] = [...open].sort(afterDueDate);
  return {
    treatment: first ? { reason: first.reason, dueDate: dueDate(first.dueAt, today) } : null,
    moreTreatments: more.length,
  };
}

function measurementDisplay(measurement: CardMeasurementView | undefined) {
  return { photo: measurement?.photo ?? null, lastMeasurement: measurement?.last ?? null };
}

function growthDisplay(growthFigure: GrowthFigure | undefined) {
  return growthFigure ? { growthFigure } : {};
}

/** Only a cultivar has an entry of its own for a variegated plant (US-VAR-01); every other card carries no mark. */
function variegatedMark(species: Pick<Species, "cultivar"> | null | undefined) {
  return species?.cultivar ? { variegated: true as const } : {};
}

/**
 * The cards of all specimens of the account (US-BES-06), the AI read included. The ports for measurements and treatments
 * are asked once for all own specimens, never for foreign ones (P-04). `today` is the user's local date.
 */
export async function specimenCards(
  deps: CardsDependencies,
  userId: string,
  today: string,
): Promise<readonly SpecimenCard[]> {
  // Archived specimens have no card, and the ports do not learn their IDs (US-BES-07).
  const rows = (await deps.specimens.list(userId)).filter(isActive);
  return cardsOf(deps, userId, today, rows);
}

/** The species is known and its light need is unknown (US-LIC-01); an unreadable species is not asked. */
const needUnknown = (species: Parameters<typeof lightNeedUnknown>[0] | null | undefined): boolean =>
  species !== null && species !== undefined && lightNeedUnknown(species);

/** The zone fields of a card: the effective zone, where it comes from and whether the light need is missing (US-LIC-01). */
function zoneFields(z: SpecimenRow, context: ZoneContext) {
  const zone = effectiveZone(z, context);
  return {
    lightZone: zone?.zone.name ?? null,
    lightZoneSource: zone?.source ?? null,
    lightNeedUnknown: zone === null && needUnknown(context.species.get(z.speciesId)),
  };
}

/**
 * The cards of the given specimens of the account, in the given order (US-BES-06, NFR-12). The ports are asked for these
 * IDs only, so one page of the list never loads the rows of the other plants. The caller passes active specimens only.
 */

export async function cardsOf(
  deps: CardsDependencies,
  userId: string,
  today: string,
  rows: readonly SpecimenRow[],
): Promise<readonly SpecimenCard[]> {
  const ids = rows.map((z) => z.id);
  const speciesIds = [...new Set(rows.map((z) => z.speciesId))];
  const [locations, zones, species, measurements, treatments, profiles, provenance, growth] =
    await Promise.all([
      deps.locations.list(userId),
      deps.zones.list(userId),
      deps.species.findMany(userId, speciesIds),
      deps.measurements.forSpecimens(userId, ids),
      deps.treatments.open(userId, ids),
      deps.profiles?.list(userId) ?? [],
      (deps.provenance ?? NO_PROVENANCE).forSpecimens(userId, ids),
      deps.growth?.forSpecimens(userId, ids),
    ]);
  // The same zone rule as the distribution (FR-LIC-02, #592): cutting light, location, my profile, species.
  const context: ZoneContext = {
    zones,
    locations,
    species: new Map(speciesIds.map((id, i) => [id, species[i] ?? null] as const)),
    overrides: zoneOverrides(profiles),
  };
  const card = (z: SpecimenRow): SpecimenCard => {
    const location = locations.find((s) => s.id === z.locationId);
    return {
      id: z.id,
      name: z.name,
      speciesId: z.speciesId,
      marker: z.marker,
      ...speciesFields(context.species.get(z.speciesId)),
      ...variegatedMark(context.species.get(z.speciesId)),
      status: z.status,
      location: location?.name ?? null,
      ...zoneFields(z, context),
      caughtAt: z.caughtAt,
      provenance: provenance.get(z.id) ?? null,
      ...measurementDisplay(measurements.get(z.id)),
      ...growthDisplay(growth?.get(z.id)),
      ...treatmentDisplay(treatments.get(z.id) ?? [], today),
    };
  };
  return rows.map(card);
}
