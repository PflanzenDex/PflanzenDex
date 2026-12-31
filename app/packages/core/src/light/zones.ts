import { defineOperation, appError, failed, ok, type Result, shape } from "../kernel";
import { zoneUpdateSchema, zoneIdSchema, zoneSchema, writtenValues } from "./fields";
import { type LightZone, type ZoneUsage, type ZoneStore, type ZoneValues } from "./types";
import { newPlace, place } from "./zone-place";
import { zoneUsersOf } from "./zone-users";

/** Default light zones from the specification (03-light-and-locations.md), applies to new accounts. */
export const ZONE_DEFAULT: readonly ZoneValues[] = [
  { name: "Zone 1 · Stecklingslicht", luxCeiling: 1_500, ppfd: 36, sortOrder: 1, daylight: false },
  { name: "Zone 2", luxCeiling: 15_000, ppfd: 300, sortOrder: 2, daylight: false },
  { name: "Zone 3", luxCeiling: 100_000, ppfd: 1_600, sortOrder: 3, daylight: false },
  { name: "Zone 4", luxCeiling: 110_000, ppfd: 2_000, sortOrder: 4, daylight: false },
];

const DEFAULT_NAME = /^(?:Lampe|Zone) ([1-9])(?: · Stecklingslicht)?$/;

export interface ZoneLabelOptions {
  /**
   * The label sits inside a line joined by " · " (a meta line, a row): the cutting light then reads with brackets,
   * "Zone 1 (Stecklingslicht)", so it does not read as two facts (SG-FMT-04, US-QS-32).
   */
  readonly inLine?: boolean;
}

/**
 * Named in a text (US-QS-24): a default-style name ("Lampe 2" of older accounts, "Zone 2") reads "Zone 2", the lowest
 * "Zone 1 · Stecklingslicht" (`inLine`: "Zone 1 (Stecklingslicht)"); a name the keeper chose stays as typed, never rewritten.
 */
export function zoneLabel(name: string, options: ZoneLabelOptions = {}): string {
  const m = DEFAULT_NAME.exec(name.trim());
  if (!m) return name;
  if (m[1] !== "1") return `Zone ${m[1]}`;
  return options.inLine ? "Zone 1 (Stecklingslicht)" : "Zone 1 · Stecklingslicht";
}

/** After a sentence's own "Zone" or "Lichtzone" (US-EQU-03): `zoneLabel` without its leading "Zone ". */
export const zoneNameAfterZone = (name: string): string => zoneLabel(name).replace(/^Zone /, "");

const save = (r: LightZone | "name_taken" | "not_found"): Result<LightZone> => {
  if (r === "name_taken") return failed(appError("light_zone.name_taken"));
  if (r === "not_found") return failed(appError("light_zone.not_found"));
  return ok(r);
};

const byOrder = (a: LightZone, b: LightZone) =>
  a.sortOrder - b.sortOrder || a.name.toLowerCase().localeCompare(b.name.toLowerCase());

/** Writes the new order numbers of the zones that moved up, and nothing else of them; a zone that went away needs none. */
async function moveUp(
  zones: ZoneStore,
  userId: string,
  others: readonly LightZone[],
  moves: ReadonlyMap<string, number>,
) {
  for (const z of others) {
    const sortOrder = moves.get(z.id);
    if (sortOrder === undefined) continue;
    await zones.update(userId, z.id, { sortOrder });
  }
}

/**
 * Creates a zone. Without an order (`sortOrder: null`, what the form sends) its place follows its lux ceiling
 * (Q-123); an order the caller gives, for example the undo of a delete, is kept as given.
 */
export const lightZoneCreate = (zones: ZoneStore) =>
  defineOperation({
    name: "light_zone.create",
    schema: zoneSchema,
    run: async (context, input) => {
      const own = [...(await zones.list(context.userId))].sort(byOrder);
      const placed = input.sortOrder === null ? place(own, input.luxCeiling) : null;
      const values = { ...input, daylight: input.daylight ?? false };
      const made = save(
        await zones.create(
          context.userId,
          placed ? { ...values, sortOrder: placed.sortOrder } : values,
        ),
      );
      if (made.ok && placed) await moveUp(zones, context.userId, own, placed.moves);
      return made;
    },
  });

/**
 * Rename and change: the id stays, assignments refer to it and remain untouched. A zone that changes its lux ceiling
 * without an order given moves to the place its new ceiling asks for (Q-123); the cutting light never moves. Without the mark
 * "daylight is enough" the stored one stays (US-LIC-06). The form writes every other value; a caller that changes some of
 * them names those in `written`, so a parallel change of another one is kept (US-KI-15, P-10).
 */
export const lightZoneUpdate = (zones: ZoneStore, written?: ReadonlySet<string>) =>
  defineOperation({
    name: "light_zone.update",
    schema: zoneUpdateSchema,
    run: async (context, { id, daylight, ...given }) => {
      const own = [...(await zones.list(context.userId))].sort(byOrder);
      const mark = daylight === null ? {} : { daylight };
      const values = writtenValues({ ...given, ...mark }, written);
      // Without a new place nothing is written but the values.
      const moved = newPlace(own, id, {
        sortOrder: given.sortOrder,
        luxCeiling: values.luxCeiling,
      });
      const made = save(
        await zones.update(
          context.userId,
          id,
          moved ? { ...values, sortOrder: moved.sortOrder } : values,
        ),
      );
      if (made.ok && moved) await moveUp(zones, context.userId, own, moved.moves);
      return made;
    },
  });

/**
 * Deletes a zone only if nobody uses it; otherwise the error names all users (P-10).
 * `usages` are all sources that can occupy a zone (locations, later specimens and species).
 */
export const lightZoneDelete = (zones: ZoneStore, usages: readonly ZoneUsage[]) => {
  const user = (userId: string, id: string) => zoneUsersOf(usages, userId, id);
  const occupied = async (userId: string, id: string) =>
    failed(appError("light_zone.in_use", { data: await user(userId, id) }));
  return defineOperation({
    name: "light_zone.delete",
    schema: zoneIdSchema,
    run: async (context, { id }) => {
      const own = (await zones.list(context.userId)).some((z) => z.id === id);
      if (!own) return failed(appError("light_zone.not_found"));
      if ((await user(context.userId, id)).length > 0) return occupied(context.userId, id);
      const r = await zones.remove(context.userId, id);
      if (r === "in_use") return occupied(context.userId, id);
      return r === "deleted" ? ok({ id }) : failed(appError("light_zone.not_found"));
    },
  });
};

/** Creates the four lamps of the default, but only for an account without zones (nothing is overwritten). */
export const lightZoneDefault = (zones: ZoneStore) =>
  defineOperation({
    name: "light_zone.default",
    schema: shape({}),
    run: async (context) => {
      if ((await zones.list(context.userId)).length > 0)
        return failed(appError("light_zone.not_empty"));
      const created: LightZone[] = [];
      for (const values of ZONE_DEFAULT) {
        const r = await zones.create(context.userId, values);
        if (r === "name_taken") return failed(appError("light_zone.name_taken"));
        created.push(r);
      }
      return ok(created as readonly LightZone[]);
    },
  });
