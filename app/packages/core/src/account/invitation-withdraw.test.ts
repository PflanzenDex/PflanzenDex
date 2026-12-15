import { beforeEach, describe, expect, it } from "vitest";
import { ERROR_TEXTS, execute, type Operation } from "../kernel";
import { InMemoryIdempotencyStore } from "../kernel/test-helpers";
import {
  INVITATION_UNDO_SECONDS,
  invitationRestore,
  invitationWithdraw,
  operatorInvitations,
  registerWithInvitation,
} from "./index";
import { InMemoryAccess } from "./test-helpers";

const NOW = new Date("2026-10-04T10:00:00.000Z");
const SECOND = 1000;
const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000";
/** A code in the code alphabet, 24 characters as the store normalizes them. */
const codeOf = (i: number) => `${"A".repeat(20)}${String(i).padStart(4, "0")}`;
const CODE = codeOf(1);
let access: InMemoryAccess;
let idem: InMemoryIdempotencyStore;
let counter = 0;
let clockMs = NOW.getTime();

const call = <E, A>(op: Operation<E, A>, input: unknown, userId: string | null = "olga") =>
  execute(
    op,
    { idempotency: idem },
    { context: { userId }, input, idempotencyKey: `k${++counter}` },
  );
const withdraw = (id: string, userId?: string | null) =>
  call(invitationWithdraw({ access }), { id }, userId);
const restore = (id: string, userId?: string | null) =>
  call(invitationRestore({ access }), { id }, userId);
const page = (input: unknown, userId = "olga") => operatorInvitations({ access }, userId, input);
const register = (subject: string, code: string) =>
  registerWithInvitation({ access })({ subject, code });

/** One open invitation, written through the store (creating codes is tested in invitation.test.ts). */
const openInvitation = async (code = CODE) => {
  const saved = await access.createInvitation("olga", {
    code,
    expiresAt: new Date(clockMs + 7 * 24 * 3600 * SECOND).toISOString(),
  });
  return saved.id;
};
const advance = (ms: number) => {
  clockMs += ms;
};

beforeEach(() => {
  clockMs = NOW.getTime();
  access = new InMemoryAccess({ olga: ["operator"], rita: ["reviewer"], kai: [] });
  access.clock = () => clockMs;
  idem = new InMemoryIdempotencyStore();
});

describe("US-ACC-05 · the operator withdraws an open invitation code (Q-162)", () => {
  it("US-ACC-05 the operator withdraws an open code; the page then shows it as withdrawn", async () => {
    const id = await openInvitation();
    const r = await withdraw(id);
    expect(r.ok && r.value).toEqual({ id, status: "withdrawn" });
    const listed = await page({});
    expect(listed.ok && listed.value.invitations[0]?.status).toBe("withdrawn");
  });

  it("US-ACC-05 a withdrawn code is refused at registration like an unknown one (same code and text)", async () => {
    const id = await openInvitation();
    await withdraw(id);
    const withdrawn = await register("sub-1", CODE);
    const unknown = await register("sub-2", codeOf(999));
    expect(!withdrawn.ok && withdrawn.error.code).toBe("invitation.invalid");
    expect(!unknown.ok && unknown.error.code).toBe("invitation.invalid");
    expect(!withdrawn.ok && ERROR_TEXTS[withdrawn.error.code]).toBe(
      !unknown.ok && ERROR_TEXTS[unknown.error.code],
    );
    expect(access.registered).toEqual([]);
  });

  it("US-ACC-05 a redeemed code cannot be withdrawn (invitation.not_open)", async () => {
    const id = await openInvitation();
    const stored = access.invitations.find((i) => i.id === id);
    expect(stored).toBeDefined();
    if (stored) stored.redeemed = true;
    const r = await withdraw(id);
    expect(!r.ok && r.error.code).toBe("invitation.not_open");
  });

  it("US-ACC-05 an expired code cannot be withdrawn (invitation.not_open)", async () => {
    const id = await openInvitation();
    access.expire(CODE);
    const r = await withdraw(id);
    expect(!r.ok && r.error.code).toBe("invitation.not_open");
  });

  it("US-ACC-05 a code that is already withdrawn cannot be withdrawn twice (invitation.not_open)", async () => {
    const id = await openInvitation();
    expect((await withdraw(id)).ok).toBe(true);
    const again = await withdraw(id);
    expect(!again.ok && again.error.code).toBe("invitation.not_open");
  });

  it("US-ACC-05 an unknown invitation answers invitation.not_found", async () => {
    const r = await withdraw(UNKNOWN_ID);
    expect(!r.ok && r.error.code).toBe("invitation.not_found");
  });

  it.each([["kai"], ["rita"]])(
    "US-ACC-05 %s (no operator) gets access.denied and the code stays open",
    async (who) => {
      const id = await openInvitation();
      const r = await withdraw(id, who);
      expect(!r.ok && r.error.code).toBe("access.denied");
      expect(access.invitations[0]?.withdrawnAt).toBeNull();
    },
  );
});

