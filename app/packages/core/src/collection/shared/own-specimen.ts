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

/** A plant that a write for several leaves out (US-BES-20), with the code of its refusal. */
export interface RefusedSpecimen {
  readonly specimenId: string;
  readonly code: "specimen.not_found" | "specimen.archived";
}

/**
 * The named plants of a write for several at once, each once: the account's own, active ones in `accepted`, every other
 * one in `refused`, in the order named. A foreign and an unknown one are the same `specimen.not_found` (P-04).
 */
export async function splitActiveSpecimenIds(
  specimens: Pick<SpecimenStore, "list">,
  userId: string,
  specimenIds: readonly string[],
): Promise<{ accepted: string[]; refused: RefusedSpecimen[] }> {
  const known = new Map((await specimens.list(userId)).map((s) => [s.id, s] as const));
  const accepted: string[] = [];
  const refused: RefusedSpecimen[] = [];
  for (const specimenId of new Set(specimenIds)) {
    const specimen = known.get(specimenId);
    if (!specimen) refused.push({ specimenId, code: "specimen.not_found" });
    else if (!isActive(specimen)) refused.push({ specimenId, code: "specimen.archived" });
    else accepted.push(specimenId);
  }
  return { accepted, refused };
}

/**
 * As `splitActiveSpecimenIds`, all or nothing: the first that is not the account's own (`specimen.not_found`) or is
 * archived (`specimen.archived`) refuses the whole step and is named.
 */
export async function activeSpecimenIds(
  specimens: Pick<SpecimenStore, "list">,
  userId: string,
  specimenIds: readonly string[],
): Promise<Result<string[]>> {
  const { accepted, refused } = await splitActiveSpecimenIds(specimens, userId, specimenIds);
  const [first] = refused;
  if (!first) return ok(accepted);
  return failed(appError(first.code, { data: { specimenId: first.specimenId } }));
}
