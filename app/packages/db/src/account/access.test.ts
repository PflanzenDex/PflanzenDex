import { createHash, randomUUID } from "node:crypto";
import { findSchemaViolations } from "../schema-check.ts";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  migrate,
  openFixturePool,
  openOwnerPool,
  withAccount,
  tenantsTables,
} from "../kernel/index.ts";
import { assignRole } from "../fixtures.ts";
import { AccessPostgres, admitAccount, registrationInvitationOnly } from "./index.ts";

// US-ACC-05 against a real PostgreSQL: invitation codes, the registration mode and the operator overview. The rights
// hold without the operations from `core`: a wrong application cannot get past the database.
let pool: Pool;
// Deliberate cross-tenant observation/cleanup of FORCE-d tables: needs the superuser, the suite owner is under row security (#294).
let admin: Pool;
let store: AccessPostgres;
const [operator, reviewer, keeper] = [randomUUID(), randomUUID(), randomUUID()];
const people = [operator, reviewer, keeper];
const subjects: string[] = [];
const subject = () => {
  const s = `acc05-${randomUUID()}`;
  subjects.push(s);
  return s;
};
const letters = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const newCode = () =>
  Array.from({ length: 24 }, () => letters[Math.floor(Math.random() * 32)]).join("");
const inOneDay = () => new Date(Date.now() + 86_400_000).toISOString();
const sha256 = (code: string) => createHash("sha256").update(code, "utf8").digest("hex");
const issue = async (code = newCode(), expiresAt = inOneDay()) => {
  await store.createInvitation(operator, { code, expiresAt });
  return code;
};
const accountsOf = async (s: string) =>
  (await admin.query("select count(*)::int as n from account where subject = $1", [s])).rows[0].n;

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  await migrate(pool);
  store = new AccessPostgres(pool);
  for (const id of people)
    await withAccount(pool, id, (c) => c.query("insert into account (id) values ($1)", [id]));
  await assignRole(pool, operator, "operator");
  await assignRole(pool, reviewer, "reviewer");
});
afterAll(async () => {
  await store.setInvitationOnly(operator, false);
  // The table owner has no delete rule (#1616): the fixture pool cleans up.
  await admin.query("delete from invitation where created_by = any($1)", [people]);
  await admin.query("delete from account where subject = any($1) or id = any($2)", [
    subjects,
    people,
  ]);
  await admin.end();
  await pool.end();
});

describe("US-ACC-05 · roles", () => {
  it("US-ACC-05 everyone reads only their own roles", async () => {
    expect(await store.roles(operator)).toEqual(["operator"]);
    expect(await store.roles(reviewer)).toEqual(["reviewer"]);
    expect(await store.roles(keeper)).toEqual([]);
  });
});

