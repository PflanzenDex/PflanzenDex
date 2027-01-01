import type { TradeNameRecord } from "../species/link-types";
import { InMemorySpecies } from "../species/test-helpers";
import { linkRow } from "../species/test-helpers.link";
import {
  DECISION_STATUS_REJECTED,
  DECISION_STATUS_REVIEWED,
  OPEN,
  isApprovedSpecies,
  type ApprovalUse,
  type ApprovedDuplicate,
  type DecidedRow,
  type MergeMoved,
  type MergeOutcome,
  type Reproposal,
  type ReviewCase,
  type ReviewDecision,
  type ReviewStatus,
  type ReviewStore,
  type Role,
  type TakeBackOutcome,
} from "../types";
import { decidedFake } from "./decided-fake";
import { takeBackFake } from "./take-back-fake";

/** Digits of a fake case id, and the days the fake creation dates cycle through. */
const ID_DIGITS = 12;
const DATE_CYCLE_DAYS = 9;

/**
 * In-memory adapter for tests only; the real adapter lives in `db`. `catalog` is the species fake the approval check
 * reads for an approved twin and for the duplicates (the database does it in one transaction in `db`). Kept apart from
 * `test-helpers.ts`, which stays under the line limit.
 */
export class InMemoryReview implements ReviewStore {
  readonly rows: ReviewCase[] = [];
  constructor(
    private readonly rolePerUser: Record<string, Role[]> = {},
    private readonly catalog: InMemorySpecies = new InMemorySpecies(),
  ) {}

  async roles(userId: string): Promise<readonly Role[]> {
    return this.rolePerUser[userId] ?? [];
  }

  async create(
    userId: string,
    v: { objectKind: string; objectId: string; status: ReviewStatus },
  ): Promise<ReviewCase | "present"> {
    if (this.rows.some((z) => z.objectKind === v.objectKind && z.objectId === v.objectId)) {
      return "present";
    }
    const no = String(this.rows.length).padStart(ID_DIGITS, "0");
    const row: ReviewCase = {
      id: `00000000-0000-4000-8000-${no}`,
      creatorId: userId,
      ...v,
      reason: null,
      createdAt: `2026-10-0${(this.rows.length % DATE_CYCLE_DAYS) + 1}T08:00:00Z`,
      mergedInto: null,
    };
    this.rows.push(row);
    return row;
  }

  async find(userId: string, id: string): Promise<ReviewCase | null> {
    const reviewer = (await this.roles(userId)).length > 0;
    return this.rows.find((z) => z.id === id && (reviewer || z.creatorId === userId)) ?? null;
  }

  async listForReview(userId: string): Promise<readonly ReviewCase[]> {
    return (await this.roles(userId)).length > 0
      ? this.rows.filter(
          (z) =>
            z.status !== DECISION_STATUS_REJECTED &&
            z.status !== DECISION_STATUS_REVIEWED &&
            z.status !== "merged",
        )
      : [];
  }

  async listDecided(userId: string, limit: number): Promise<readonly DecidedRow[]> {
    return decidedFake(this.rows, await this.roles(userId), limit);
  }

  async decide(
    userId: string,
    id: string,
    status: "reviewed" | "rejected",
    reason: string | null,
  ): Promise<ReviewCase | null> {
    const i = this.rows.findIndex((z) => z.id === id);
    const alt = this.rows[i];
    if (!alt) return null;
    const fresh = { ...alt, status, reason };
    this.rows[i] = fresh;
    return fresh;
  }

  async approve(
    ...[userId, id, latinKey, parentId]: Parameters<ReviewStore["approve"]>
  ): ReturnType<ReviewStore["approve"]> {
    const alt = this.rows.find((z) => z.id === id);
    if (!alt) return null;
    const twin = this.catalog.approvedTwin(latinKey, alt.objectId);
    if (twin) return { twin };
    if (parentId && !linkRow(this.catalog.rows, alt.objectId, parentId))
      return { parentGone: true };
    return this.decide(userId, id, "reviewed", null);
  }

  async approvedDuplicates(): Promise<readonly ApprovedDuplicate[]> {
    return this.catalog.approvedDuplicates();
  }

  /** Re-pointing results the merge reports; tests set it to simulate the other modules' ports. */
  moved: MergeMoved[] = [{ kind: "specimen", moved: 1, kept: 0 }];
  conflict = false;
  /** Simulates a species row that cannot be locked (`"target"`: the target was merged away). */
  lockFails: boolean | "target" = false;

  /** References of other keepers per species (the object id); the adapter counts them across all accounts. */
  readonly usage: Record<string, ApprovalUse> = {};
  readonly decisions: ReviewDecision[] = [];
  /** The earlier rejections the list shows (US-BES-10, Q-166); tests fill it. */
  readonly history: Reproposal[] = [];
  reproposals = async (_userId: string, caseIds: readonly string[]) =>
    this.history.filter((h) => caseIds.includes(h.caseId));

  /** The trade names with their sources per species (US-VAR-01); tests fill it, in the order they are read. */
  readonly tradeNameRecords: TradeNameRecord[] = [];
  tradeNames = async (_userId: string, speciesIds: readonly string[]) =>
    this.tradeNameRecords.filter((r) => speciesIds.includes(r.speciesId));

  linkedCultivars = (speciesId: string) =>
    this.catalog.rows.filter(
      (z) => z.parentSpecies?.id === speciesId && isApprovedSpecies(z) && z.cultivar !== null,
    ).length;

  async takeBack(userId: string, id: string, reason: string): Promise<TakeBackOutcome> {
    return takeBackFake(this, userId, id, reason);
  }

  async merge(
    userId: string,
    proposalId: string,
    targetSpeciesId: string,
  ): Promise<MergeOutcome | "conflict" | "lock_failed" | "target_invalid" | null> {
    const i = this.rows.findIndex((z) => z.id === proposalId);
    const existing = this.rows[i];
    if (!existing || !OPEN.includes(existing.status)) return null;
    if (this.lockFails) return this.lockFails === "target" ? "target_invalid" : "lock_failed";
    if (this.conflict) return "conflict";
    const merged: ReviewCase = {
      ...existing,
      status: "merged",
      mergedInto: targetSpeciesId,
    };
    this.rows[i] = merged;
    return { reviewCase: merged, moved: this.moved };
  }
}
