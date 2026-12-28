// What the buffer of this tab holds in memory (US-QS-30): the hooks that still wait for an answer, and the channel of the
// signed-in frame. Nothing here survives a restart; the entries themselves are in `store.ts`.
import { accountRefusal } from "@/shared/data/write-action/tab-account/tab-account";
import { keptSub } from "@/shared/platform/browser/kept-sign-in";
import type { Response } from "@/shared/data/api";
import type { Api } from "@/shared/platform/announcer/context";

/**
 * One hook that tapped: how to get its token, what to do after delivery and how to hand it the answer. `source` names the
 * form or hook that tapped, so a double tap of it is not a second entry (US-QS-10).
 */
export type Waiter = {
  token: () => Promise<string | undefined>;
  after: () => void;
  done: (reply: Response<unknown>) => void;
  source?: object | undefined;
};

/** Where the buffer speaks, how it gets a token and what reloads after a delivery. */
export type Sender = {
  announce: Api["announce"];
  token?: (() => Promise<string | undefined>) | undefined;
  delivered?: (() => void) | undefined;
};

export const state: { sender?: Sender | undefined; sending?: string | undefined } = {};

const waiters = new Map<string, Waiter[]>();

export const addWaiter = (id: string, waiter: Waiter) =>
  void waiters.set(id, [...(waiters.get(id) ?? []), waiter]);
export const waiterOf = (id: string) => waiters.get(id)?.[0];
export const waitingIds = () => [...waiters.keys()];

/** Hands the answer to every hook that waits for this entry. */
export function settle(id: string, reply: Response<unknown>): void {
  const list = waiters.get(id) ?? [];
  waiters.delete(id);
  for (const waiter of list) {
    waiter.after();
    waiter.done(reply);
  }
}

/** The account whose entries may be named and sent now: the signed-in one, if the tab loaded it (US-QS-07, P-04). */
export const currentSub = (): string | undefined => (accountRefusal() ? undefined : keptSub());
