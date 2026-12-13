import { beforeEach, describe, expect, it } from "vitest";
import { execute } from "../../../../kernel/operation";
import { InMemoryIdempotencyStore } from "../../../../kernel/test-helpers";
import {
  friendAnswer,
  friendInvite,
  friendList,
  friendRequest,
  friendRequests,
  friendWithdraw,
} from "../../index";
import { fixedRandom, InMemoryFriends } from "../../test-helpers";

const anna = { userId: "anna" };
const ben = { userId: "ben" };
const NOW = new Date("2026-12-13T10:00:00.000Z");

let friends: InMemoryFriends;
let idem: InMemoryIdempotencyStore;
let counter = 0;
const deps = () => ({ idempotency: idem });

// Ben redeems a code of Anna: Ben has a sent request, Anna an incoming one. Returns Anna's code for a second try.
async function sent(seed = 1) {
  const code = await execute(
    friendInvite({ friends, random: fixedRandom(seed), now: () => NOW }),
    deps(),
    { context: anna, input: {}, idempotencyKey: `i${++counter}` },
  );
  if (!code.ok) throw new Error("no code");
  await execute(friendRequest({ friends }), deps(), {
    context: ben,
    input: { code: code.value.code },
    idempotencyKey: `r${++counter}`,
  });
  return code.value.code;
}
const sentId = async () => (await friendRequests({ friends }, "ben")).outgoing[0]?.id as string;
const withdraw = (requestId: unknown, context = ben) =>
  execute(friendWithdraw({ friends }), deps(), {
    context,
    input: { requestId },
    idempotencyKey: `w${++counter}`,
  });
const answer = (requestId: unknown, decision: "accept" | "decline", context = anna) =>
  execute(friendAnswer({ friends }), deps(), {
    context,
    input: { requestId, decision },
    idempotencyKey: `a${++counter}`,
  });
const errorOf = (r: { ok: boolean; error?: { code: string } }) => (r.ok ? null : r.error?.code);

beforeEach(() => {
  friends = new InMemoryFriends({ anna: "Anna", ben: "Ben" }, () => NOW);
  idem = new InMemoryIdempotencyStore();
});

describe("US-SOZ-02 withdraw a sent request", () => {
  it("US-SOZ-02 SR-1 the sender withdraws an open request and it leaves both sides at once", async () => {
    await sent();
    expect(await withdraw(await sentId())).toMatchObject({
      ok: true,
      value: { status: "withdrawn" },
    });
    expect(await friendRequests({ friends }, "ben")).toEqual({ incoming: [], outgoing: [] });
    expect(await friendRequests({ friends }, "anna")).toEqual({ incoming: [], outgoing: [] });
    expect(friends.rows).toEqual([]);
  });

  it("US-SOZ-02 SR-2 the receiver gets no trace: a withdrawn request is not_found when answered later", async () => {
    await sent();
    const incoming = (await friendRequests({ friends }, "anna")).incoming[0]?.id;
    await withdraw(await sentId());
    expect(await friendRequests({ friends }, "anna")).toEqual({ incoming: [], outgoing: [] });
    expect(errorOf(await answer(incoming, "accept"))).toBe("friend.request_not_found");
    expect((await friendList({ friends }, "anna")).friends).toEqual([]);
  });

  it("US-SOZ-02 SR-3 only the sender: the receiver, a stranger and an unknown id get not_found and write nothing", async () => {
    await sent();
    const incoming = (await friendRequests({ friends }, "anna")).incoming[0]?.id;
    const writes = friends.writes;
    expect(errorOf(await withdraw(incoming, anna))).toBe("friend.request_not_found");
    expect(errorOf(await withdraw(await sentId(), { userId: "cleo" }))).toBe(
      "friend.request_not_found",
    );
    expect(errorOf(await withdraw("00000000-0000-4000-8000-000000000099"))).toBe(
      "friend.request_not_found",
    );
    expect(friends.writes).toBe(writes);
    expect(friends.rows.every((r) => r.status === "requested")).toBe(true);
  });

  it("US-SOZ-02 SR-3 a malformed id is refused as bad input and writes nothing", async () => {
    await sent();
    const writes = friends.writes;
    expect(errorOf(await withdraw("nope"))).toBe("input.invalid");
    expect(friends.writes).toBe(writes);
  });

  it("US-SOZ-02 SR-4 a request the receiver accepted is not withdrawn: request_answered", async () => {
    await sent();
    const incoming = (await friendRequests({ friends }, "anna")).incoming[0]?.id;
    const id = await sentId();
    await answer(incoming, "accept");
    const writes = friends.writes;
    expect(errorOf(await withdraw(id))).toBe("friend.request_answered");
    expect(friends.writes).toBe(writes);
    expect((await friendList({ friends }, "ben")).friends).toMatchObject([{ name: "Anna" }]);
  });

  it("US-SOZ-02 SR-4 a request the receiver declined is not withdrawn and stays as not accepted", async () => {
    await sent();
    const incoming = (await friendRequests({ friends }, "anna")).incoming[0]?.id;
    const id = await sentId();
    await answer(incoming, "decline");
    const writes = friends.writes;
    expect(errorOf(await withdraw(id))).toBe("friend.request_answered");
    expect(friends.writes).toBe(writes);
    expect((await friendRequests({ friends }, "ben")).outgoing).toMatchObject([
      { status: "declined" },
    ]);
  });

  it("US-SOZ-02 SR-5 withdrawing twice: the second call is not_found and writes nothing", async () => {
    await sent();
    const id = await sentId();
    expect(await withdraw(id)).toMatchObject({ ok: true });
    const writes = friends.writes;
    expect(errorOf(await withdraw(id))).toBe("friend.request_not_found");
    expect(friends.writes).toBe(writes);
  });

  it("US-SOZ-02 SR-5 a repeat with the same Idempotency-Key gets the stored first answer", async () => {
    await sent();
    const id = await sentId();
    const first = await execute(friendWithdraw({ friends }), deps(), {
      context: ben,
      input: { requestId: id },
      idempotencyKey: "same-key",
    });
    const again = await execute(friendWithdraw({ friends }), deps(), {
      context: ben,
      input: { requestId: id },
      idempotencyKey: "same-key",
    });
    expect(first).toMatchObject({ ok: true, value: { status: "withdrawn" } });
    expect(again).toEqual(first);
  });

  it("US-SOZ-02 SR-6 the redeemed code stays used and a new code is not refused as already linked", async () => {
    const code = await sent();
    await withdraw(await sentId());
    const again = await execute(friendRequest({ friends }), deps(), {
      context: ben,
      input: { code },
      idempotencyKey: `r${++counter}`,
    });
    expect(errorOf(again)).toBe("friend.code_used");
    expect(await friendRequests({ friends }, "ben")).toEqual({ incoming: [], outgoing: [] });
    const fresh = await execute(
      friendInvite({ friends, random: fixedRandom(9), now: () => NOW }),
      deps(),
      { context: anna, input: {}, idempotencyKey: `i${++counter}` },
    );
    if (!fresh.ok) throw new Error("no code");
    const renewed = await execute(friendRequest({ friends }), deps(), {
      context: ben,
      input: { code: fresh.value.code },
      idempotencyKey: `r${++counter}`,
    });
    expect(renewed).toMatchObject({ ok: true });
  });
});
