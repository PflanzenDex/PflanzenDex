import { appError, defineOperation, failed, idField, ok, shape } from "../../../../kernel";
import type { FriendStore } from "../../types";

export interface WithdrawDependencies {
  readonly friends: FriendStore;
}

/**
 * Withdraws a friendship request the account sent while it is open (US-SOZ-02 SR-1 to SR-5, P-03). The request leaves
 * both sides in one transaction, so the receiver gets no message, no notice and no reason (P-05). The redeemed code
 * stays used (SR-6). Only the sender withdraws: an id that is unknown, foreign, received or already withdrawn is
 * `friend.request_not_found`, and a request the receiver answered is `friend.request_answered`. Both refusals write
 * nothing, so existence does not leak (P-04).
 */
export const friendWithdraw = (deps: WithdrawDependencies) =>
  defineOperation<{ requestId: string }, { status: "withdrawn" }>({
    name: "friend.withdraw",
    schema: shape({ requestId: idField("requestId") }),
    run: async ({ userId }, input) => {
      const r = await deps.friends.withdraw(userId, input.requestId);
      if (r === "not_found") return failed(appError("friend.request_not_found"));
      if (r === "not_open") return failed(appError("friend.request_answered"));
      return ok({ status: "withdrawn" });
    },
  });
