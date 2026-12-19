// The swap notice (US-SOZ-12, issue 3000): the giver is told once about a new swap request, when the request becomes
// visible (the undo window of US-TAU-03 has ended). One background job per request; the job decides, with the same
// switches, pauses and quiet hours as the daily reminder, whether the notice goes out now, later or never (P-10).
// `core` holds the rules and the ports; the PostgreSQL adapters live in `db`, the channel in `api` (AB-1).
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

export { swapNoticeMessage };

/** Job type `<module>.<job>` (TE-06). The payload holds ids only (P-05). */
export const SWAP_NOTICE_JOB_TYPE = "monitoring.swap_notice";

/**
 * The outcome of one notice, recorded on the giver's row (`visible_notice`): it is written once, so a request never
 * notifies twice (US-SOZ-12). `delivered`: pushed; `in_app`: no push channel, the request stays in the list;
 * `failed`: three attempts used; `off`: the switch `swap` is off (US-ACC-02); `calm`: calm mode (US-TAU-07);
 * `paused`: the occasion `swap` is paused (US-MON-08); `answered`: the request was answered or withdrawn first.
 */
export type SwapNotice = "delivered" | "in_app" | "failed" | "off" | "calm" | "paused" | "answered";

export type SwapOfferType = "cutting" | "plant" | "offshoot";

/** The giver's own row of a request: what the notice may say, and whether it was already decided (P-05). */
export interface GiverSwapRow {
  readonly status: "requested" | "accepted" | "handed_over" | "declined" | "canceled" | "withdrawn";
  /** The requester's display name as the giver's account stores it; `null` when unknown. */
  readonly otherName: string | null;
  readonly speciesGerman: string | null;
  readonly speciesLatin: string | null;
  readonly type: SwapOfferType;
  readonly notice: SwapNotice | null;
}

/** The switches that decide over the notice, read for the giver's account (US-ACC-02, US-ACH-08). */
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

/** Port: the giver's rows of swap requests; every call is for the account `userId` only (P-04). */
export interface SwapNoticeStore {
  /** The giver's row of the request; `null` when the request no longer exists (undone or withdrawn in time). */
  find(userId: string, swapId: string): Promise<GiverSwapRow | null>;
  /** Records the outcome once; a row decided before changes nothing. */
  settle(userId: string, swapId: string, notice: SwapNotice): Promise<void>;
}

/** Port: the requests whose notice is due: visible, still open, not decided yet (US-TAU-03). */
export interface SwapNoticeRoster {
  due(now: Date): Promise<readonly { readonly userId: string; readonly swapId: string }[]>;
}

export interface SwapNoticeDependencies {
  readonly notices: SwapNoticeStore;
  readonly switches: NoticeSwitchSource;
  readonly reminders: ReminderStore;
  readonly channels: ChannelStore;
  readonly channel: ReminderChannel;
}

/** Orders one notice job per due request; the dedupe key is the request, so a repeated tick orders nothing twice. */
export interface SwapNoticeSchedulerDependencies {
  readonly roster: SwapNoticeRoster;
  readonly queue: JobQueue;
}

export async function scheduleSwapNotices(
  deps: SwapNoticeSchedulerDependencies,
  now: Date,
): Promise<number> {
  let ordered = 0;
  for (const { userId, swapId } of await deps.roster.due(now)) {
    const r = await enqueueJob(
      { queue: deps.queue, now: () => now },
      {
        type: SWAP_NOTICE_JOB_TYPE,
        dedupeKey: `swap-notice:${swapId}`,
        payload: { userId, swapId },
        maxAttempts: REMINDER_LIMITS.deliveryAttempts,
      },
    );
    if (!r.ok) throw new Error(r.error.code);
    if (r.value.created) ordered += 1;
  }
  return ordered;
}

function payloadOf(job: JobRow): { userId: string; swapId: string } {
  const { userId, swapId } = job.payload;
  if (typeof userId !== "string" || typeof swapId !== "string")
    throw new Error("monitoring.swap_notice: payload incomplete");
  return { userId, swapId };
}

/**
 * Why the notice does not go out now: a final outcome, `hold` (quiet hours: the job ends and the next tick orders it
 * again, P-10), or `null` when it may be sent.
 */
async function blockedBy(
  deps: SwapNoticeDependencies,
  userId: string,
  now: Date,
): Promise<SwapNotice | "hold" | null> {
  const switches = await deps.switches.find(userId);
  if (!switches.swapNotifications) return "off";
  if (switches.calmMode) return "calm";
  if (switches.timeZone === null) return "in_app";
  const settings = await deps.reminders.settings(userId);
  if (isPaused(settings, "swap", localToday(now, switches.timeZone))) return "paused";
  if (inQuietHours(settings, localClock(now, switches.timeZone))) return "hold";
  return null;
}

/**
 * Handler of the job `monitoring.swap_notice` (US-SOZ-12). A request that is gone, answered or already decided settles
 * nothing new; a switch, a pause or calm mode settles its outcome; quiet hours hold the notice without a record. A
 * failing delivery is thrown so the queue retries; only the last attempt records `failed`.
 */
export const swapNoticeHandler =
  (deps: SwapNoticeDependencies): JobHandler =>
  async (job, now) => {
    const { userId, swapId } = payloadOf(job);
    const row = await deps.notices.find(userId, swapId);
    if (row === null || row.notice !== null) return;
    if (row.status !== "requested") return deps.notices.settle(userId, swapId, "answered");
    const blocked = await blockedBy(deps, userId, now);
    if (blocked === "hold") return;
    if (blocked !== null) return deps.notices.settle(userId, swapId, blocked);
    const subscriptions = await deps.channels.subscriptions(userId);
    if (subscriptions.length === 0) return deps.notices.settle(userId, swapId, "in_app");
    await sendNotice(deps, job, { userId, swapId, row, subscriptions });
    await deps.notices.settle(userId, swapId, "delivered");
  };

async function sendNotice(
  deps: SwapNoticeDependencies,
  job: JobRow,
  send: {
    readonly userId: string;
    readonly swapId: string;
    readonly row: GiverSwapRow;
    readonly subscriptions: readonly PushSubscription[];
  },
): Promise<void> {
  try {
    await deps.channel.send(
      send.userId,
      swapNoticeMessage(send.row, send.swapId),
      send.subscriptions,
    );
  } catch (error) {
    if (job.attempts >= REMINDER_LIMITS.deliveryAttempts)
      await deps.notices.settle(send.userId, send.swapId, "failed");
    throw error;
  }
}