describe("US-ACC-05 · a withdrawal is taken back within the undo time", () => {
  it("US-ACC-05 the undo window is 8 seconds, the time the screen offers", () => {
    expect(INVITATION_UNDO_SECONDS).toBe(8);
  });

  it("US-ACC-05 the operator takes the withdrawal back within 8 seconds; the code works again", async () => {
    const id = await openInvitation();
    await withdraw(id);
    advance(INVITATION_UNDO_SECONDS * SECOND);
    const r = await restore(id);
    expect(r.ok && r.value).toEqual({ id, status: "open" });
    expect((await register("sub-1", CODE)).ok).toBe(true);
  });

  it("US-ACC-05 after the undo time the withdrawal stays (invitation.undo_expired)", async () => {
    const id = await openInvitation();
    await withdraw(id);
    advance((INVITATION_UNDO_SECONDS + 1) * SECOND);
    const r = await restore(id);
    expect(!r.ok && r.error.code).toBe("invitation.undo_expired");
    expect(access.invitations[0]?.withdrawnAt).not.toBeNull();
  });

  it("US-ACC-05 restoring a code that was never withdrawn answers invitation.not_withdrawn", async () => {
    const id = await openInvitation();
    const r = await restore(id);
    expect(!r.ok && r.error.code).toBe("invitation.not_withdrawn");
  });

  it("US-ACC-05 a code that ran out while withdrawn cannot be restored (invitation.not_open)", async () => {
    const id = await openInvitation();
    await withdraw(id);
    access.expire(CODE);
    const r = await restore(id);
    expect(!r.ok && r.error.code).toBe("invitation.not_open");
  });

  it("US-ACC-05 restoring an unknown invitation answers invitation.not_found", async () => {
    const r = await restore(UNKNOWN_ID);
    expect(!r.ok && r.error.code).toBe("invitation.not_found");
  });

  it("US-ACC-05 a keeper may not restore an invitation (access.denied)", async () => {
    const id = await openInvitation();
    await withdraw(id);
    const r = await restore(id, "kai");
    expect(!r.ok && r.error.code).toBe("access.denied");
    expect(access.invitations[0]?.withdrawnAt).not.toBeNull();
  });
});

describe("US-ACC-05 · the operator pages through all invitations (issue 1613)", () => {
  it("US-ACC-05 the page holds 20 invitations by default, newest first, with the total", async () => {
    for (let i = 0; i < 25; i += 1) await openInvitation(codeOf(i));
    const r = await page({});
    expect(r.ok && r.value.invitations).toHaveLength(20);
    expect(r.ok && r.value.total).toBe(25);
    expect(r.ok && [r.value.offset, r.value.limit]).toEqual([0, 20]);
  });

  it("US-ACC-05 the pages cover every invitation without a cap at 100", async () => {
    for (let i = 0; i < 130; i += 1) await openInvitation(codeOf(i));
    const seen: string[] = [];
    for (let offset = 0; offset < 130; offset += 100) {
      const r = await page({ offset, limit: 100 });
      if (!r.ok) throw new Error(r.error.code);
      seen.push(...r.value.invitations.map((i) => i.id));
      expect(r.value.total).toBe(130);
    }
    expect(new Set(seen).size).toBe(130);
    expect(seen[0]).toBe(access.invitations[129]?.id);
  });

  it("US-ACC-05 a page of more than 100 is refused with input.invalid", async () => {
    const r = await page({ limit: 101 });
    expect(!r.ok && r.error.code).toBe("input.invalid");
  });

  it("US-ACC-05 a negative offset is refused with input.invalid", async () => {
    const r = await page({ offset: -1 });
    expect(!r.ok && r.error.code).toBe("input.invalid");
  });

  it.each([["kai"], ["rita"]])(
    "US-ACC-05 %s may not page the invitations (access.denied)",
    async (who) => {
      await openInvitation();
      const r = await page({}, who);
      expect(!r.ok && r.error.code).toBe("access.denied");
    },
  );
});
