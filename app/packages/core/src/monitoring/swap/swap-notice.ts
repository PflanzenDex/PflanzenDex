// The swap notice (US-SOZ-12, issue 3000): the giver is told about the swap requests that have become visible (the undo
// window of US-TAU-03 has ended). One background job per account with a due request; the job sends one push for all
// due requests of the account, or holds them while a switch, calm mode, a pause or quiet hours say so, and sends them
// later (owner decision 2026-12-19). `core` holds the rules and the ports; the PostgreSQL adapters live in `db`, the
// channel in `api` (AB-1).
import { enqueueJob, type JobHandler, type JobQueue, type JobRow } from "../../jobs";
import { localClock, localToday } from "../../kernel";
import { isPaused, inQuietHours } from "../daily/bundle";
import {
  REMINDER_LIMITS,
  type ChannelStore,
  type PushSubscription,
  type ReminderChannel,
  type ReminderStore,
} from "../types";
import { swapNoticeMessage } from "./swap-notice-message";
import { requestersOf, splitByDailyCap, type SwapPushDays } from "./swap-notice-cap";

export { swapNoticeMessage };

/** Job type `<module>.<job>` (TE-06). The payload holds the account id only (P-05). */
export const SWAP_NOTICE_JOB_TYPE = "monitoring.swap_notice";

/**
 * The outcome recorded on the giver's rows (`visible_notice`) once a notice is decided: `delivered`: pushed; `in_app`:
 * no push can reach the giver (no time zone or no subscription), the requests stay in the list (P-10); `failed`: three
 * attempts used. A held notice records nothing: it is sent when the giver can receive pushes again (US-SOZ-12).
 */
export type SwapNotice = "delivered" | "in_app" | "failed";

export type SwapOfferType = "cutting" | "plant" | "offshoot";

/**
 * One request of the giver that is due: visible, still requested and not decided. What the notice may say (P-05). A
 * request is due for its own notice (`newRequest`, US-SOZ-12) and/or for a change of its counter-offer that is not
 * notified yet (`changedAt`, US-SOZ-10, issue 2999); both can be open at once and are settled together.
 */
export interface DueSwapNotice {
  readonly swapId: string;
  /** The requester's account id (`swap.other_id`); `null` once that account is gone. It keys the daily cap (US-SOZ-12). */
  readonly requesterId: string | null;
  /** The requester's display name as the giver's account stores it; `null` when unknown. */
  readonly otherName: string | null;
  readonly speciesGerman: string | null;
  readonly speciesLatin: string | null;
  readonly type: SwapOfferType;
  /** The notice of the request itself is still open. */
  readonly newRequest: boolean;
  /** The instant of a change of the counter-offer that is still to be notified; `null` = none is open. */
  readonly changedAt: string | null;
}

/** The switches that decide over the notice, read for the giver's account (US-ACC-02, US-TAU-07). */
export interface NoticeSwitches {
  /** IANA time zone of the account; `null` when the account has none (NFR-08). */
  readonly timeZone: string | null;
  /** The profile switch `swap` (US-ACC-02). */
  readonly swapNotifications: boolean;
  /** Calm mode: no push (US-TAU-07). */
  readonly calmMode: boolean;
}

/** Port: the switches of one account; every call is for that account only (P-04). */
export interface NoticeSwitchSource {
  find(userId: string): Promise<NoticeSwitches>;
}

/** Port: the giver's due requests and their outcome; every call is for the account `userId` only (P-04). */
export interface SwapNoticeStore {
  /** The requests of the account that are visible at `now`, still requested and not decided, in list order. */
  due(userId: string, now: Date): Promise<readonly DueSwapNotice[]>;
  /**
   * Records the outcome once: the notice of each request (`newRequest`) and of each change (`changedAt`) that is due. A
   * request decided before keeps its outcome; a change that was replaced by a later one is not recorded as sent.
   */
  settle(userId: string, due: readonly DueSwapNotice[], notice: SwapNotice): Promise<void>;
}

/** Port: the accounts that have a due request (the worker's roster; ids only, P-05). */
export interface SwapNoticeRoster {
  due(now: Date): Promise<readonly string[]>;
}