describe("US-ACC-05 · only the operator creates invitations (database enforced)", () => {
  it("US-ACC-05 the operator creates one; only the hash of the code is stored", async () => {
    const code = newCode();
    const created = await store.createInvitation(operator, { code, expiresAt: inOneDay() });
    const row = await pool.query<{ code_hash: Buffer; text: string }>(
      "select code_hash, i::text as text from invitation i where id = $1",
      [created.id],
    );
    expect(row.rows[0]?.code_hash.toString("hex")).toBe(sha256(code));
    expect(row.rows[0]?.text).not.toContain(code);
    expect(created.expiresAt).toMatch(/Z$/);
  });

  it.each([
    ["keeper", keeper],
    ["reviewer", reviewer],
  ])("US-ACC-05 %s cannot create one", async (_n, who) => {
    const before = (await pool.query("select count(*)::int as n from invitation")).rows[0].n;
    await expect(
      store.createInvitation(who, { code: newCode(), expiresAt: inOneDay() }),
    ).rejects.toThrow();
    expect((await pool.query("select count(*)::int as n from invitation")).rows[0].n).toBe(before);
  });

  it("US-ACC-05 the application role has no right on the tables themselves (not even the operator)", async () => {
    for (const table of ["invitation", "access_setting"]) {
      await expect(
        withAccount(pool, operator, (c) => c.query(`select * from ${table}`)),
      ).rejects.toThrow(/permission denied/);
      await expect(
        withAccount(pool, keeper, (c) => c.query(`delete from ${table}`)),
      ).rejects.toThrow(/permission denied/);
    }
  });

  it("US-ACC-05 the definer functions still read both tables under forced row security (#1616)", async () => {
    // A row hidden from the function would show as NULL here, not as the stored value.
    expect((await pool.query("select invitation_required() as r")).rows[0].r).toBe(false);
    expect((await store.overview(operator, 30)).invitationOnly).toBe(false);
  });

  it("US-ACC-05 refuses an expiry in the past or more than 31 days ahead", async () => {
    await expect(
      store.createInvitation(operator, {
        code: newCode(),
        expiresAt: new Date(Date.now() - 1000).toISOString(),
      }),
    ).rejects.toThrow();
    await expect(
      store.createInvitation(operator, {
        code: newCode(),
        expiresAt: new Date(Date.now() + 40 * 86_400_000).toISOString(),
      }),
    ).rejects.toThrow();
  });

  it("US-ACC-05 refuses a code that is not 24 characters of the code alphabet", async () => {
    await expect(
      store.createInvitation(operator, { code: "short", expiresAt: inOneDay() }),
    ).rejects.toThrow();
  });
});

describe("US-ACC-05 · row security binds the table owner too; the rules name the owner only (#1616)", () => {
  it("US-ACC-05 both tables force row security, also for their owner (#1616)", async () => {
    const r = await pool.query<{ name: string; rls: boolean; forced: boolean }>(
      `select c.relname as name, c.relrowsecurity as rls, c.relforcerowsecurity as forced
         from pg_class c where c.relname in ('invitation', 'access_setting') order by 1`,
    );
    expect(r.rows).toEqual([
      { name: "access_setting", rls: true, forced: true },
      { name: "invitation", rls: true, forced: true },
    ]);
  });

  it("US-ACC-05 the rules name the table owner only and cover the statements the functions need (#1616)", async () => {
    const r = await pool.query<{ table: string; cmd: string; owner_only: boolean }>(
      `select tablename as "table", cmd, roles = array[current_user::name] as owner_only
         from pg_policies where tablename in ('invitation', 'access_setting') order by 1, 2`,
    );
    expect(r.rows).toEqual([
      { table: "access_setting", cmd: "SELECT", owner_only: true },
      { table: "access_setting", cmd: "UPDATE", owner_only: true },
      { table: "invitation", cmd: "INSERT", owner_only: true },
      { table: "invitation", cmd: "SELECT", owner_only: true },
      { table: "invitation", cmd: "UPDATE", owner_only: true },
    ]);
  });

  it("US-ACC-05 an application role that holds a grant still sees no row of either table (#1616)", async () => {
    await issue();
    const client = await pool.connect();
    try {
      await client.query("begin");
      await client.query("grant select on invitation, access_setting to pflanzendex_app");
      await client.query("set local role pflanzendex_app");
      const seen = await client.query<{ invitations: number; settings: number }>(
        `select (select count(*) from invitation)::int as invitations,
                (select count(*) from access_setting)::int as settings`,
      );
      expect(seen.rows[0]).toEqual({ invitations: 0, settings: 0 });
    } finally {
      await client.query("rollback");
      client.release();
    }
    expect(
      (await pool.query("select count(*)::int as n from invitation")).rows[0].n,
    ).toBeGreaterThan(0);
  });

  it("US-ACC-05 nothing deletes an invitation or the mode row, not even the table owner (#1616)", async () => {
    const created = await store.createInvitation(operator, {
      code: newCode(),
      expiresAt: inOneDay(),
    });
    // Inside a transaction that is rolled back: a red run must not remove the shared mode row.
    const client = await pool.connect();
    try {
      await client.query("begin");
      expect(
        (await client.query("delete from invitation where id = $1", [created.id])).rowCount,
      ).toBe(0);
      expect((await client.query("delete from access_setting")).rowCount).toBe(0);
      expect(
        (await client.query("select 1 from invitation where id = $1", [created.id])).rowCount,
      ).toBe(1);
    } finally {
      await client.query("rollback");
      client.release();
    }
  });
});

