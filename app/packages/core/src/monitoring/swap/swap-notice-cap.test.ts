import { describe, expect, it } from "vitest";
import type { JobRow } from "../../jobs";
import { InMemoryChannels, InMemoryReminders, RecordingChannel } from "../test-helpers";
import type { PushSubscription, ReminderChannel } from "../types";
import {
  SWAP_NOTICE_JOB_TYPE,
  swapNoticeHandler,
  type DueSwapNotice,
  type SwapNotice,
  type SwapNoticeStore,
} from "./swap-notice";
import { InMemorySwapPushDays } from "./swap-notice-cap.test-helpers";
import { splitByDailyCap } from "./swap-notice-cap";

// US-SOZ-12 (issue 3015, owner decision 2026-12-24): at most one swap push per giver, requester and local day of the
// giver. A request or a changed counter-offer from a requester who was already pushed today is settled in app and not
// pushed; the other requesters of the same batch still go out, and the message counts only the pushed requests. The day
// is the giver's local day (NFR-08), so the next local day pushes again.
const TZ = "Europe/Berlin";
const GIVER = "gerd";
const CARL = "carl";
const sub: PushSubscription = { endpoint: "https://push.example/abc", p256dh: "k", auth: "a" };
const S1 = "11111111-1111-4111-8111-111111111111";
const S2 = "22222222-2222-4222-8222-222222222222";
const S3 = "33333333-3333-4333-8333-333333333333";
const S4 = "44444444-4444-4444-8444-444444444444";
const S5 = "55555555-5555-4555-8555-555555555555";
// 2026-10-10 20:00 UTC is 22:00 in Berlin (summer time).
const EVENING = new Date("2026-10-10T20:00:00Z");
const FIVE_MINUTES_LATER = new Date("2026-10-10T20:05:00Z");

/** One stored request of a giver, as the giver's row holds it (`requesterId` is the requester, `swap.other_id`). */
interface Row {
  readonly userId: string;
  readonly swapId: string;
  readonly requesterId: string;
  readonly otherName: string;
  status: "requested" | "withdrawn";
  notice: SwapNotice | null;
  changedAt: string | null;
  counterNotice: SwapNotice | null;
}

const row = (over: Partial<Row> & Pick<Row, "swapId" | "requesterId" | "otherName">): Row => ({
  userId: GIVER,
  status: "requested",
  notice: null,
  changedAt: null,
  counterNotice: null,
  ...over,
});

/** The rows of the giver as the store reads them: a request is due while its notice is open (US-SOZ-12). */
class Notices implements SwapNoticeStore {
  constructor(readonly rows: Row[]) {}

  async due(userId: string): Promise<readonly DueSwapNotice[]> {
    return this.rows
      .filter(
        (r) =>
          r.userId === userId &&
          r.status === "requested" &&
          (r.notice === null || (r.changedAt !== null && r.counterNotice === null)),
      )
      .map((r) => ({
        swapId: r.swapId,
        requesterId: r.requesterId,
        otherName: r.otherName,
        speciesGerman: "Monstera",
        speciesLatin: null,
        type: "cutting",
        newRequest: r.notice === null,
        changedAt: r.counterNotice === null ? r.changedAt : null,
      }));
  }

  async settle(userId: string, due: readonly DueSwapNotice[], notice: SwapNotice): Promise<void> {
    for (const d of due) {
      const r = this.rows.find((x) => x.userId === userId && x.swapId === d.swapId);
      if (!r) continue;
      if (d.newRequest && r.notice === null) r.notice = notice;
      if (d.changedAt !== null && r.changedAt === d.changedAt && r.counterNotice === null)
        r.counterNotice = notice;
    }
  }
}

/** A world with one store, one day log and one subscribed channel per giver; each run builds the job's handler. */
async function world(rows: Row[]) {
  const notices = new Notices(rows);
  const pushDays = new InMemorySwapPushDays();
  const channels = new InMemoryChannels();
  await channels.add(GIVER, sub);
  await channels.add(CARL, sub);
  const switches = {
    find: async () => ({ timeZone: TZ, swapNotifications: true, calmMode: false }),
  };
  const reminders = new InMemoryReminders();
  const run = async (
    channel: ReminderChannel,
    userId: string,
    at: Date,
    attempts = 1,
  ): Promise<void> => {
    const handler = swapNoticeHandler({
      notices,
      switches,
      reminders,
      channels,
      channel,
      pushDays,
    });
    const job: JobRow = {
      id: `job-${userId}`,
      type: SWAP_NOTICE_JOB_TYPE,
      dedupeKey: `swap-notice:${userId}`,
      payload: { userId },
      status: "running",
      attempts,
      maxAttempts: 3,
      runAt: at,
      expiresAt: null,
      lastError: null,
    };
    await handler(job, at);
  };
  return { notices, pushDays, run };
}

/** A channel whose push service is down: the delivery throws (the queue retries). */
class DownChannel extends RecordingChannel {
  override async send(): Promise<void> {
    throw new Error("push service down");
  }
}

