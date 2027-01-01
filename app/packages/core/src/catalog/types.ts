// Roles and review status of the shared catalog (TE-08, FR-BES-02, FR-BES-06, FR-BES-14, E-02).
import type { SpeciesValues } from "./species/types";

/** Roles of an account. The operator is initially the only reviewer; further reviewers are a separate role. */
export type Role = "operator" | "reviewer";

/**
 * `proposal` and `ai_unreviewed` arise from users, `curated` from an operator batch,
 * `reviewed`, `rejected` and `merged` (duplicate of an existing species) only from a reviewer.
 */
export type ReviewStatus =
  "proposal" | "ai_unreviewed" | "curated" | "reviewed" | "rejected" | "merged";

/**
 * Whether a species is approved: `curated` (operator batch) or `reviewed` (a reviewer approved it). Only an approved species
 * is visible to everybody; every other status (also `ai_unreviewed`, `rejected`, `merged`) is private to its creator
 * (FR-BES-11). The one predicate for the outputs that leave an account (US-SOZ-04, US-SOZ-09) and for the review.
 */
export function isApprovedSpecies<T extends { readonly reviewStatus: ReviewStatus | null }>(
  species: T | null | undefined,
): species is T {
  return species?.reviewStatus === "curated" || species?.reviewStatus === "reviewed";
}

export const PROPOSAL_STATUS = ["proposal", "ai_unreviewed"] as const;
export const DECISION_STATUS = ["reviewed", "rejected"] as const;
// Per-value names of the two arrays above, for comparisons outside this file (FR-QG-12).
export const PROPOSAL_STATUS_PROPOSAL = "proposal";
export const PROPOSAL_STATUS_AI_UNREVIEWED = "ai_unreviewed";
export const DECISION_STATUS_REVIEWED = "reviewed";
export const DECISION_STATUS_REJECTED = "rejected";
/** Open cases: only they can be decided. */
export const OPEN: readonly ReviewStatus[] = ["proposal", "ai_unreviewed"];
export const REASON_MAX = 500;

export interface ReviewCase {
  readonly id: string;
  /** Account of the creator; only this account sees the content as long as it is not approved (FR-BES-11). */
  readonly creatorId: string;
  /** Kind of the catalog object, e.g. `species` (arises with BES-01); the mechanism does not know its content. */
  readonly objectKind: string;
  readonly objectId: string;
  readonly status: ReviewStatus;
  readonly reason: string | null;
  /** ISO timestamp (UTC) of the creation; the age of an open proposal is derived from it (US-BES-10). */
  readonly createdAt: string;
  /** The existing species a merged proposal was folded into. */
  readonly mergedInto: string | null;
}

/**
 * One entry of the decision log (DM-BES-10): what a reviewer did to a case, with the reason, the account and the
 * date. The log is never overwritten (P-10).
 */
export interface ReviewDecision {
  readonly caseId: string;
  readonly decision: "approval_taken_back";
  readonly reason: string;
  /** The account that decided (operator or reviewer). */
  readonly accountId: string;
  /** ISO timestamp (UTC) of the decision. */
  readonly decidedAt: string;
}

/**
 * An earlier rejection of a proposal that the creator proposed again (US-BES-10, Q-166): the rejected values and the
 * reason, kept as history (P-10). The decider is never part of it (P-05).
 */
export interface Reproposal {
  readonly caseId: string;
  /** The reason the reviewer gave for the rejection. */
  readonly reason: string;
  /** ISO timestamp (UTC) of the repropose that took the proposal back to the queue. */
  readonly decidedAt: string;
  /** The values as they were when they were rejected. */
  readonly previous: SpeciesValues;
}

/** What a merge did to the references of one kind (P-10: nothing is lost silently). */
export interface MergeMoved {
  /** E.g. `specimen`, `care_profile`. */
  readonly kind: string;
  readonly moved: number;
  /** Left where they are because the target already has an entry of the creator (e.g. a care profile). */
  readonly kept: number;
}

export interface MergeOutcome {
  readonly reviewCase: ReviewCase;
  readonly moved: readonly MergeMoved[];
}

/** An approved species (`curated` or `reviewed`) that already holds a Latin name (US-BES-10). */
export interface ApprovedTwin {
  readonly id: string;
  readonly latinName: string;
}

/** Approved species that share one Latin name (US-BES-10); listed read-only until they can be merged (issue 1583). */
export interface ApprovedDuplicate {
  readonly latinName: string;
  readonly species: readonly ApprovedTwin[];
}

/**
 * References of other keepers to a species (US-BES-10, Q-165): their specimens and care profiles. A take-back is
 * refused while one of the counts is above zero; the counts name the reason to the operator.
 */
