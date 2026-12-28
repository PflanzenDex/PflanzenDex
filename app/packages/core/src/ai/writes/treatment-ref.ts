// A treatment named by id or by its readable name (FR-KI-15): "<plant>: <reason>, <due date>". The ai module names this port
// itself: it reaches the treatments of `care` only through the app's wiring, not by import (AB-7).
import { failed, isId, ok, type Result } from "../../kernel";
import { referenceError, resolveName, type Named } from "../reads/naming";
import type { SpecimenItem } from "../reads/types";

export interface TreatmentItem {
  readonly id: string;
  readonly specimenId: string;
  readonly reason: string;
  readonly agent: string | null;
  /** Local calendar date `YYYY-MM-DD` (NFR-08). */
  readonly dueAt: string;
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
 * treatment it ticked off and gets the answer of the app, `changed: false` (US-BEH-03).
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
  const resolved = async (read: TreatmentPort["open"]) => {
    const found = [...(await read.call(treatments, userId, [...active.keys()])).values()].flat();
    const items = found.map((t): Named => {
      const label = `${active.get(t.specimenId) ?? ""}: ${t.reason}, ${t.dueAt}`;
      return { id: t.id, label, names: [label] };
    });
    return resolveName(items, value);
  };
  const open = await resolved(treatments.open);
  const last = open.kind === "none" ? await resolved(treatments.doneMany) : open;
  if (last.kind === "found") return ok(last.id);
  // Without any hit the nearest names are the ones of the open treatments.
  const refused = last.kind === "none" && open.kind === "none" ? open : last;
  return failed(referenceError(refused, field, NOT_FOUND));
}
