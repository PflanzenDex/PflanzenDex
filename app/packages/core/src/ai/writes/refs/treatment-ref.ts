// A treatment named by id or by its readable name (FR-KI-15): "<plant>: <reason>, <due date>". The ai module names this port
// itself: it reaches the treatments of `care` only through the app's wiring, not by import (AB-7).
import { failed, isId, ok, type Result } from "../../../kernel";
import { normalizeName, referenceError, resolveName, type Named } from "../../reads/naming";
import type { SpecimenItem } from "../../reads/types";

export interface TreatmentItem {
  readonly id: string;
  readonly specimenId: string;
  readonly reason: string;
  readonly agent: string | null;
  /** Local calendar date `YYYY-MM-DD` (NFR-08). */
  readonly dueAt: string;
  /** The day it was ticked off; `null` = open. */
  readonly doneAt: string | null;
}

type PerSpecimen = Promise<ReadonlyMap<string, readonly TreatmentItem[]>>;

/** The treatments of the account `userId` only; a foreign id is missing from every answer (P-04). */
export interface TreatmentPort {
  open(userId: string, specimenIds: readonly string[]): PerSpecimen;
  doneMany(userId: string, specimenIds: readonly string[]): PerSpecimen;
  /** The named treatments, open or done, in no fixed order. */
  findMany(userId: string, ids: readonly string[]): Promise<readonly TreatmentItem[]>;
}

const NOT_FOUND = "treatment.not_found";

/**
 * The open treatments of the active plants answer to a name first, then the done ones: a repeated call still names the
 * treatment it ticked off and gets the answer of the app, `changed: false` (US-BEH-03). The exact name of either goes before
 * a part of a name, so a repeat never reaches the treatment of another plant (KI-R4).
 */
export async function treatmentRef(
  scope: {
    readonly treatments: TreatmentPort;
    readonly userId: string;
    readonly rows: readonly SpecimenItem[];
  },
  field: string,
  value: string,
): Promise<Result<string>> {
  const { treatments, userId } = scope;
  if (isId(value)) {
    const [own] = await treatments.findMany(userId, [value.toLowerCase()]);
    const none = { kind: "none", nearest: [] } as const;
    return own ? ok(own.id) : failed(referenceError(none, field, NOT_FOUND));
  }
  const active = new Map(
    scope.rows.filter((s) => s.archivedAt === null).map((s) => [s.id, s.name] as const),
  );
  const labelled = (found: Awaited<PerSpecimen>) =>
    [...found.values()].flat().map((t): Named => {
      const label = `${active.get(t.specimenId) ?? ""}: ${t.reason}, ${t.dueAt}`;
      return { id: t.id, label, names: [label] };
    });
  const ids = [...active.keys()];
  const [open, done] = await Promise.all([
    treatments.open(userId, ids).then(labelled),
    treatments.doneMany(userId, ids).then(labelled),
  ]);
  const wanted = normalizeName(value);
  const exact = (items: readonly Named[]) => items.filter((i) => normalizeName(i.label) === wanted);
  const tries = [exact(open), exact(done), open, done].map((items) => resolveName(items, value));
  // Without any hit the nearest names are the ones of the open treatments.
  const hit = tries.find((r) => r.kind !== "none") ?? resolveName(open, value);
  return hit.kind === "found" ? ok(hit.id) : failed(referenceError(hit, field, NOT_FOUND));
}