describe("US-ACC-05 · registration uses up a code exactly once", () => {
  it("US-ACC-05 a valid code creates the account and is used up", async () => {
    const code = await issue();
    const s = subject();
    expect(await store.register(s, code)).toBe("registered");
    expect(await accountsOf(s)).toBe(1);
    const other = subject();
    expect(await store.register(other, code)).toBe("invalid");
    expect(await accountsOf(other)).toBe(0);
  });

  it("US-ACC-05 an unknown code is invalid and creates no account", async () => {
    const s = subject();
    expect(await store.register(s, newCode())).toBe("invalid");
    expect(await accountsOf(s)).toBe(0);
  });

  it("US-ACC-05 an expired code is invalid, and says nothing different from an unknown one", async () => {
    const code = newCode();
    await pool.query(
      `insert into invitation (code_hash, created_by, created_at, expires_at)
       values (sha256(convert_to($1, 'UTF8')), $2, now() - interval '2 days', now() - interval '1 day')`,
      [code, operator],
    );
    const s = subject();
    expect(await store.register(s, code)).toBe("invalid");
    expect(await accountsOf(s)).toBe(0);
  });

  it("US-ACC-05 a code that expires at the moment of redeeming does not work", async () => {
    const code = newCode();
    await pool.query(
      `insert into invitation (code_hash, created_by, created_at, expires_at)
       values (sha256(convert_to($1, 'UTF8')), $2, now() - interval '1 second', now())`,
      [code, operator],
    );
    expect(await store.register(subject(), code)).toBe("invalid");
  });

  it("US-ACC-05 twenty concurrent registrations with one code: exactly one account, the code used once", async () => {
    const code = await issue();
    const names = Array.from({ length: 20 }, subject);
    const outcomes = await Promise.all(names.map((s) => store.register(s, code)));
    expect(outcomes.filter((o) => o === "registered")).toHaveLength(1);
    expect(outcomes.filter((o) => o === "invalid")).toHaveLength(19);
    const created = (
      await admin.query("select count(*)::int as n from account where subject = any($1)", [names])
    ).rows[0].n;
    expect(created).toBe(1);
  });

  it("US-ACC-05 an existing account keeps the code unused", async () => {
    const code = await issue();
    const old = subject();
    expect(await store.register(old, await issue())).toBe("registered");
    expect(await store.register(old, code)).toBe("existing");
    expect(await store.register(subject(), code)).toBe("registered");
  });

  it("US-ACC-05 two concurrent first registrations of one subject with two codes use up at most one code", async () => {
    const [a, b] = [await issue(), await issue()];
    const s = subject();
    const outcomes = await Promise.all([store.register(s, a), store.register(s, b)]);
    expect(await accountsOf(s)).toBe(1);
    expect(outcomes.filter((o) => o === "registered")).toHaveLength(1);
    const unused = (
      await pool.query(
        "select count(*)::int as n from invitation where created_by = $1 and redeemed_at is null and code_hash = any($2)",
        [operator, [Buffer.from(sha256(a), "hex"), Buffer.from(sha256(b), "hex")]],
      )
    ).rows[0].n;
    expect(unused).toBe(1);
  });

  it("US-ACC-05 refuses an empty subject and rolls back on a database error", async () => {
    const code = await issue();
    await expect(store.register("  ", code)).rejects.toThrow("Subject missing");
    await expect(store.register("bad\u0000subject", code)).rejects.toThrow();
    expect(await store.register(subject(), code)).toBe("registered");
  });

  it("US-ACC-05 the code cannot be redeemed through the database without a verified subject", async () => {
    const code = await issue();
    await expect(
      withAccount(pool, keeper, (c) => c.query("select redeem_invitation($1)", [code])),
    ).rejects.toThrow();
    expect(await store.register(subject(), code)).toBe("registered");
  });
});

