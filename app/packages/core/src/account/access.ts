import type { SignedInContext } from "../kernel";
import type { OperatorCostFigure } from "./operator/operator-cost";

/** Roles are assigned administratively, never through the application (TE-08, FR-BES-14). */
export type AccessRole = "operator" | "reviewer";

/** The states an invitation can be in; derived from the database clock, never stored (a withdrawal is stored). */
export type InvitationStatus = "open" | "redeemed" | "withdrawn" | "expired";

/** What the operator sees of an invitation: never the code (only its hash is stored) and never who redeemed it. */
export interface InvitationRecord {
  readonly id: string;
  /** UTC instants (ISO 8601). */
  readonly createdAt: string;
  readonly expiresAt: string;
  readonly redeemedAt: string | null;
  /** Set while the operator has withdrawn the code (Q-162); `null` otherwise. */
  readonly withdrawnAt: string | null;
  readonly status: InvitationStatus;
}

/** One page of invitations, newest first, and the number of all invitations for the paging (issue 1613). */
export interface InvitationPage {
  readonly invitations: readonly InvitationRecord[];
  readonly total: number;
}

/**
 * Counts, the registration mode and the first page of the invitations: no account, no plant data (P-05, US-ACC-05).
 * `invitationTotal` counts all invitations, the page shows only the first ones (`invitationsPage` reads the rest).
 */
export interface AccessCounts {
  readonly accounts: number;
  readonly activeAccounts: number;
  readonly invitationOnly: boolean;
  readonly invitations: readonly InvitationRecord[];
  readonly invitationTotal: number;
}

export type RegisterOutcome = "registered" | "existing" | "invalid";
/** The database's answer to a withdrawal; `not_open`: redeemed, expired or withdrawn already. */
export type InvitationWithdrawOutcome = "withdrawn" | "not_found" | "not_open";
/** The database's answer to taking a withdrawal back; `too_late`: the undo time has passed. */
export type InvitationRestoreOutcome =
  "restored" | "not_found" | "not_withdrawn" | "too_late" | "not_open";

/**
 * Port for access control; the adapter lives in `db` (AB-1). Every call that takes `userId` runs as that account; the
 * database enforces the operator role again, so a wrong check here is not enough to get through (P-04).
 * `code` is always the normalized code (24 characters); only its SHA-256 hash is stored.
 */
export interface AccessStore {
  roles(userId: string): Promise<readonly AccessRole[]>;
  createInvitation(
    userId: string,
    v: { code: string; expiresAt: string },
  ): Promise<{ id: string; expiresAt: string }>;
  setInvitationOnly(userId: string, on: boolean): Promise<void>;
  overview(userId: string, activeWindowDays: number): Promise<AccessCounts>;
  /** The monthly cost figure of the installation, `null` while none was entered (US-ACC-05, NFR-16). */
  operatorCost(userId: string): Promise<OperatorCostFigure | null>;
  setOperatorCost(userId: string, figure: OperatorCostFigure): Promise<void>;
  /** Removes the monthly figure and returns it (`null` when none was entered); the undo puts it back. */
  clearOperatorCost(userId: string): Promise<OperatorCostFigure | null>;
  /** Withdraws an open code: it no longer registers anyone, like an unknown code (Q-162). */
  withdrawInvitation(userId: string, id: string): Promise<InvitationWithdrawOutcome>;
  /** Takes a withdrawal back if it happened no more than `withinSeconds` ago (database clock). */
  restoreInvitation(
    userId: string,
    id: string,
    withinSeconds: number,
  ): Promise<InvitationRestoreOutcome>;
  /** One page, newest first; the page bounds are checked by the operation and again by the database. */
  invitationsPage(
    userId: string,
    page: { readonly offset: number; readonly limit: number },
  ): Promise<InvitationPage>;
  /**
   * Creates the account of the subject and uses up the code in one transaction (single use, also under concurrency).
   * `existing`: the subject already has an account, the code stays unused. `invalid` covers unknown, used and
   * expired codes alike.
   */
  register(subject: string, code: string): Promise<RegisterOutcome>;
}

/** Only the operator, not a reviewer, may set up invitations and see the overview (US-ACC-05). */
export const isOperator =
  (store: AccessStore) =>
  async (context: SignedInContext): Promise<boolean> =>
    (await store.roles(context.userId)).includes("operator");