describe("US-SOZ-12 at most one swap push per giver, requester and local day", () => {
  it("US-SOZ-12 a requester pushed today gets no second push today: her next request is settled in app", async () => {
    const w = await world([row({ swapId: S1, requesterId: "anna", otherName: "Anna" })]);
    const channel = new RecordingChannel();
    await w.run(channel, GIVER, EVENING);
    expect(channel.sent).toHaveLength(1);

    w.notices.rows.push(row({ swapId: S2, requesterId: "anna", otherName: "Anna" }));
    await w.run(channel, GIVER, FIVE_MINUTES_LATER);
    expect(channel.sent).toHaveLength(1);
    expect(w.notices.rows.find((r) => r.swapId === S2)?.notice).toBe("in_app");
  });

  it("US-SOZ-12 the cap covers a changed counter-offer too: a change of a requester pushed today is settled in app", async () => {
    const w = await world([row({ swapId: S1, requesterId: "anna", otherName: "Anna" })]);
    const channel = new RecordingChannel();
    await w.run(channel, GIVER, EVENING);
    const first = w.notices.rows[0];
    if (!first) throw new Error("row missing");
    first.changedAt = "2026-10-10T20:01:00.000Z";
    await w.run(channel, GIVER, FIVE_MINUTES_LATER);
    expect(channel.sent).toHaveLength(1);
    expect(first.counterNotice).toBe("in_app");
  });

  it("US-SOZ-12 a request withdrawn and requested again gives no second push today, for the same offer or another", async () => {
    const w = await world([row({ swapId: S1, requesterId: "anna", otherName: "Anna" })]);
    const channel = new RecordingChannel();
    await w.run(channel, GIVER, EVENING);
    const withdrawn = w.notices.rows.find((r) => r.swapId === S1);
    if (!withdrawn) throw new Error("row missing");
    withdrawn.status = "withdrawn";
    w.notices.rows.push(row({ swapId: S3, requesterId: "anna", otherName: "Anna" }));
    await w.run(channel, GIVER, FIVE_MINUTES_LATER);
    expect(channel.sent).toHaveLength(1);
    expect(w.notices.rows.find((r) => r.swapId === S3)?.notice).toBe("in_app");
  });

  it("US-SOZ-12 the next local day of the giver pushes again, although the UTC day is still the same", async () => {
    const w = await world([row({ swapId: S1, requesterId: "anna", otherName: "Anna" })]);
    const channel = new RecordingChannel();
    // 2026-10-10 21:30 UTC is 23:30 in Berlin; 22:30 UTC is 00:30 on 2026-10-11 in Berlin.
    await w.run(channel, GIVER, new Date("2026-10-10T21:30:00Z"));
    expect(channel.sent).toHaveLength(1);
    w.notices.rows.push(row({ swapId: S2, requesterId: "anna", otherName: "Anna" }));
    await w.run(channel, GIVER, new Date("2026-10-10T22:30:00Z"));
    expect(channel.sent).toHaveLength(2);
    expect(w.notices.rows.find((r) => r.swapId === S2)?.notice).toBe("delivered");
    expect(w.pushDays.days.get(`${GIVER}|anna`)).toBe("2026-10-11");
  });

  it("US-SOZ-12 a different requester in the same batch still gets its push, and the count names only the pushed requests", async () => {
    const w = await world([row({ swapId: S1, requesterId: "anna", otherName: "Anna" })]);
    const channel = new RecordingChannel();
    await w.run(channel, GIVER, EVENING);
    w.notices.rows.push(
      row({ swapId: S2, requesterId: "anna", otherName: "Anna" }),
      row({ swapId: S4, requesterId: "ben", otherName: "Ben" }),
    );
    await w.run(channel, GIVER, FIVE_MINUTES_LATER);
    expect(channel.sent).toHaveLength(2);
    expect(channel.sent[1]?.message.body).toMatch(/^Ben möchte /);
    expect(channel.sent[1]?.message.items).toHaveLength(1);
    expect(w.notices.rows.find((r) => r.swapId === S2)?.notice).toBe("in_app");
    expect(w.notices.rows.find((r) => r.swapId === S4)?.notice).toBe("delivered");
  });

  it("US-SOZ-12 the cap is per giver: another giver's push to the same requester the same day still goes out", async () => {
    const w = await world([
      row({ swapId: S1, requesterId: "anna", otherName: "Anna" }),
      row({ userId: CARL, swapId: S5, requesterId: "anna", otherName: "Anna" }),
    ]);
    const channel = new RecordingChannel();
    await w.run(channel, GIVER, EVENING);
    await w.run(channel, CARL, EVENING);
    expect(channel.sent.map((s) => s.userId)).toEqual([GIVER, CARL]);
  });

  it("US-SOZ-12 a push that fails records no day, so the retry of the job pushes", async () => {
    const w = await world([row({ swapId: S1, requesterId: "anna", otherName: "Anna" })]);
    await expect(w.run(new DownChannel(), GIVER, EVENING, 1)).rejects.toThrow("push service down");
    expect(w.pushDays.days.size).toBe(0);
    const channel = new RecordingChannel();
    await w.run(channel, GIVER, EVENING, 2);
    expect(channel.sent).toHaveLength(1);
    expect(w.notices.rows[0]?.notice).toBe("delivered");
  });

  it("US-SOZ-12 splitByDailyCap holds back the requests of requesters pushed today and keeps the rest", () => {
    const item = (swapId: string, requesterId: string | null): DueSwapNotice => ({
      swapId,
      requesterId,
      otherName: null,
      speciesGerman: null,
      speciesLatin: null,
      type: "cutting",
      newRequest: true,
      changedAt: null,
    });
    const { pushable, capped } = splitByDailyCap(
      [item(S1, "anna"), item(S4, "ben"), item(S5, null)],
      ["anna"],
    );
    expect(capped.map((d) => d.swapId)).toEqual([S1]);
    expect(pushable.map((d) => d.swapId)).toEqual([S4, S5]);
  });
});
