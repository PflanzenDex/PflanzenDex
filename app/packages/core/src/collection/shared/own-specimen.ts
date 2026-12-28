// Which plants a write may touch (P-04, US-BES-07): only the account's own, and never an archived one. Every write of a
// plant answers these two refusals the same way.
import { appError, failed, ok, type Result } from "../../kernel";
import { isActive, type SpecimenRow, type SpecimenStore } from "./types";

/**
 * The keeper's own, not archived plant. A foreign and an unknown one are the same `specimen.not_found`, so existence does
 * not leak (P-04); an archived one is `specimen.archived`.
 */
export async function activeSpecimen<R extends Pick<SpecimenRow, "status">>(
  specimens: { find(userId: string, id: string): Promise<R | null> },
  userId: string,
  specimenId: string,
): Promise<Result<R>> {
  const specimen = await specimens.find(userId, specimenId);
  if (!specimen) return failed(appError("specimen.not_found"));
  return isActive(specimen) ? ok(specimen) : failed(appError("specimen.archived"));
}

/**
 * The named plants of a write for several at once, each once. All or nothing: the first that is not the account's own
 * (`specimen.not_found`) or is archived (`specimen.archived`) refuses the whole step and is named.
 */
export async function activeSpecimenIds(
  specimens: Pick<SpecimenStore, "list">,
  userId: string,
  specimenIds: readonly string[],
): Promise<Result<string[]>> {
  const known = new Map((await specimens.list(userId)).map((s) => [s.id, s] as const));
  const ids = [...new Set(specimenIds)];
  for (const specimenId of ids) {
    const specimen = known.get(specimenId);
    if (!specimen) return failed(appError("specimen.not_found", { data: { specimenId } }));
    if (!isActive(specimen)) return failed(appError("specimen.archived", { data: { specimenId } }));
  }
  return ok(ids);
}
