// The rule both undos share (US-QS-32, US-BES-20): own plants that are not archived only, today or yesterday, and only
// that day's entries go. Each undo is its own validating operation (P-03) with its own log.
import { activeSpecimenIds, type SpecimenStore } from "../../collection";
import {
  calendarDateField,
  daysBetween,
  idListField,
  localToday,
  ok,
  orNull,
  refusedDate,
  shape,
  timeZoneField,
  type Result,
} from "../../kernel";
import { MAX_WATERED } from "./watering";

export interface TakenBack {
  /** The local calendar date whose entries were looked at (NFR-08). */
  readonly date: string;
  readonly specimens: readonly string[];
  /** How many entries were removed; 0 when there was nothing to remove. */
  readonly removed: number;
}

export const takeBackSchema = shape({
  specimenIds: idListField("specimenIds", MAX_WATERED),
  timeZone: timeZoneField("timeZone"),
  // The date of the write the undo takes back (US-QS-32); without it today.
  date: orNull(calendarDateField("date")),
});

interface TakeBackDependencies {
  readonly specimens: Pick<SpecimenStore, "list">;
  /** The clock comes from outside so that "today" is testable (NFR-08). */
  readonly clock: () => Date;
}

interface DayLog {
  unrecord(
    userId: string,
    entries: readonly { readonly specimenId: string; readonly date: string }[],
  ): Promise<{ removed: number }>;
}

interface TakeBackInput {
  readonly specimenIds: readonly string[];
  readonly timeZone: string;
  readonly date: string | null;
}

/**
 * Removes the entries of the given plants for today's local date in `timeZone` (NFR-08), or for yesterday when the write
 * came before midnight; any other date is invalid input. A foreign or unknown plant is `specimen.not_found` and an
 * archived one `specimen.archived`; all or nothing. Idempotent: a repeat, or a plant without an entry for that day,
 * removes nothing and is not an error.
 */
export async function takeBackDay(
  { specimens, clock }: TakeBackDependencies,
  log: DayLog,
  userId: string,
  input: TakeBackInput,
): Promise<Result<TakenBack>> {
  const plants = await activeSpecimenIds(specimens, userId, input.specimenIds);
  if (!plants.ok) return plants;
  const today = localToday(clock(), input.timeZone);
  if (input.date !== null && ![0, 1].includes(daysBetween(input.date, today))) return refusedDate();
  const date = input.date ?? today;
  const ids = plants.value;
  const { removed } = await log.unrecord(
    userId,
    ids.map((specimenId) => ({ specimenId, date })),
  );
  return ok({ date, specimens: ids, removed });
}
