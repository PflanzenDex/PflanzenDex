import { ok, type Result } from "../../kernel";
import type { SpecimenStore } from "../../collection";
import type { TreatmentRow, TreatmentStore } from "../treatment-data/treatment-types";

export interface DoneListDependencies {
  readonly treatments: Pick<TreatmentStore, "doneMany">;
  readonly specimens: Pick<SpecimenStore, "list">;
}

/** A done treatment with the name of its plant, for the list of all plants (US-BEH-03, US-QS-18). */
export interface DoneListRow extends TreatmentRow {
  readonly specimenName: string;
}

/**
 * The done treatments of every plant of the account, latest done date first (US-BEH-03: completed entries remain as
 * history; US-QS-18: the segment "Erledigt" of the page "Behandlungen" lists them all, the keeper may narrow them to one
 * plant). Read only. An archived plant keeps its history (nothing disappears silently, P-10). Only the own plants are asked,
 * so a foreign treatment cannot appear (P-04). Ties go to the due date, then the plant name, then the id.
 */
export async function treatmentDoneList(
  deps: DoneListDependencies,
  userId: string,
): Promise<Result<readonly DoneListRow[]>> {
  const own = await deps.specimens.list(userId);
  const done = await deps.treatments.doneMany(
    userId,
    own.map((s) => s.id),
  );
  const rows = own.flatMap((s) =>
    (done.get(s.id) ?? []).map((t): DoneListRow => ({ ...t, specimenName: s.name })),
  );
  return ok(
    rows.sort(
      (a, b) =>
        (b.doneAt ?? "").localeCompare(a.doneAt ?? "") ||
        b.dueAt.localeCompare(a.dueAt) ||
        a.specimenName.localeCompare(b.specimenName, "de") ||
        a.id.localeCompare(b.id),
    ),
  );
}
