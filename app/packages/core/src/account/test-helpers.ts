import type {
  AccessCounts,
  AccessStore,
  InvitationPage,
  InvitationRecord,
  InvitationRestoreOutcome,
  InvitationWithdrawOutcome,
} from "./access";
import type { OperatorCostFigure } from "./operator/operator-cost";

type Role = "operator" | "reviewer";
type Invitation = {
  code: string;
  createdBy: string;
  expiresAt: string;
  redeemed: boolean;
  withdrawnAt: string | null;
};

/** Pages of the invitations as the database lists them: newest first (`created_at` descending). */
const PAGE_MAX = 100;

/** Ids as the database issues them: UUIDs (the operation checks the id format before the role). */
const uuidOf = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

/** In-memory adapter for tests only; the real adapter lives in `db`. One code works for one subject (single use). */
export class InMemoryAccess implements AccessStore {
  readonly invitations: (Invitation & { id: string })[] = [];
  readonly registered: string[] = [];
  readonly existing = new Set<string>();
  invitationOnly = false;
  /** The clock of the store; tests that create codes with a fixed clock set the same one. */
  clock: () => number = Date.now;
  modeWrites = 0;
  readonly modeSetBy: string[] = [];
  readonly overviewFor: string[] = [];
  overviewReads = 0;
  /** Every page the store read: the bounds the operation passed in. */
  readonly pagesRead: { offset: number; limit: number }[] = [];
  accounts = 0;
  active = 0;
  cost: OperatorCostFigure | null = null;
  readonly costSetBy: string[] = [];
  readonly costClearedBy: string[] = [];

  constructor(private readonly roleOf: Record<string, readonly Role[]>) {}

  async roles(userId: string): Promise<readonly Role[]> {
    return this.roleOf[userId] ?? [];
  }

  async createInvitation(userId: string, v: { code: string; expiresAt: string }) {
    const row = {
      ...v,
      createdBy: userId,
      redeemed: false,
      withdrawnAt: null,
      id: uuidOf(this.invitations.length + 1),
    };
    this.invitations.push(row);
    return { id: row.id, expiresAt: v.expiresAt };
  }

  async setInvitationOnly(userId: string, on: boolean): Promise<void> {
    this.modeWrites += 1;
    this.modeSetBy.push(userId);
    this.invitationOnly = on;
  }

  async overview(userId: string): Promise<AccessCounts> {
    this.overviewReads += 1;
    this.overviewFor.push(userId);
    const first = await this.invitationsPage(userId, { offset: 0, limit: 20 });
    return {
      accounts: this.accounts,
      activeAccounts: this.active,
      invitationOnly: this.invitationOnly,
      invitations: first.invitations,
      invitationTotal: first.total,
    };
  }

  /** The database's rule: the state is derived at the moment of the read. */
  private record(i: Invitation & { id: string }): InvitationRecord {
    const now = this.clock();
    const status = i.redeemed
      ? "redeemed"
      : i.withdrawnAt !== null
        ? "withdrawn"
        : Date.parse(i.expiresAt) <= now
          ? "expired"
          : "open";
    return {
      id: i.id,
      createdAt: "2026-10-04T10:00:00.000Z",
      expiresAt: i.expiresAt,
      redeemedAt: i.redeemed ? "2026-10-04T11:00:00.000Z" : null,
      withdrawnAt: i.withdrawnAt,
      status,
    };
  }

  async invitationsPage(
    userId: string,
    page: { readonly offset: number; readonly limit: number },
  ): Promise<InvitationPage> {
    this.pagesRead.push({ ...page });
    if (page.limit > PAGE_MAX) throw new Error("page above the limit of the database");
    const newestFirst = [...this.invitations].reverse();
    return {
      invitations: newestFirst
        .slice(page.offset, page.offset + page.limit)
        .map((i) => this.record(i)),
      total: this.invitations.length,
    };
  }

  async withdrawInvitation(userId: string, id: string): Promise<InvitationWithdrawOutcome> {
    const i = this.invitations.find((z) => z.id === id);
    if (!i) return "not_found";
    if (this.record(i).status !== "open") return "not_open";
    i.withdrawnAt = new Date(this.clock()).toISOString();
    return "withdrawn";
  }

  async restoreInvitation(
    userId: string,
    id: string,
    withinSeconds: number,
  ): Promise<InvitationRestoreOutcome> {
    const i = this.invitations.find((z) => z.id === id);
    if (!i) return "not_found";
    if (i.withdrawnAt === null) return "not_withdrawn";
    if (Date.parse(i.withdrawnAt) < this.clock() - withinSeconds * 1000) return "too_late";
    if (i.redeemed || Date.parse(i.expiresAt) <= this.clock()) return "not_open";
    i.withdrawnAt = null;
    return "restored";
  }

  async operatorCost(): Promise<OperatorCostFigure | null> {
    return this.cost;
  }

  async setOperatorCost(userId: string, figure: OperatorCostFigure): Promise<void> {
    this.costSetBy.push(userId);
    this.cost = figure;
  }

  async clearOperatorCost(userId: string): Promise<OperatorCostFigure | null> {
    const removed = this.cost;
    this.costClearedBy.push(userId);
    this.cost = null;
    return removed;
  }

  async register(subject: string, code: string): Promise<"registered" | "existing" | "invalid"> {
    if (this.existing.has(subject)) return "existing";
    const invitation = this.invitations.find((i) => i.code === code);
    if (
      !invitation ||
      invitation.redeemed ||
      invitation.withdrawnAt !== null ||
      Date.parse(invitation.expiresAt) <= this.clock()
    )
      return "invalid";
    invitation.redeemed = true;
    this.registered.push(subject);
    return "registered";
  }

  /** Test helper: the code runs out. */
  expire(code: string): void {
    const i = this.invitations.find((z) => z.code === code.replaceAll("-", ""));
    if (i) i.expiresAt = "2000-01-01T00:00:00.000Z";
  }
}
