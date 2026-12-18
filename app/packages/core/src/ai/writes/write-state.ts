// What a write of the collection shows before and after (US-KI-14, FR-KI-19): the specimen as the collection shows it, the
// measurement it recorded, or the last watering of each specimen. Log entries name ids only; the free texts a write
// returns are listed as data (FR-KI-07).
import { localToday } from "../../kernel";
import { collectionView, type CollectionView, type SpecimenOut } from "../reads/collection/views";
import type { CollectionReadSource } from "../reads/types";
import {
  MEASUREMENT_WRITE,
  SPECIMEN_WRITE_SPECS,
  WATERING_WRITE,
  type SpecimenWrite,
} from "./specimen-write-specs";
import type { ResolvedWrite } from "./specimen-writes";

/**
 * The last watering date per specimen, as the watering store of monitoring answers it (US-MON-05). The ai module names
 * this port itself: it depends on monitoring only through the app's wiring, not by import (AB-7, AB-8).
 */
export interface LastWateredPort {
  lastWatered(userId: string, specimenIds: readonly string[]): Promise<ReadonlyMap<string, string>>;
}

/** The reads a before/after needs: the collection and the last watering (US-MON-05). */
export interface StateDependencies {
  readonly source: CollectionReadSource;
  readonly watering: LastWateredPort;
}

const SPECIMEN_DATA = ["before.name", "before.marker", "after.name", "after.marker"];
const MEASUREMENT_DATA = ["after.note", "result.note"];

/** The fields of a write's result that are free text from the keeper's data, marked as data (FR-KI-07). */
export const dataFieldsOf = (write: SpecimenWrite): readonly string[] =>
  write === MEASUREMENT_WRITE ? MEASUREMENT_DATA : write === WATERING_WRITE ? [] : SPECIMEN_DATA;

const specimenIn = (view: CollectionView, id: string | null): SpecimenOut | null =>
  id === null ? null : (view.specimens.find((s) => s.id === id) ?? null);

const idOf = (value: unknown): string | null => {
  const id = (value as { id?: unknown } | null)?.id;
  return typeof id === "string" ? id : null;
};

const specimenIdsOf = (input: Readonly<Record<string, unknown>>): string[] =>
  Array.isArray(input["specimenIds"]) ? (input["specimenIds"] as string[]) : [];

/** The ids a log entry names: the specimens a write touches, or the one it created (ids only, FR-KI-19). */
export function targetsOf(
  write: SpecimenWrite,
  input: Readonly<Record<string, unknown>>,
  result: unknown,
): string[] {
  if (write === WATERING_WRITE) return specimenIdsOf(input);
  const id = typeof input["specimenId"] === "string" ? input["specimenId"] : idOf(result);
  return id ? [id] : [];
}

/** The last watering date per specimen of the list, `null` where there is none (US-MON-05). */
async function lastWateredOf(deps: StateDependencies, userId: string, ids: string[]) {
  const last = await deps.watering.lastWatered(userId, ids);
  return ids.map((specimenId) => ({ specimenId, lastWateredOn: last.get(specimenId) ?? null }));
}

/** The state before the operation runs; a new measurement has none. */
export async function stateBefore(
  deps: StateDependencies,
  userId: string,
  write: SpecimenWrite,
  resolved: ResolvedWrite,
): Promise<unknown> {
  if (write === MEASUREMENT_WRITE) return null;
  if (write === WATERING_WRITE) return lastWateredOf(deps, userId, specimenIdsOf(resolved.input));
  return specimenIn(resolved.view, resolved.specimenId);
}

/** The state after the operation: the measurement it recorded, the watering dates, or the specimen as it is now. */
export async function stateAfter(
  deps: StateDependencies,
  userId: string,
  write: SpecimenWrite,
  done: { readonly resolved: ResolvedWrite; readonly result: unknown },
): Promise<unknown> {
  if (write === MEASUREMENT_WRITE) return done.result;
  if (write === WATERING_WRITE)
    return lastWateredOf(deps, userId, specimenIdsOf(done.resolved.input));
  const view = await collectionView(deps.source, userId, "UTC");
  return specimenIn(view, targetsOf(write, done.resolved.input, done.result)[0] ?? null);
}

/**
 * The content a draft stores: the resolved input, and where the spec asks it today's local date when the keeper gave
 * none, so the entry keeps the day the client delivered it (NFR-08).
 */
export function draftContentOf(
  write: SpecimenWrite,
  input: Readonly<Record<string, unknown>>,
  now: Date,
): Readonly<Record<string, unknown>> {
  const given = input["date"];
  if (!SPECIMEN_WRITE_SPECS[write].draftDate || (given !== undefined && given !== null))
    return input;
  return { ...input, date: localToday(now, String(input["timeZone"])) };
}
