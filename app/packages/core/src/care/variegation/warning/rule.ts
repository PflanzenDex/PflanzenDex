// The warnings of US-VAR-08, computed from the logged events (P-01): no AI, nothing stored, so a corrected or removed
// event changes the answer on the next read. The rule orders the events itself.
import type { VariegationEventRow, VariegationEventType } from "../types";
import {
  NO_KNOWN_STEP,
  WARNING_ADVICE,
  type RiskAdvice,
  type WarningAdvice,
  type WarningSource,
} from "./advice";

/** Green leaves in a row that start the warning (starting value, assumption). */
export const GREEN_LEAVES_IN_A_ROW = 3;

export type VariegationRiskKind = "green_leaves" | "white_leaf";

export interface VariegationRisk {
  readonly kind: VariegationRiskKind;
  /** What the events show. */
  readonly finding: string;
  readonly risk: string;
  /** The next step, or the sentence that no sourced step is known. */
  readonly step: string;
  readonly sources: readonly WarningSource[];
}

export interface VariegationWarning {
  /** Never empty; the green leaves come first. */
  readonly risks: readonly VariegationRisk[];
}

/** Newest first: date, then creation, then id, the order of the history. */
const newestFirst = (a: VariegationEventRow, b: VariegationEventRow): number =>
  b.date.localeCompare(a.date) ||
  b.createdAt.localeCompare(a.createdAt) ||
  a.id.localeCompare(b.id);

const risk = (kind: VariegationRiskKind, finding: string, advice: RiskAdvice): VariegationRisk => ({
  kind,
  finding,
  risk: advice.risk.text,
  step: advice.step?.text ?? NO_KNOWN_STEP,
  sources: [...new Set([advice.risk.source, ...(advice.step ? [advice.step.source] : [])])],
});

/** The two event types that start a warning, compared as values (FR-QG-12). */
const GREEN_LEAF = "reverted_green_leaf" satisfies VariegationEventType;
const WHITE_LEAF = "all_white_leaf" satisfies VariegationEventType;

/** The uninterrupted row of green leaves among the newest events: any other event ends it. */
function greenRow(ordered: readonly VariegationEventRow[]): number {
  const other = ordered.findIndex((e) => e.type !== GREEN_LEAF);
  return other === -1 ? ordered.length : other;
}

/** What ends the warning of an all-white leaf, or starts it, whichever is newest. */
const WHITE_STATE: ReadonlySet<VariegationEventType> = new Set([
  WHITE_LEAF,
  "variegated_leaf",
  "cut_back_node",
]);

/** `YYYY-MM-DD` as `DD.MM.YYYY`; the calendar date stays as stored (NFR-08). */
const germanDate = (date: string) => date.split("-").reverse().join(".");

/** The warnings the events of one plant give, or `null`. */
export function variegationWarning(
  events: readonly VariegationEventRow[],
  advice: WarningAdvice = WARNING_ADVICE,
): VariegationWarning | null {
  const ordered = [...events].sort(newestFirst);
  const green = greenRow(ordered);
  const white = ordered.find((e) => WHITE_STATE.has(e.type));
  const risks = [
    ...(green >= GREEN_LEAVES_IN_A_ROW
      ? [risk("green_leaves", `${green} ganz grüne Blätter in Folge.`, advice.greenLeaves)]
      : []),
    ...(white?.type === WHITE_LEAF
      ? [risk("white_leaf", `Ganz weißes Blatt am ${germanDate(white.date)}.`, advice.whiteLeaf)]
      : []),
  ];
  return risks.length > 0 ? { risks } : null;
}

/** No warning with the switch off (P-12), for an archived plant or one that is not a cultivar (any longer). */
export const warningApplies = (plant: {
  readonly keeperOff: boolean;
  readonly archived: boolean;
  readonly variegated: boolean;
}): boolean => !plant.keeperOff && !plant.archived && plant.variegated;