export interface ApprovalUse {
  readonly specimens: number;
  readonly careProfiles: number;
}

/** What the store answers to a take-back; anything but the case itself leaves everything as it was. */
export type TakeBackOutcome =
  | ReviewCase
  | { inUse: ApprovalUse }
  | { linkedCultivars: number }
  | "unavailable"
  | "creator_missing"
  | null;

/** A decided species case as the adapter reads it (US-BES-10 "Entschieden"); the operation cuts it to its fields. */
export interface DecidedRow {
  readonly id: string;
  readonly status: "reviewed" | "rejected" | "merged";
  readonly reason: string | null;
  /** ISO timestamp (UTC) of the decision (the guard trigger sets it on each decision). */
  readonly decidedAt: string;
  readonly latinName: string | null;
  /** Latin name of the species a merged proposal was folded into. */
  readonly mergedIntoLatinName: string | null;
}

/** Persistence port (adapter in `db`). The adapter additionally enforces the rights via row rule and trigger. */
export interface ReviewStore {
  /** Roles of the signed-in account (empty = plant keeper). */
  roles(userId: string): Promise<readonly Role[]>;
  /** `present` if a case already exists for the object. */
  create(
    userId: string,
    reviewCase: { objectKind: string; objectId: string; status: ReviewStatus },
  ): Promise<ReviewCase | "present">;
  /** Reviewers find cases of all accounts (metadata only, never content, P-04), others only their own. */
  find(userId: string, id: string): Promise<ReviewCase | null>;
  /** Open cases (all) and the latest operator batches, for reviewers only (the adapter enforces it, P-04). */
  listForReview(userId: string): Promise<readonly ReviewCase[]>;
  /** Decided species cases, newest decision first, at most `limit` (US-BES-10 "Entschieden"); reviewers only. */
  listDecided(userId: string, limit: number): Promise<readonly DecidedRow[]>;
  decide(
    userId: string,
    id: string,
    status: "reviewed" | "rejected",
    reason: string | null,
  ): Promise<ReviewCase | null>;
  /**
   * Approves an open species case (US-BES-10). The check for an approved species that holds the Latin name key
   * `latinKey` and the approval are one step: `{ twin }` names such a species and nothing is decided. `parentId` (a
   * cultivar entry, US-VAR-01) links the entry to that species in the same step; `{ parentGone }` when it cannot be
   * linked any more and nothing is decided. `null`: the case does not exist. A separate method, because the check, the
   * link and the approval must share one transaction.
   */
  approve(
    userId: string,
    id: string,
    latinKey: string,
    parentId: string | null,
  ): Promise<ReviewCase | { twin: ApprovedTwin } | { parentGone: true } | null>;
  /** Approved species that share a Latin name key (two or more), for the read-only notice of the review list. */
  approvedDuplicates(userId: string): Promise<readonly ApprovedDuplicate[]>;
  /**
   * Folds an open proposal into an existing approved species: re-points the creator's references to the target
   * and marks the case `merged`, all in one transaction (all or nothing, FR-BES-11, P-10). `null`: the case is
   * not open (decided in the meantime). `conflict`: a reference cannot be re-pointed (e.g. same marker on the
   * target). `lock_failed`: the species row of the proposal could not be locked. `target_invalid`: a merge of two
   * entries closed the target in the meantime (US-VAR-03). Nothing is changed in any of these cases.
   */
  merge(
    userId: string,
    proposalId: string,
    targetSpeciesId: string,
  ): Promise<MergeOutcome | "conflict" | "lock_failed" | "target_invalid" | null>;
  /**
   * Takes an approved case (`curated` or `reviewed`) back to `proposal` with the reason, and logs the decision, in one
   * step (US-BES-10, Q-165). `{ inUse }`: other keepers' specimens or care profiles refer to the species; nothing
   * changes then. `null`: the case does not exist. `"creator_missing"`: the case has no creator (its account is erased), nothing changes.
   * `"unavailable"`: a host that cannot count the references (fail closed, nothing changes). The Postgres adapter does not
   * return it since migrations 0011 and 0012 (the scoped count works with the NOBYPASSRLS owner, #907). The adapter counts the
   * references itself, across all accounts. `{ linkedCultivars }`: approved cultivar entries link to the species
   * (US-VAR-03); they would lose their species and family, so nothing changes.
   */
  takeBack(userId: string, id: string, reason: string): Promise<TakeBackOutcome>;
  /**
   * The earlier rejections of the given cases, oldest first (US-BES-10, Q-166). Read under the row rules: the creator
   * reads its own cases, a reviewer the queue. Nothing for cases the caller cannot read.
   */
  reproposals(userId: string, caseIds: readonly string[]): Promise<readonly Reproposal[]>;
}