export interface SwapNoticeDependencies {
  readonly notices: SwapNoticeStore;
  readonly switches: NoticeSwitchSource;
  readonly reminders: Pick<ReminderStore, "settings">;
  readonly channels: Pick<ChannelStore, "subscriptions">;
  readonly channel: ReminderChannel;
  /** The day log of the cap: at most one push per giver, requester and local day (US-SOZ-12, issue 3015). */
  readonly pushDays: SwapPushDays;
}

/** Orders one notice job per account with a due request; the dedupe key is the account, so a repeated tick orders nothing twice. */
export interface SwapNoticeSchedulerDependencies {
  readonly roster: SwapNoticeRoster;
  readonly queue: JobQueue;
}

export async function scheduleSwapNotices(
  deps: SwapNoticeSchedulerDependencies,
  now: Date,
): Promise<number> {
  let ordered = 0;
  for (const userId of await deps.roster.due(now)) {
    const r = await enqueueJob(
      { queue: deps.queue, now: () => now },
      {
        type: SWAP_NOTICE_JOB_TYPE,
        dedupeKey: `swap-notice:${userId}`,
        payload: { userId },
        maxAttempts: REMINDER_LIMITS.deliveryAttempts,
      },
    );
    if (!r.ok) throw new Error(r.error.code);
    if (r.value.created) ordered += 1;
  }
  return ordered;
}

function payloadOf(job: JobRow): { userId: string } {
  const { userId } = job.payload;
  if (typeof userId !== "string") throw new Error("monitoring.swap_notice: payload incomplete");
  return { userId };
}

/**
 * What happens to the notice of the account now: `hold` (a switch, calm mode, a pause or quiet hours: nothing is
 * recorded, the next tick orders the job again, P-10), `in_app` (no time zone, so no local day to check), or `send` on
 * the giver's local day `day`.
 */
type Decision =
  | { readonly kind: "hold" }
  | { readonly kind: "in_app" }
  | { readonly kind: "send"; readonly day: string };

async function decide(deps: SwapNoticeDependencies, userId: string, now: Date): Promise<Decision> {
  const switches = await deps.switches.find(userId);
  if (!switches.swapNotifications || switches.calmMode) return { kind: "hold" };
  if (switches.timeZone === null) return { kind: "in_app" };
  const day = localToday(now, switches.timeZone);
  const settings = await deps.reminders.settings(userId);
  if (isPaused(settings, "swap", day)) return { kind: "hold" };
  if (inQuietHours(settings, localClock(now, switches.timeZone))) return { kind: "hold" };
  return { kind: "send", day };
}

/**
 * Handler of the job `monitoring.swap_notice` (US-SOZ-12). The due requests of the account go out as one push; a
 * request that is gone, answered or decided meanwhile is not in the list and is never sent. A requester pushed earlier
 * the same local day gets no second push: her requests are settled in app (issue 3015). A failing delivery is thrown so
 * the queue retries; only the last attempt records `failed`.
 */
export const swapNoticeHandler =
  (deps: SwapNoticeDependencies): JobHandler =>
  async (job, now) => {
    const { userId } = payloadOf(job);
    const due = await deps.notices.due(userId, now);
    if (due.length === 0) return;
    const decision = await decide(deps, userId, now);
    if (decision.kind === "hold") return;
    if (decision.kind === "in_app") return deps.notices.settle(userId, due, "in_app");
    const subscriptions = await deps.channels.subscriptions(userId);
    if (subscriptions.length === 0) return deps.notices.settle(userId, due, "in_app");
    const pushedToday = await deps.pushDays.pushedTo(userId, decision.day);
    const { pushable, capped } = splitByDailyCap(due, pushedToday);
    if (capped.length > 0) await deps.notices.settle(userId, capped, "in_app");
    if (pushable.length === 0) return;
    await sendNotice(deps, job, { userId, due: pushable, subscriptions });
    await deps.pushDays.recordPush(userId, requestersOf(pushable), decision.day);
    await deps.notices.settle(userId, pushable, "delivered");
  };

async function sendNotice(
  deps: SwapNoticeDependencies,
  job: JobRow,
  send: {
    readonly userId: string;
    readonly due: readonly DueSwapNotice[];
    readonly subscriptions: readonly PushSubscription[];
  },
): Promise<void> {
  try {
    await deps.channel.send(send.userId, swapNoticeMessage(send.due), send.subscriptions);
  } catch (error) {
    if (job.attempts >= REMINDER_LIMITS.deliveryAttempts)
      await deps.notices.settle(send.userId, send.due, "failed");
    throw error;
  }
}
