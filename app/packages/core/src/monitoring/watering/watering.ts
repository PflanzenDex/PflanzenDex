// Watering without a sensor (US-MON-05): the pure rule when a specimen is due and the validating operation that logs
// "watered". The interval is the keeper's own entry per species and phase (care profile, US-BES-09); nothing is
// invented (P-08). `monitoring` does not know the care phases (`care` depends on it), so the caller passes the phase
// of today as a plain value, computed by the same function as the phase list (FR-MON-03).
import {
  appError,
  calendarDateField,
  daysBetween,
  defineOperation,
  failed,
  idListField,
  ok,
  orNull,
  shape,
  timeZoneField,
  writeDay,
} from "../../kernel";
import { SPECIMEN_STATUS_ARCHIVED, type SpecimenStore } from "../../collection";
import type { Occasion, WateringStore } from "../types";

/** Most specimens one "watered" takes (assumption, starting value; the same as for the phase switch). */
export const MAX_WATERED = 100;

/** An active plant with what is needed to judge it; `null` = unknown. */
export interface WateringCandidate {
  readonly specimenId: string;
  readonly name: string;
  /** Interval of the phase of today in whole days; `null` = the keeper set none for this phase. */
  readonly intervalDays: number | null;
  /** Local date of the latest watering; `null` = never logged. */
  readonly lastWateredOn: string | null;
  /** Local date the specimen was caught; counts as the start while there is no entry. */
  readonly since: string | null;
}

/** A specimen that is due to be watered today. */
export interface WateringDue {
  readonly specimenId: string;
  readonly name: string;
  readonly intervalDays: number;
  readonly lastWateredOn: string | null;
  /** Whole days since the start (last entry, else the catch date). */
  readonly daysSince: number;
}

/** How many days ahead the page "Gießen" lists a plant that is not due yet (owner decision 2026-12-13, US-MON-05 WL-2). */
export const WATERING_AHEAD_DAYS = 7;

/** A plant with an interval and its next watering (US-MON-05, WL-2): due or later. */
export interface WateringPlanned extends WateringDue {
  /** Whole days from today to the next watering: 0 or less = due (overdue below 0), more = later. */
  readonly inDays: number;
}

/**
 * Every active plant with a known interval and a known start, by its next watering (US-MON-05, WL-2): the most overdue
 * first, then the next date, then the name. The next watering is the start (last entry, else the catch date) plus the
 * interval of the phase; without an interval or any known date the plant is not listed (P-08). `inDays` is 0 or less for a
 * plant that is due, so "Überfällig" (< 0), "Heute" (0) and "Später" (> 0) are derived from one list (NFR-08).
 */
export function wateringPlan(
  candidates: readonly WateringCandidate[],
  today: string,
): WateringPlanned[] {
  return candidates
    .flatMap((c): WateringPlanned[] => {
      const start = c.lastWateredOn ?? c.since;
      if (c.intervalDays === null || start === null) return [];
      const daysSince = daysBetween(start, today);
      return [
        {
          specimenId: c.specimenId,
          name: c.name,
          intervalDays: c.intervalDays,
          lastWateredOn: c.lastWateredOn,
          daysSince,
          inDays: c.intervalDays - daysSince,
        },
      ];
    })
    .sort((a, b) => a.inDays - b.inDays || a.name.localeCompare(b.name, "de"));
}

/**
 * The plants of the page "Gießen" (US-MON-05 WL-2): the plan up to `WATERING_AHEAD_DAYS` ahead, so "Später" holds the plants
 * due in 1 to 7 days and a plant further out is not listed (owner decision 2026-12-13). The plan itself, and the plants that
 * are due (`wateringDue`), keep no window. A plant that is not listed has an interval and is not due soon, so nothing is
 * hidden that the keeper has to act on (P-10); it shows as soon as it is within the window.
 */
