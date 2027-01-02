import type { Pool } from "pg";
import { accountRoles, withAccount } from "../kernel/index.ts";
import type { SpeciesRepointer } from "./references/repointer.ts";
import { approveCase, setStatus } from "./review-approve.ts";
import { COLUMNS } from "./review-columns.ts";
import { listDecidedCases } from "./review-decided.ts";
import { lockMergePair } from "./review-lock.ts";
import { reproposalsOf } from "./review-repropose.ts";
import { takeBackApproval } from "./review-take-back.ts";
import { readTradeNames } from "./review-trade-names.ts";

// The shapes are the types of `core` (type-only import through its public entry, AB-2).
import type {
  ApprovedDuplicate,
  DecidedRow,
  MergeOutcome,
  ReviewCase,
  Reproposal,
  ReviewStatus,
  Role,
  TakeBackOutcome,
  TradeNameRecord,
} from "@pflanzendex/core";
export type { MergeOutcome, ReviewCase, ReviewStatus, Role };

const UNIQUE_VIOLATION = "23505";
/** Latest operator batches shown next to the open proposals (assumption: starting value, no paging yet). */
const BATCH_LIMIT = 50;

/** Adapter for the review status; every call runs as the caller's account under the row rules (P-04). */
export class ReviewPostgres {
  /** `repointers`: the ports of the modules that reference species, composed by the API (ADR 0003). */
  constructor(
    private readonly pool: Pool,
    private readonly repointers: readonly SpeciesRepointer[] = [],
  ) {}

  async roles(userId: string): Promise<readonly Role[]> {
    return accountRoles(this.pool, userId);
  }

  async create(
    userId: string,
    v: { objectKind: string; objectId: string; status: ReviewStatus },
  ): Promise<ReviewCase | "present"> {
    const r = await withAccount(this.pool, userId, (c) =>
      c.query<ReviewCase>(
        `insert into review_case (account_id, object_kind, object_id, status) values ($1, $2, $3, $4)
         on conflict (object_kind, object_id) do nothing returning ${COLUMNS}`,
        [userId, v.objectKind, v.objectId, v.status],
      ),
    );
    return r.rows[0] ?? "present";
  }

  async find(userId: string, id: string): Promise<ReviewCase | null> {
    const r = await withAccount(this.pool, userId, (c) =>
      c.query<ReviewCase>(`select ${COLUMNS} from review_case where id = $1`, [id]),
    );
    return r.rows[0] ?? null;
  }

  /** Open cases and the latest operator batches; row rules show them to reviewers only (P-04). */
  async listForReview(userId: string): Promise<readonly ReviewCase[]> {
    return withAccount(this.pool, userId, async (c) => {
      const open = await c.query<ReviewCase>(
        `select ${COLUMNS} from review_case where status in ('proposal', 'ai_unreviewed') order by created_at, id`,
      );
      const batches = await c.query<ReviewCase>(
        `select ${COLUMNS} from review_case where status = 'curated' and object_kind = 'species'
          order by created_at desc, id limit ${BATCH_LIMIT}`,
      );
      return [...open.rows, ...batches.rows];
    });
  }

  async decide(
    userId: string,
    id: string,
    status: "reviewed" | "rejected",
    reason: string | null,
  ): Promise<ReviewCase | null> {
    return withAccount(this.pool, userId, (c) => setStatus(c, id, status, reason));
  }

  /**
   * Approves an open species case (US-BES-10). The checks for an approved twin and for the species of a cultivar
   * (`parentId`, US-VAR-01) and the approval are one transaction, see `approveCase`.
   */
  async approve(userId: string, id: string, latinKey: string, parentId: string | null = null) {
    return withAccount(this.pool, userId, (c) => approveCase(c, id, latinKey, parentId));
  }