describe("US-ACC-05 · registration mode", () => {
  it("US-ACC-05 is off by default; only the operator switches it", async () => {
    expect(await admitAccount(pool, subject())).toEqual(expect.any(String));
    await expect(store.setInvitationOnly(keeper, true)).rejects.toThrow();
    await expect(store.setInvitationOnly(reviewer, true)).rejects.toThrow();
    expect((await store.overview(operator, 30)).invitationOnly).toBe(false);
  });

  it("US-ACC-05 switched on: known subjects sign in, new ones are not admitted and nothing is created", async () => {
    const known = await admitAccount(pool, subject());
    await store.setInvitationOnly(operator, true);
    try {
      expect(await admitAccount(pool, subjects[subjects.length - 1] as string)).toBe(known);
      const fresh = subject();
      expect(await admitAccount(pool, fresh)).toBeNull();
      expect(await accountsOf(fresh)).toBe(0);
      expect((await store.overview(operator, 30)).invitationOnly).toBe(true);
      expect(await store.register(fresh, await issue())).toBe("registered");
      expect(await admitAccount(pool, fresh)).toEqual(expect.any(String));
    } finally {
      await store.setInvitationOnly(operator, false);
    }
  });

  it("US-ACC-05 the mode can be forced for a request (tests of the API)", async () => {
    expect(await admitAccount(pool, subject(), { invitationOnly: true })).toBeNull();
  });

  it("US-ACC-05 the public mode route reads the stored mode with no signed-in subject (issue 2765)", async () => {
    expect(await registrationInvitationOnly(pool)).toBe(false);
    await store.setInvitationOnly(operator, true);
    try {
      expect(await registrationInvitationOnly(pool)).toBe(true);
    } finally {
      await store.setInvitationOnly(operator, false);
    }
    expect(await registrationInvitationOnly(pool)).toBe(false);
  });
});

describe("US-ACC-05 · operator overview: counts, no content", () => {
  it("US-ACC-05 counts accounts and active accounts", async () => {
    const before = await store.overview(operator, 30);
    const s = subject();
    await store.register(s, await issue());
    const id = (await admin.query<{ id: string }>("select id from account where subject = $1", [s]))
      .rows[0]?.id as string;
    await withAccount(pool, id, (c) =>
      c.query(
        "insert into account_data (account_id, email, last_active_at) values ($1, 'a@example.test', now())",
        [id],
      ),
    );
    const after = await store.overview(operator, 30);
    expect(after.accounts).toBe(before.accounts + 1);
    expect(after.activeAccounts).toBe(before.activeAccounts + 1);
    await admin.query(
      "update account_data set last_active_at = now() - interval '31 days' where account_id = $1",
      [id],
    );
    expect((await store.overview(operator, 30)).activeAccounts).toBe(before.activeAccounts);
  });

  it("US-ACC-05 lists the invitations with their state, never a code", async () => {
    const open = await issue();
    const used = await issue();
    await store.register(subject(), used);
    const list = (await store.overview(operator, 30)).invitations;
    expect(list.filter((i) => i.status === "redeemed").length).toBeGreaterThanOrEqual(1);
    expect(list.filter((i) => i.status === "open").length).toBeGreaterThanOrEqual(1);
    const text = JSON.stringify(list);
    expect(text).not.toContain(open);
    expect(text).not.toContain(used);
    expect(text).not.toContain(sha256(open));
  });

  it.each([
    ["keeper", keeper],
    ["reviewer", reviewer],
  ])("US-ACC-05 %s cannot read the overview", async (_n, who) => {
    await expect(store.overview(who, 30)).rejects.toThrow();
  });

  it("US-ACC-05 the operator role reaches no content of other accounts (P-05)", async () => {
    await withAccount(pool, keeper, (c) =>
      c.query("insert into account_data (account_id, email) values ($1, 'keeper@example.test')", [
        keeper,
      ]),
    );
    // Every table with an account id, except the review cases and their decision log that reviewers read by design
    // (US-BES-10, DM-BES-10); an operator is a reviewer too.
    const tables = (await tenantsTables(pool)).filter(
      (t) => !["account", "review_case", "review_decision"].includes(t.name),
    );
    expect(tables.map((t) => t.name)).toContain("account_data");
    const foreignRows = await withAccount(pool, operator, async (c) => {
      let n = 0;
      for (const t of tables)
        n +=
          (await c.query(`select 1 from "${t.name}" where "${t.id}" <> $1`, [operator])).rowCount ??
          0;
      return n;
    });
    expect(foreignRows).toBe(0);
  });

  it("US-ACC-05 no row rule anywhere is opened by the operator role", async () => {
    const rules = await pool.query(
      `select polrelid::regclass::text as tbl from pg_policy
        where coalesce(pg_get_expr(polqual, polrelid), '') || coalesce(pg_get_expr(polwithcheck, polrelid), '') like '%is_operator%'`,
    );
    expect(rules.rows).toEqual([]);
  });
});

