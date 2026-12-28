import { activeSpecimen, type SpecimenRow } from "../../collection";
import { localToday, ok, type Result } from "../../kernel";

/**
 * The plant of the account and the day of a care entry: the date defaults to today in the keeper's time zone (NFR-08);
 * a later day answers `future`.
 */
export async function datedPlant<R extends Pick<SpecimenRow, "status">>(
  deps: {
    readonly specimens: { find(userId: string, id: string): Promise<R | null> };
    readonly clock: () => Date;
  },
  userId: string,
  input: { specimenId: string; timeZone: string; date: string | null },
  future: Result<never>,
): Promise<Result<{ specimen: R; date: string }>> {
  const plant = await activeSpecimen(deps.specimens, userId, input.specimenId);
  if (!plant.ok) return plant;
  const today = localToday(deps.clock(), input.timeZone);
  const date = input.date ?? today;
  return date > today ? future : ok({ specimen: plant.value, date });
}