  /** Approved species that share a Latin name key (two or more), one query, ordered by name (US-BES-10). */
  async approvedDuplicates(userId: string): Promise<readonly ApprovedDuplicate[]> {
    const r = await withAccount(this.pool, userId, (c) =>
      c.query<ApprovedDuplicate>(
        `select min(a.latin_name) as "latinName",
                json_agg(json_build_object('id', a.id, 'latinName', a.latin_name)
                         order by a.latin_name, a.id) as species
           from species_name n join species a on a.id = n.species_id
          where n.field = 'latin' and a.review_status in ('curated', 'reviewed')
          group by n.norm having count(*) > 1
          order by min(a.latin_name), n.norm`,
      ),
    );
    return r.rows;
  }

  /**
   * One transaction: close the case as `merged` (the database trigger lets only reviewers do it and only towards an
   * approved species), then re-point the creator's references through the ports. Any error rolls everything back.
   */
  async merge(
    userId: string,
    proposalId: string,
    targetSpeciesId: string,
  ): Promise<MergeOutcome | "conflict" | "lock_failed" | "target_invalid" | null> {
    try {
      return await withAccount(this.pool, userId, async (c) => {
        const proposal = await c.query<{ objectId: string; status: string }>(
          `select object_id as "objectId", status from review_case where id = $1 and object_kind = 'species'`,
          [proposalId],
        );
        // Wait for writes of the creator on the proposal that are still in flight, then block new ones. If no row could
        // be locked, that is its own failure (`lock_failed`, nothing is merged, never a silent no-lock); a case that was
        // decided in the meantime is `null`.
        // A decided case is final: under row security its species is hidden, so locking it would fail for the wrong reason.
        if (!proposal.rows[0] || !["proposal", "ai_unreviewed"].includes(proposal.rows[0].status))
          return null;
        const lock = await lockMergePair(c, proposal.rows[0].objectId, targetSpeciesId);
        if (lock !== "locked") return lock;
        const closed = await c.query<ReviewCase>(
          `update review_case set status = 'merged', merged_into = $2
            where id = $1 and object_kind = 'species' and status in ('proposal', 'ai_unreviewed')
            returning ${COLUMNS}`,
          [proposalId, targetSpeciesId],
        );
        const reviewCase = closed.rows[0];
        if (!reviewCase) return null;
        // The trade names of the proposal move to the entry it is merged into, with their sources (US-VAR-01, issue 3483).
        await c.query("select review_move_trade_names($1, $2)", [
          reviewCase.objectId,
          targetSpeciesId,
        ]);
        const moved = [];
        for (const port of this.repointers) {
          const done = await port.repoint(c, {
            creatorId: reviewCase.creatorId,
            fromSpeciesId: reviewCase.objectId,
            toSpeciesId: targetSpeciesId,
          });
          moved.push({ kind: port.kind, ...done });
        }
        return { reviewCase, moved };
      });
    } catch (e) {
      if ((e as { code?: string }).code === UNIQUE_VIOLATION) return "conflict";
      throw e;
    }
  }

  /** "Entschieden" (US-BES-10, Q-160): decided species cases, newest first (see `listDecidedCases`). */
  listDecided(userId: string, limit: number): Promise<readonly DecidedRow[]> {
    return listDecidedCases(this.pool, userId, limit);
  }

  /** Takes an approval back (US-BES-10, Q-165): the function `take_back_approval`, see `takeBackApproval`. */
  takeBack(userId: string, id: string, reason: string): Promise<TakeBackOutcome> {
    return takeBackApproval(this.pool, userId, id, reason);
  }

  reproposals(userId: string, caseIds: readonly string[]): Promise<readonly Reproposal[]> {
    return reproposalsOf(this.pool, userId, caseIds);
  }

  /** The trade names of the given species with their sources (US-VAR-01), under the caller's row rules. */
  tradeNames(userId: string, speciesIds: readonly string[]): Promise<readonly TradeNameRecord[]> {
    return readTradeNames(this.pool, userId, speciesIds);
  }
}
