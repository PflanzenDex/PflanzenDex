import {
  localToday,
  type ApprovalIssue,
  type DecidedEntry,
  type MergeOutcome,
  type ReviewEntry,
  type ReviewList,
} from "@pflanzendex/core";
import { dateText } from "@/shared/lib/format";
import { plurals, texts } from "@/shared/lib/text-rules/texts";
import { currentTimeZone } from "../../shared/data";
import { FIELDS } from "../shared/text";
import table from "./review.de.json";

const t = texts(table);
const plural = plurals(table);
const DAY = 86_400_000;

/** Age of a proposal in whole days since its creation (derived, never stored). */
export function ageText(createdAt: string, now: number): string {
  const days = Math.max(0, Math.floor((now - Date.parse(createdAt)) / DAY));
  if (days === 0) return t("age.today");
  return days === 1 ? t("age.one") : t("age.other", { days });
}

/** The day of a moment in the keeper's time zone as "14.12.2026" (NFR-08): a UTC time near midnight lands on the keeper's day. */
export function dayOf(iso: string): string {
  return dateText(localToday(new Date(iso), currentTimeZone()));
}

/** A case is an approved operator batch (`curated`), the other entries are open proposals (US-BES-10). */
export function isBatch(entry: ReviewEntry): boolean {
  return entry.reviewCase.status === "curated";
}

/**
 * The short facts of a row that need attention: AI marking, missing fields, a name that is approved already, a possible
 * duplicate, a near spelling (P-09, P-10). The name has its own flag; it is not a missing field.
 */
export function flagsOf(entry: ReviewEntry): string[] {
  const missing = entry.issues.some((i) => i.reason !== "name_approved");
  const name = entry.issues.some((i) => i.reason === "name_approved");
  return [
    ...(entry.aiCreated ? [t("flag.ai")] : []),
    ...(missing ? [t("flag.missing")] : []),
    ...(name ? [t("flag.nameApproved")] : []),
    ...(entry.similar.length > 0 ? [t("flag.possibleDuplicate")] : []),
    ...(entry.nearSpelling.length > 0 ? [t("flag.nearSpelling")] : []),
  ];
}

/** What the operator sees above the open proposals: number and age (US-BES-10, weekly routine). Empty when none is open; the empty state says so instead. */
export function summaryText(list: ReviewList, now: number): string {
  if (list.open === 0 || !list.oldestOpenAt) return "";
  return t("summary.line", {
    count: plural.counted("summary.count", list.open),
    age: ageText(list.oldestOpenAt, now),
  });
}

/** One missing value of a proposal, in words a reviewer can act on: the label of the field and "fehlt" (Q-163, P-08). */
export function issueText(issue: ApprovalIssue): string {
  if (issue.reason === "name_approved") return t("issue.nameApproved");
  if (issue.reason === "source_missing") return t("issue.sourceMissing");
  // An API field name may be unknown to the table: it is shown as it is (P-10).
  const name = (FIELDS as Partial<Record<string, string>>)[issue.field] ?? issue.field;
  return t("issue.missing", { name });
}

/** The words of a decision of a decided case ("Zusammengeführt mit Echeveria elegans"). */
export function decisionText(entry: DecidedEntry): string {
  return entry.decision === "merged" && entry.mergedInto !== null
    ? t("decision.mergedInto", { name: entry.mergedInto })
    : t(`decision.${entry.decision}`);
}

/** The meta line of a decided case: the decision and its day (US-BES-10 "Entschieden"). */
export const decidedMeta = (entry: DecidedEntry): string =>
  `${decisionText(entry)} · ${dayOf(entry.decidedAt)}`;

/** The meta line of an operator batch in "Entschieden": approved when it was made; the day is the day it was created. */
export const batchMeta = (entry: ReviewEntry): string =>
  [
    t("decision.approved"),
    t("kind.batch"),
    t("kind.batchCreated", { date: dayOf(entry.reviewCase.createdAt) }),
  ].join(" · ");

/** The line of an open proposal: its kind and its age. */
export const proposalMeta = (entry: ReviewEntry, now: number): string =>
  `${t("kind.proposal")} · ${ageText(entry.reviewCase.createdAt, now)}`;

/** The title of a row or a page for a Latin name; a case whose name the reviewer may not read says so (P-08). */
export const nameOrUnknown = (latinName: string | null | undefined): string =>
  latinName === null || latinName === undefined || latinName === "" ? t("name.unknown") : latinName;

const noun = (kind: string, n: number): string =>
  kind === "specimen"
    ? plural.word("moved.specimen", n)
    : kind === "care_profile"
      ? plural.word("moved.careProfile", n)
      : kind;

/** What a merge did: every moved and every kept reference is named (P-10, nothing is lost silently). */
export function movedText(outcome: MergeOutcome): string {
  const parts = outcome.moved.flatMap((m) => [
    ...(m.moved > 0 ? [t("moved.part", { count: m.moved, noun: noun(m.kind, m.moved) })] : []),
    ...(m.kept > 0 ? [t("kept.part", { count: m.kept, noun: noun(m.kind, m.kept) })] : []),
  ]);
  return parts.length === 0 ? t("moved.nothing") : `${parts.join("; ")}.`;
}
