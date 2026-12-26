import type { Pool } from "pg";
import {
  beginAsApplicationRole,
  inTransaction,
  poolLimits,
  settleTransaction,
} from "../kernel/index.ts";

/**
 * Own path for registration and sign-in (US-ACC-01): finds the account for the verified subject of the
 * sign-in service or creates it. Only the API process calls this, with the `sub` of a verified token.
 * The row rules `sign_in_*` allow only the row of this subject here (migration 0003), no BYPASSRLS.
 */
export async function findOrCreateAccount(pool: Pool, subject: string): Promise<string> {
  if (subject.trim() === "") throw new Error("Subject missing");
  return inTransaction(
    pool,
    (client) => beginAsApplicationRole(client, poolLimits(pool), [["app.subject", subject]]),
    async (client) => {
      // Concurrent first sign-ins: the unique index on `subject` decides, `do nothing` reports no error.
      await client.query(
        "insert into account (subject) values ($1) on conflict (subject) do nothing",
        [subject],
      );
      const r = await client.query<{ id: string }>("select id from account where subject = $1", [
        subject,
      ]);
      const id = r.rows[0]?.id;
      if (!id) throw new Error("Account could not be created");
      return id;
    },
  );
}

async function lookUp(
  pool: Pool,
  subject: string,
  override: { invitationOnly?: boolean } | undefined,
): Promise<{ id: string | null; required: boolean }> {
  return settleTransaction(
    pool,
    (client) => beginAsApplicationRole(client, poolLimits(pool), [["app.subject", subject]]),
    async (client) => {
      const known = await client.query<{ id: string }>(
        "select id from account where subject = $1",
        [subject],
      );
      const mode = await client.query<{ required: boolean }>(
        "select invitation_required() as required",
      );
      return {
        commit: false, // only reads: nothing to keep
        value: {
          id: known.rows[0]?.id ?? null,
          required: override?.invitationOnly ?? mode.rows[0]?.required === true,
        },
      };
    },
  );
}

/**
 * Sign-in of a verified subject under the registration mode (US-ACC-05): a known subject always gets its account; an
 * unknown one gets one only while registration is open. `null` means "invitation code needed" and creates nothing.
 * `override` forces the mode for one call (tests of the API); without it the setting of the operator decides.
 */
export async function admitAccount(
  pool: Pool,
  subject: string,
  override?: { invitationOnly?: boolean },
): Promise<string | null> {
  if (subject.trim() === "") throw new Error("Subject missing");
  const { id, required } = await lookUp(pool, subject, override);
  if (id) return id;
  return required ? null : findOrCreateAccount(pool, subject);
}

/**
 * The registration mode as the database stores it (US-ACC-05, issue 2765), read by the public route `GET /registration/mode`
 * for the sign-up page. No signed-in subject is needed: `invitation_required()` is a definer function, like the one
 * `admitAccount` asks. Only reads; nothing is kept.
 */
export async function registrationInvitationOnly(pool: Pool): Promise<boolean> {
  return settleTransaction(
    pool,
    (client) => beginAsApplicationRole(client, poolLimits(pool), []),
    async (client) => {
      const mode = await client.query<{ required: boolean }>(
        "select invitation_required() as required",
      );
      return { commit: false, value: mode.rows[0]?.required === true };
    },
  );
}

/**
 * The account an operator batch acts as (#991): found or created by its subject, then given the `operator` role.
 * The role is the operator's job and runs on the owner connection (the application role may not write `account_role`);
 * the account cannot sign in, because no identity provider knows its subject. Idempotent.
 */
export async function ensureOperatorAccount(pool: Pool, subject: string): Promise<string> {
  const id = await findOrCreateAccount(pool, subject);
  await pool.query(
    "insert into account_role (account, role) values ($1, 'operator') on conflict do nothing",
    [id],
  );
  return id;
}