describe("US-ACC-05 · monthly operating cost (database enforced)", () => {
  const clear = () =>
    pool.query("update operator_cost set amount_cents = null, currency = null, month = null");
  const thisMonth = () => new Date().toISOString().slice(0, 7);

  it("US-ACC-05 without a figure the operator reads null; a figure is stored and replaced", async () => {
    await clear();
    expect(await store.operatorCost(operator)).toBeNull();
    await store.setOperatorCost(operator, { amountCents: 4999, currency: "EUR", month: "2026-09" });
    expect(await store.operatorCost(operator)).toEqual({
      amountCents: 4999,
      currency: "EUR",
      month: "2026-09",
    });
    await store.setOperatorCost(operator, {
      amountCents: 100,
      currency: "CHF",
      month: thisMonth(),
    });
    expect(await store.operatorCost(operator)).toEqual({
      amountCents: 100,
      currency: "CHF",
      month: thisMonth(),
    });
    expect((await pool.query("select count(*)::int as n from operator_cost")).rows[0].n).toBe(1);
  });

  it.each([["keeper"], ["reviewer"]])(
    "US-ACC-05 a %s can neither read nor enter the figure; nothing changes",
    async (who) => {
      const id = who === "keeper" ? keeper : reviewer;
      await store.setOperatorCost(operator, {
        amountCents: 777,
        currency: "EUR",
        month: "2026-08",
      });
      await expect(store.operatorCost(id)).rejects.toThrow(/Only the operator/);
      await expect(
        store.setOperatorCost(id, { amountCents: 1, currency: "EUR", month: "2026-08" }),
      ).rejects.toThrow(/Only the operator/);
      expect((await store.operatorCost(operator))?.amountCents).toBe(777);
    },
  );

  it("US-ACC-05 the database refuses a future month, a bad currency and an amount out of range", async () => {
    const next = new Date();
    next.setUTCDate(1);
    next.setUTCMonth(next.getUTCMonth() + 1);
    const month = next.toISOString().slice(0, 7);
    await expect(
      store.setOperatorCost(operator, { amountCents: 1, currency: "EUR", month }),
    ).rejects.toThrow(/future/);
    await expect(
      store.setOperatorCost(operator, { amountCents: 1, currency: "eur", month: "2026-01" }),
    ).rejects.toThrow(/operator_cost_currency_check/);
    await expect(
      store.setOperatorCost(operator, {
        amountCents: 100_000_001,
        currency: "EUR",
        month: "2026-01",
      }),
    ).rejects.toThrow(/operator_cost_amount_cents_check/);
  });

  it("US-ACC-05 the application role has no right on the table; row security is on without a policy", async () => {
    await expect(
      withAccount(pool, operator, (c) => c.query("select * from operator_cost")),
    ).rejects.toThrow(/permission denied/);
    const r = await pool.query<{ rls: boolean; rules: number }>(
      `select c.relrowsecurity as rls,
              (select count(*)::int from pg_policy p where p.polrelid = c.oid) as rules
         from pg_class c where c.relname = 'operator_cost'`,
    );
    expect(r.rows).toEqual([{ rls: true, rules: 0 }]);
    await clear();
  });
});

