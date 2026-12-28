// Deviations of US-QS-04 in the today list: an etiolated or a conspicuous last measurement (US-WAC-02) and a zone below the buffer of
// open candidates (US-WUN-02). Both reuse the derivation of their module; this file only turns them into items with a
// next action (P-09). Read only, nothing is stored (P-01).
import { QUALITY_CONSPICUOUS, QUALITY_ETIOLATED } from "../care";
import {
  isActive,
  type CardMeasurementView,
  type MeasurementSource,
  type SpecimenRow,
} from "../collection";
import { replenishment, type WishStore, type ZoneStockSource } from "../wishlist";
import type { TodayItem } from "./today-types";

export interface DeviationDependencies {
  /** Last measurement per specimen (the port of the cards, implemented by `care`). */
  readonly measurements: MeasurementSource;
  readonly wishes: Pick<WishStore, "open">;
  /** Stock per zone 2 to 4, the same counting as the distribution (FR-LIC-04). */
  readonly stock: ZoneStockSource;
}

/** `YYYY-MM-DD` as German date `DD.MM.YYYY`; the calendar date stays as stored (NFR-08). */
const germanDate = (date: string) => date.split("-").reverse().join(".");

type LastMeasurement = CardMeasurementView["last"];

const etiolatedItem = (r: SpecimenRow, last: LastMeasurement): TodayItem => ({
  id: `etiolated:${r.id}`,
  kind: "measurement_etiolated",
  specimenId: r.id,
  specimenName: r.name,
  text: `„${r.name}“: Die letzte Messung vom ${germanDate(last.date)} ist vergeilt/dünn.`,
  nextAction: "Stelle die Pflanze heller und miss erneut, ob sie gesund nachwächst.",
  target: "measurements",
});

/** The text names the state and the step, never a cause: the app gives no diagnosis (US-WAC-02, P-08). */
const conspicuousItem = (r: SpecimenRow): TodayItem => ({
  id: `conspicuous:${r.id}`,
  kind: "measurement_conspicuous",
  specimenId: r.id,
  specimenName: r.name,
  text: `„${r.name}“: Die letzte Messung war auffällig. Plane eine Behandlung oder eine Beobachtung.`,
  nextAction: "Plane einen Termin für die Pflanze, zum Beispiel mit dem Grund „Beobachten“.",
  target: "treatments",
});

/** An active specimen with its last measurement; one without a measurement has none. */
interface Measured {
  readonly specimen: SpecimenRow;
  readonly last: LastMeasurement;
}

/** The last measurement of each active specimen, in one read. */
export async function lastMeasurements(
  deps: DeviationDependencies,
  userId: string,
  rows: readonly SpecimenRow[],
): Promise<readonly Measured[]> {
  const active = rows.filter(isActive);
  if (active.length === 0) return [];
  const views = await deps.measurements.forSpecimens(
    userId,
    active.map((r) => r.id),
  );
  return active.flatMap((specimen) => {
    const last = views.get(specimen.id)?.last;
    return last ? [{ specimen, last }] : [];
  });
}

/**
 * The last measurements that need a look (US-QS-04): an etiolated one, which never counts as success (P-08), and a
 * conspicuous one while the plant has no open treatment (`treated`: the specimens with one, whatever its date or reason).
 */
export const measurementItems = (
  measured: readonly Measured[],
  treated: ReadonlySet<string>,
): TodayItem[] =>
  measured.flatMap(({ specimen, last }) => {
    if (last.quality === QUALITY_ETIOLATED) return [etiolatedItem(specimen, last)];
    if (last.quality === QUALITY_CONSPICUOUS && !treated.has(specimen.id))
      return [conspicuousItem(specimen)];
    return [];
  });

/**
 * One item per zone 2 to 4 below the buffer of open candidates, with the action of the wishlist (US-WUN-02). The warning
 * is derived like the one of the wishlist, with the zones that have an undecided catalog species (US-ENT-07).
 */
export async function bufferItems(
  deps: DeviationDependencies,
  userId: string,
): Promise<TodayItem[]> {
  const [open, zones, buffer, discoverable] = await Promise.all([
    deps.wishes.open(userId),
    deps.stock.stock(userId),
    deps.stock.buffer?.(userId),
    deps.stock.discoverable?.(userId) ?? ([] as readonly number[]),
  ]);
  const r = replenishment(open, zones, buffer, discoverable);
  if (r.nextAction === null) return [];
  const nextAction = r.nextAction;
  return r.zones.map((z) => ({
    id: `buffer:${z.zoneId}`,
    kind: "buffer_low",
    specimenId: null,
    specimenName: null,
    text: z.text,
    nextAction,
    target: "wishlist",
    ...(discoverable.includes(z.zoneNumber) ? { discoverZone: z.zoneNumber } : {}),
  }));
}
