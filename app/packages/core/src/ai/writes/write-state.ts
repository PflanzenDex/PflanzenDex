// What a write shows before and after (US-KI-14, FR-KI-19): the specimen as the collection shows it, the measurement it
// recorded, the last watering of each specimen, or the changed locations or light zones (US-KI-15). Log entries name ids
// only; the free texts a write returns are listed as data (FR-KI-07).
import { localToday } from "../../kernel";
import { collectionView, type CollectionView, type SpecimenOut } from "../reads/collection/views";
import { CARE_DATA, watchCare, type CareStateDependencies } from "./care-state";
import { changedPlaces, PLACE_DATA } from "./place-state";
import { targetIdOf, type ResolvedWrite } from "./resolve-write";
import { isCareWrite } from "./specs/care-write-specs";
import { isLightWrite } from "./specs/light-write-specs";
import { MEASUREMENT_WRITE, WATERING_WRITE } from "./specs/specimen-write-specs";
import { WRITE_SPECS, type ClientWrite } from "./specs/write-specs";

/**
 * The last watering date per specimen, as the watering store of monitoring answers it (US-MON-05). The ai module names
 * this port itself: it depends on monitoring only through the app's wiring, not by import (AB-7, AB-8).
 */
export interface LastWateredPort {
  lastWatered(userId: string, specimenIds: readonly string[]): Promise<ReadonlyMap<string, string>>;
}

/** The reads a before/after needs: the collection, the treatments and the last watering (US-MON-05). */
export interface StateDependencies extends CareStateDependencies {
  readonly watering: LastWateredPort;
}

const SPECIMEN_DATA = ["before.name", "before.marker", "after.name", "after.marker"];
const MEASUREMENT_DATA = ["after.note", "result.note"];

/** The fields of a write's result that are free text from the keeper's data, marked as data (FR-KI-07). */
export function dataFieldsOf(write: ClientWrite): readonly string[] {
  if (isLightWrite(write)) return PLACE_DATA;
  if (isCareWrite(write)) return CARE_DATA[write];
  if (write === MEASUREMENT_WRITE) return MEASUREMENT_DATA;
  return write === WATERING_WRITE ? [] : SPECIMEN_DATA;
}

const specimenIn = (view: CollectionView, id: string | null): SpecimenOut | null =>
  id === null ? null : (view.specimens.find((s) => s.id === id) ?? null);

const idOf = (value: unknown): string | null => {
  const id = (value as { id?: unknown } | null)?.id;
  return typeof id === "string" ? id : null;
};

const specimenIdsOf = (input: Readonly<Record<string, unknown>>): string[] =>
  Array.isArray(input["specimenIds"]) ? (input["specimenIds"] as string[]) : [];

/** The ids a log entry names: the entries a write touches, or the ones it created (ids only, FR-KI-19). */
export function targetsOf(
  write: ClientWrite,
  input: Readonly<Record<string, unknown>>,
  result: unknown,
): string[] {
  const listed = specimenIdsOf(input);
  if (listed.length > 0) return listed;
  const id = targetIdOf(input);
  const ids = id ? [id] : (Array.isArray(result) ? result : [result]).map(idOf);
  return ids.filter((found) => found !== null);
}

/** The last watering date per specimen of the list, `null` where there is none (US-MON-05). */
async function lastWateredOf(deps: StateDependencies, userId: string, ids: string[]) {
  const last = await deps.watering.lastWatered(userId, ids);
  return ids.map((specimenId) => ({ specimenId, lastWateredOn: last.get(specimenId) ?? null }));
}

/** The state before the operation runs; a new measurement has none. */
async function stateBefore(
  deps: StateDependencies,
  userId: string,
  write: ClientWrite,
  resolved: ResolvedWrite,
): Promise<unknown> {
  if (write === MEASUREMENT_WRITE) return null;
  if (write === WATERING_WRITE) return lastWateredOf(deps, userId, specimenIdsOf(resolved.input));
  return specimenIn(resolved.view, resolved.targetId);
}

/** The state after the operation: the measurement it recorded, the watering dates, or the specimen as it is now. */
async function stateAfter(
  deps: StateDependencies,
  userId: string,
  write: ClientWrite,
  done: { readonly resolved: ResolvedWrite; readonly result: unknown },
): Promise<unknown> {
  if (write === MEASUREMENT_WRITE) return done.result;
  if (write === WATERING_WRITE)
    return lastWateredOf(deps, userId, specimenIdsOf(done.resolved.input));
  const view = await collectionView(deps.source, userId, "UTC");
  return specimenIn(view, targetsOf(write, done.resolved.input, done.result)[0] ?? null);
}

/** Reads the state before the write; the returned function reads the state after it and gives both. */
export async function watchWrite(
  deps: StateDependencies,
  userId: string,
  write: ClientWrite,
  resolved: ResolvedWrite,
): Promise<(result: unknown) => Promise<{ before: unknown; after: unknown }>> {
  if (isLightWrite(write))
    return async (result) =>
      changedPlaces(
        write,
        { before: resolved.view, after: await collectionView(deps.source, userId, null) },
        targetsOf(write, resolved.input, result),
      );
  if (isCareWrite(write)) return watchCare(deps, userId, write, resolved);
  const before = await stateBefore(deps, userId, write, resolved);
  return async (result) => ({
    before,
    after: await stateAfter(deps, userId, write, { resolved, result }),
  });
}

/**
 * The content a draft stores: the resolved input, and where the spec asks it today's local date when the keeper gave
 * none, so the entry keeps the day the client delivered it (NFR-08).
 */
export function draftContentOf(
  write: ClientWrite,
  input: Readonly<Record<string, unknown>>,
  now: Date,
): Readonly<Record<string, unknown>> {
  const given = input["date"];
  if (!WRITE_SPECS[write].draftDate || (given !== undefined && given !== null)) return input;
  return { ...input, date: localToday(now, String(input["timeZone"])) };
}