describe("US-ACC-05 · schema rules", () => {
  it("US-ACC-05 the new tables break no tenant or module rule", async () => {
    expect(await findSchemaViolations(pool)).toEqual([]);
  });
});

// Withdrawing, restoring, paging and the cost clear (Q-162, issues 1613 and 2066) against the database.
const hashOf = (code: string) => createHash("sha256").update(code, "utf8").digest();
const idOf = async (code: string) =>
  (
    await admin.query<{ id: string }>("select id from invitation where code_hash = $1", [
      hashOf(code),
    ])
  ).rows[0]?.id as string;
const thisMonth = () => new Date().toISOString().slice(0, 7);

describe("US-ACC-05 · the operator withdraws and restores an invitation (database enforced)", () => {
  it("US-ACC-05 the operator withdraws an open code; a withdrawn code registers nobody", async () => {
    const code = await issue();
    expect(await store.withdrawInvitation(operator, await idOf(code))).toBe("withdrawn");
    expect(await store.register(subject(), code)).toBe("invalid");
  });

  it("US-ACC-05 a withdrawn code is not used up: restoring it lets it register", async () => {
    const code = await issue();
    const id = await idOf(code);
    await store.withdrawInvitation(operator, id);
    expect(await store.restoreInvitation(operator, id, 8)).toBe("restored");
    expect(await store.register(subject(), code)).toBe("registered");
  });

  it("US-ACC-05 a code withdrawn twice, a redeemed code and an expired code answer not_open; an unknown id not_found", async () => {
    const withdrawn = await issue();
    const redeemed = await issue();
    const expired = await issue();
    await store.withdrawInvitation(operator, await idOf(withdrawn));
    expect(await store.withdrawInvitation(operator, await idOf(withdrawn))).toBe("not_open");
    await store.register(subject(), redeemed);
    expect(await store.withdrawInvitation(operator, await idOf(redeemed))).toBe("not_open");
    await admin.query(
      "update invitation set created_at = now() - interval '2 days', expires_at = now() - interval '1 day' where id = $1",
      [await idOf(expired)],
    );
    expect(await store.withdrawInvitation(operator, await idOf(expired))).toBe("not_open");
    expect(await store.withdrawInvitation(operator, randomUUID())).toBe("not_found");
  });

  it("US-ACC-05 only the operator withdraws or restores: the database refuses a reviewer", async () => {
    const id = await idOf(await issue());
    await expect(store.withdrawInvitation(reviewer, id)).rejects.toThrow(/Only the operator/);
    await expect(store.restoreInvitation(reviewer, id, 8)).rejects.toThrow(/Only the operator/);
  });

  it("US-ACC-05 the undo window is measured on the database clock: 8 seconds back, 9 seconds too late", async () => {
    const code = await issue();
    const id = await idOf(code);
    await store.withdrawInvitation(operator, id);
    await admin.query(
      "update invitation set withdrawn_at = now() - interval '9 seconds' where id = $1",
      [id],
    );
    expect(await store.restoreInvitation(operator, id, 8)).toBe("too_late");
    expect(await store.register(subject(), code)).toBe("invalid");
    expect(await store.restoreInvitation(operator, id, 10)).toBe("restored");
  });

  it("US-ACC-05 restoring an invitation that was not withdrawn answers not_withdrawn", async () => {
    const id = await idOf(await issue());
    expect(await store.restoreInvitation(operator, id, 8)).toBe("not_withdrawn");
  });

  it("US-ACC-05 the database refuses to withdraw a redeemed code (check constraint, whatever the caller)", async () => {
    const code = await issue();
    await store.register(subject(), code);
    await expect(
      admin.query("update invitation set withdrawn_at = now() where code_hash = $1", [
        hashOf(code),
      ]),
    ).rejects.toThrow(/invitation_withdrawn_check/);
  });
});

