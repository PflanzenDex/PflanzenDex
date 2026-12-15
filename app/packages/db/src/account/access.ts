import type { Pool } from "pg";
import {
  beginAsApplicationRole,
  poolLimits,
  settleTransaction,
  withAccount,
  type Settled,
} from "../kernel/index.ts";
import {
  costFigure,
  INSTANT,
  invitationPage,
  invitationTotal,
  type CostRow,
  type InvitationRecord,
  type OperatorCostFigure,
} from "./access-queries.ts";

// Same shapes as the interface AccessStore in `core` (structurally equal; `db` does not import `core`).
type Role = "operator" | "reviewer";
interface AccessCounts {
  readonly accounts: number;
  readonly activeAccounts: number;
  readonly invitationOnly: boolean;
  readonly invitations: readonly InvitationRecord[];
  readonly invitationTotal: number;
}

/** The first page of the operator overview; the rest is paged (issue 1613). */
const OVERVIEW_PAGE = 20;

/**
 * Adapter for access control (US-ACC-05). The operator functions run under the account of the caller and check the
 * operator role in the database (P-04); the tables themselves are closed to the application role.
 */
export class AccessPostgres {
  constructor(private readonly pool: Pool) {}

  async roles(userId: string): Promise<readonly Role[]> {
    const r = await withAccount(this.pool, userId, (c) =>
      c.query<{ role: Role }>("select roles_of_account() as role"),
    );
    return r.rows.map((z) => z.role);
  }

  async createInvitation(userId: string, v: { code: string; expiresAt: string }) {
    const r = await withAccount(this.pool, userId, (c) =>
      c.query<{ id: string; expiresAt: string }>(
        `select id, ${INSTANT("expires_at")} as "expiresAt" from create_invitation($1, $2)`,
        [v.code, v.expiresAt],
      ),
    );
    return r.rows[0] as { id: string; expiresAt: string };
  }

  async setInvitationOnly(userId: string, on: boolean): Promise<void> {
    await withAccount(this.pool, userId, (c) => c.query("select set_invitation_only($1)", [on]));
  }

  async overview(userId: string, activeWindowDays: number): Promise<AccessCounts> {
    return withAccount(this.pool, userId, async (c) => {
      const counts = await c.query<{
        accounts: number;
        active: number;
        invitationOnly: boolean;
      }>(
        `select accounts, active_accounts as active, invitation_only as "invitationOnly"
           from operator_overview($1)`,
        [activeWindowDays],
      );
      const row = counts.rows[0] as { accounts: number; active: number; invitationOnly: boolean };
      return {
        accounts: row.accounts,
        activeAccounts: row.active,
        invitationOnly: row.invitationOnly,
        invitations: await invitationPage(c, 0, OVERVIEW_PAGE),
        invitationTotal: await invitationTotal(c),
      };
    });
  }

  /** One page of the invitations, newest first; the bounds are checked by core and again by the database. */
  async invitationsPage(userId: string, page: { readonly offset: number; readonly limit: number }) {
    return withAccount(this.pool, userId, async (c) => ({
      invitations: await invitationPage(c, page.offset, page.limit),
      total: await invitationTotal(c),
    }));
  }

  /** Withdraws an open code (Q-162); the database answers withdrawn, not_found or not_open. */
  async withdrawInvitation(userId: string, id: string) {
    const r = await withAccount(this.pool, userId, (c) =>
      c.query<{ outcome: string }>("select withdraw_invitation($1) as outcome", [id]),
    );
    return r.rows[0]?.outcome as "withdrawn" | "not_found" | "not_open";
  }

  /** Takes a withdrawal back within `withinSeconds` of it (database clock, Q-162). */
  async restoreInvitation(userId: string, id: string, withinSeconds: number) {
    const r = await withAccount(this.pool, userId, (c) =>
      c.query<{ outcome: string }>("select restore_invitation($1, $2) as outcome", [
        id,
        withinSeconds,
      ]),
    );
    return r.rows[0]?.outcome as
      "restored" | "not_found" | "not_withdrawn" | "too_late" | "not_open";
  }

  /** The monthly cost figure (US-ACC-05, NFR-16), `null` while none was entered; the database checks the operator. */
  async operatorCost(userId: string): Promise<OperatorCostFigure | null> {
    const r = await withAccount(this.pool, userId, (c) =>
      c.query<CostRow>(
        `select amount_cents as "amountCents", currency, to_char(month, 'YYYY-MM') as month
           from operator_cost()`,
      ),
    );
    return costFigure(r.rows[0]);
  }

  async setOperatorCost(userId: string, f: OperatorCostFigure): Promise<void> {
    await withAccount(this.pool, userId, (c) =>
      c.query("select set_operator_cost($1, $2, $3)", [f.amountCents, f.currency, `${f.month}-01`]),
    );
  }

  /** Removes the figure and returns the removed one (`null` when none was entered); the database checks the operator. */
  async clearOperatorCost(userId: string): Promise<OperatorCostFigure | null> {
    const r = await withAccount(this.pool, userId, (c) =>
      c.query<CostRow>(
        `select amount_cents as "amountCents", currency, to_char(month, 'YYYY-MM') as month
           from clear_operator_cost()`,
      ),
    );
    return costFigure(r.rows[0]);
  }

  /**
   * One transaction on the registration path: account of the subject and used-up code stand or fall together. The
   * code is used up first (a conditional update, single use also under concurrency); if the subject got its account
   * from a concurrent request meanwhile, the whole transaction is rolled back and the code stays unused.
   */
  async register(subject: string, code: string): Promise<"registered" | "existing" | "invalid"> {
    if (subject.trim() === "") throw new Error("Subject missing");
    return settleTransaction(
      this.pool,
      (client) => beginAsApplicationRole(client, poolLimits(this.pool), [["app.subject", subject]]),
      async (client) => {
        const known = await client.query("select 1 from account where subject = $1", [subject]);
        if (known.rowCount) return finish("existing");
        const used = await client.query<{ ok: boolean }>("select redeem_invitation($1) as ok", [
          code,
        ]);
        if (!used.rows[0]?.ok) return finish("invalid");
        const created = await client.query(
          "insert into account (subject) values ($1) on conflict (subject) do nothing",
          [subject],
        );
        return finish(created.rowCount ? "registered" : "existing");
      },
    );
  }
}

/** Commits only a successful registration; every other outcome rolls back, so no code is lost by a failed attempt. */
function finish(outcome: "registered" | "existing" | "invalid"): Settled<typeof outcome> {
  return { commit: outcome === "registered", value: outcome };
}