export function wateringAhead(
  candidates: readonly WateringCandidate[],
  today: string,
  days: number = WATERING_AHEAD_DAYS,
): WateringPlanned[] {
  return wateringPlan(candidates, today).filter((p) => p.inDays <= days);
}

/**
 * Trigger of US-MON-05: last entry + interval of the current phase ≤ today. Without a log entry the catch date is the
 * start; without any known date or without an interval the specimen is not reported (P-08). The most overdue first.
 */
export function wateringDue(
  candidates: readonly WateringCandidate[],
  today: string,
): WateringDue[] {
  return wateringPlan(candidates, today)
    .filter((p) => p.inDays <= 0)
    .map(({ specimenId, name, intervalDays, lastWateredOn, daysSince }) => ({
      specimenId,
      name,
      intervalDays,
      lastWateredOn,
      daysSince,
    }));
}

/** The reminder occasions (id `watering:<specimen>`, same cause, same id on every day, FR-MON-02). */
export const wateringOccasions = (due: readonly WateringDue[]): Occasion[] =>
  due.map((d) => ({
    id: `watering:${d.specimenId}`,
    occasion: "watering",
    text:
      d.lastWateredOn === null
        ? `„${d.name}“ ist noch nie als gegossen eingetragen (Intervall: alle ${d.intervalDays} Tage).`
        : `„${d.name}“ wurde zuletzt vor ${d.daysSince} Tagen gegossen (Intervall: alle ${d.intervalDays} Tage).`,
    nextAction: "Gieße die Pflanze und trage sie als gegossen ein.",
  }));

export interface WateredDependencies {
  readonly specimens: Pick<SpecimenStore, "list">;
  readonly watering: WateringStore;
  /** The clock comes from outside so that "today" is testable (NFR-08). */
  readonly clock: () => Date;
}

const schema = shape({
  specimenIds: idListField("specimenIds", MAX_WATERED),
  timeZone: timeZoneField("timeZone"),
  /** The day of a draft of the AI client, the day it was sent (US-KI-14); without it today. */
  date: orNull(calendarDateField("date")),
});

/**
 * "Gegossen" (US-MON-05): logs a manual watering for each given specimen on today's local date in `timeZone` (NFR-08),
 * in the app or in a message; several specimens in one step. A draft of the AI client (US-KI-14) passes the day it was
 * sent as `date`; a later day than today in `timeZone` is refused (`input.invalid` on `date`), an earlier one is logged on
 * that day. All or nothing: an unknown or foreign specimen (`specimen.not_found`) or an archived one (`specimen.archived`)
 * stops the whole step and names it. The same specimen twice, or the same call repeated, writes one entry per day
 * (US-QS-03); `createdSpecimenIds` names the plants whose entry this call made, so an undo takes back exactly those
 * (US-QS-32). A watering entered for an earlier day does not move `lastWatered` back (the latest entry counts).
 */
export const monitoringWater = (deps: WateredDependencies) =>
  defineOperation({
    name: "monitoring.water",
    schema,
    run: async ({ userId }, input) => {
      const day = writeDay(deps.clock(), input);
      if (!day.ok) return day;
      const known = new Map((await deps.specimens.list(userId)).map((s) => [s.id, s] as const));
      const ids = [...new Set(input.specimenIds)];
      for (const id of ids) {
        const s = known.get(id);
        if (!s) return failed(appError("specimen.not_found", { data: { specimenId: id } }));
        if (s.status === SPECIMEN_STATUS_ARCHIVED)
          return failed(appError("specimen.archived", { data: { specimenId: id } }));
      }
      const date = day.value;
      const recorded = await deps.watering.record(
        userId,
        ids.map((specimenId) => ({ specimenId, date })),
      );
      const made = new Set(recorded);
      const createdSpecimenIds = ids.filter((id) => made.has(id));
      return ok({ date, specimens: ids, created: createdSpecimenIds.length, createdSpecimenIds });
    },
  });

export { schema as monitoringWaterSchema };