describe("US-ACC-05 · the operator pages through the invitations (database enforced, issue 1613)", () => {
  it("US-ACC-05 a page holds the rows asked for, newest first, with the total; the state of a withdrawn code shows", async () => {
    const codes = [await issue(), await issue(), await issue()];
    await store.withdrawInvitation(operator, await idOf(codes[0] as string));
    const page = await store.invitationsPage(operator, { offset: 0, limit: 2 });
    expect(page.invitations).toHaveLength(2);
    expect(page.total).toBeGreaterThanOrEqual(3);
    const createdAt = page.invitations.map((i) => Date.parse(i.createdAt));
    expect(createdAt[0]).toBeGreaterThanOrEqual(createdAt[1] as number);
    const firstId = await idOf(codes[0] as string);
    const all = await store.invitationsPage(operator, { offset: 0, limit: 100 });
    const shown = all.invitations.find((i) => i.id === firstId);
    expect(shown?.status).toBe("withdrawn");
    expect(shown?.withdrawnAt).not.toBeNull();
  });

  it("US-ACC-05 the database refuses a page above 100, a negative offset and a reviewer", async () => {
    await expect(store.invitationsPage(operator, { offset: 0, limit: 101 })).rejects.toThrow();
    await expect(store.invitationsPage(operator, { offset: -1, limit: 10 })).rejects.toThrow();
    await expect(store.invitationsPage(reviewer, { offset: 0, limit: 10 })).rejects.toThrow(
      /Only the operator/,
    );
  });

  it("US-ACC-05 the overview carries at most the first page and the total of all invitations", async () => {
    const overview = await store.overview(operator, 30);
    expect(overview.invitations.length).toBeLessThanOrEqual(20);
    const count = await admin.query<{ n: number }>("select count(*)::int as n from invitation");
    expect(overview.invitationTotal).toBeLessThanOrEqual(count.rows[0]?.n ?? 0);
    expect(overview.invitationTotal).toBeGreaterThan(0);
  });
});

describe("US-ACC-05 · the operator removes the monthly cost and puts it back (database enforced, issue 2066)", () => {
  it("US-ACC-05 the removed figure comes back; the cost reads null; the undo puts the figure back", async () => {
    const figure = { amountCents: 4999, currency: "EUR", month: thisMonth() };
    await store.setOperatorCost(operator, figure);
    expect(await store.clearOperatorCost(operator)).toEqual(figure);
    expect(await store.operatorCost(operator)).toBeNull();
    expect(await store.clearOperatorCost(operator)).toBeNull();
    await store.setOperatorCost(operator, figure);
    expect(await store.operatorCost(operator)).toEqual(figure);
  });

  it("US-ACC-05 only the operator clears the cost: the database refuses a reviewer and the figure stays", async () => {
    const figure = { amountCents: 1200, currency: "EUR", month: thisMonth() };
    await store.setOperatorCost(operator, figure);
    await expect(store.clearOperatorCost(reviewer)).rejects.toThrow(/Only the operator/);
    expect(await store.operatorCost(operator)).toEqual(figure);
    await store.clearOperatorCost(operator);
  });
});
