import { describe, expect, it } from "vitest";
import type { JobRow } from "../../jobs";
import { InMemoryJobQueue } from "../../jobs/test-helpers";
import { InMemoryChannels, InMemoryReminders, RecordingChannel } from "../test-helpers";
import type { PushSubscription, ReminderSettings } from "../types";
import { InMemorySwapPushDays } from "./swap-notice-cap.test-helpers";
import {
  SWAP_NOTICE_JOB_TYPE,
  scheduleSwapNotices,
  swapNoticeHandler,
  swapNoticeMessage,
  type DueSwapNotice,
  type NoticeSwitches,
  type SwapNotice,
  type SwapNoticeRoster,
  type SwapNoticeStore,
} from "./swap-notice";

// US-SOZ-12 (issue 3000, owner decisions 2026-12-19): the giver is told about a swap request once it is visible
// (US-TAU-03). A request held back by a pause, calm mode or the switch `swap` (US-ACC-02) is not decided: it is sent
// once the giver can receive pushes again, only while it is still open, and several held requests become one push with
// a count. Quiet hours hold it too. The notice names the requester's display name and the species, nothing else (P-05).
const anna = "anna";
const ben = "ben";
const S1 = "11111111-1111-4111-8111-111111111111";
const S2 = "22222222-2222-4222-8222-222222222222";
const S3 = "33333333-3333-4333-8333-333333333333";
const TZ = "Europe/Berlin";
const sub: PushSubscription = { endpoint: "https://push.example/abc", p256dh: "k", auth: "a" };

/** 2026-10-10 20:00 UTC is 22:00 in Berlin (summer time). */
const now = new Date("2026-10-10T20:00:00Z");
const visible = new Date("2026-10-10T19:59:00Z");

/** One stored request of a giver: its open state and its outcome, as the giver's row holds them. */
interface Stored extends Omit<DueSwapNotice, "newRequest" | "changedAt"> {
  readonly userId: string;
  readonly visibleFrom: Date;
  status: "requested" | "accepted" | "withdrawn";
  /** The outcome of the notice of the request (`visible_notice`). */
  notice: SwapNotice | null;
  /** The instant of the last visible change of the counter-offer (`counter_changed_at`), `null` = none. */
  changedAt: string | null;
  /** The outcome of the notice of that change (`counter_notice`). */
  counterNotice: SwapNotice | null;
}

const stored = (over: Partial<Stored> = {}): Stored => ({
  userId: anna,
  swapId: S1,
  requesterId: "requester",
  visibleFrom: visible,
  status: "requested",
  notice: null,
  changedAt: null,
  counterNotice: null,
  otherName: "Anna",
  speciesGerman: "Monstera",
  speciesLatin: "Monstera deliciosa",
  type: "offshoot",
  ...over,
});

/** A due item of a new request, as the store hands it to the message (no change of the counter-offer). */
const dueNew = (over: Partial<Stored> = {}): DueSwapNotice => ({
  ...stored(over),
  newRequest: true,
  changedAt: null,
});

class InMemoryNotices implements SwapNoticeStore {
  readonly settled: { userId: string; swapIds: readonly string[]; notice: SwapNotice }[] = [];

  constructor(readonly rows: Stored[]) {}

  /** A request is due while its notice is open, and a change is due while its own notice is open (US-SOZ-10). */
  async due(userId: string, at: Date): Promise<readonly DueSwapNotice[]> {
    return this.rows
      .filter(
        (r) =>
          r.userId === userId &&
          r.status === "requested" &&
          r.visibleFrom <= at &&
          (r.notice === null || (r.changedAt !== null && r.counterNotice === null)),
      )
      .map((r) => ({
        swapId: r.swapId,
        requesterId: r.requesterId,
        otherName: r.otherName,
        speciesGerman: r.speciesGerman,
        speciesLatin: r.speciesLatin,
        type: r.type,
        newRequest: r.notice === null,
        changedAt: r.counterNotice === null ? r.changedAt : null,
      }));
  }

  async settle(userId: string, due: readonly DueSwapNotice[], notice: SwapNotice): Promise<void> {
    const swapIds = due.map((d) => d.swapId);
    let touched = 0;
    for (const d of due) {
      const r = this.rows.find((x) => x.userId === userId && x.swapId === d.swapId);
      if (!r) continue;
      if (d.newRequest && r.notice === null) {
        r.notice = notice;
        touched += 1;
      }
      if (d.changedAt !== null && r.changedAt === d.changedAt && r.counterNotice === null) {
        r.counterNotice = notice;
        touched += 1;
      }
    }
    if (touched > 0) this.settled.push({ userId, swapIds, notice });
  }

  withdraw(swapId: string): void {
    for (const r of this.rows) if (r.swapId === swapId) r.status = "withdrawn";
  }
}

/** The switches per account; a test changes them between two runs of the job. */
class FixedSwitches {
  constructor(readonly values: Map<string, NoticeSwitches>) {}
  async find(userId: string): Promise<NoticeSwitches> {
    return this.values.get(userId) ?? { timeZone: TZ, swapNotifications: true, calmMode: false };
  }
}

class FailingChannel extends RecordingChannel {
  override async send(): Promise<void> {
    throw new Error("push service down");
  }
}

const job = (userId = anna, attempts = 1): JobRow => ({
  id: `job-${userId}`,
  type: SWAP_NOTICE_JOB_TYPE,
  dedupeKey: `swap-notice:${userId}`,
  payload: { userId },
  status: "running",
  attempts,
  maxAttempts: 3,
  runAt: now,
  expiresAt: null,
  lastError: null,
});

async function setup(
  over: {
    rows?: Stored[];
    switches?: NoticeSwitches;
    settings?: ReminderSettings;
    channel?: RecordingChannel;
    subscribed?: boolean;
  } = {},
) {
  const notices = new InMemoryNotices(over.rows ?? [stored()]);
  const reminders = new InMemoryReminders();
  if (over.settings) await reminders.saveSettings(anna, over.settings);
  const channels = new InMemoryChannels();
  if (over.subscribed !== false) await channels.add(anna, sub);
  const channel = over.channel ?? new RecordingChannel();
  const switches = new FixedSwitches(
    new Map([[anna, over.switches ?? { timeZone: TZ, swapNotifications: true, calmMode: false }]]),
  );
  const run = swapNoticeHandler({
    notices,
    switches,
    reminders,
    channels,
    channel,
    pushDays: new InMemorySwapPushDays(),
  });
  return { notices, reminders, channel, switches, run };
}

const calm = { timeZone: TZ, swapNotifications: true, calmMode: true };
const switchOff = { timeZone: TZ, swapNotifications: false, calmMode: false };
const open = { timeZone: TZ, swapNotifications: true, calmMode: false };

describe("US-SOZ-12 the giver is told once, when the request becomes visible", () => {
  it("US-SOZ-12 sends one notice that names the requester and the species, and records it delivered", async () => {
    const t = await setup();
    await t.run(job(), now);
    expect(t.channel.sent).toHaveLength(1);
    const [sent] = t.channel.sent;
    expect(sent?.userId).toBe(anna);
    expect(sent?.message.body).toBe("Anna möchte deinen Ableger (Monstera).");
    expect(sent?.message.items).toEqual([
      expect.objectContaining({
        id: `swap:${S1}`,
        occasion: "swap",
        text: "Anna möchte deinen Ableger (Monstera).",
      }),
    ]);
    expect(t.notices.settled).toEqual([{ userId: anna, swapIds: [S1], notice: "delivered" }]);
  });

  it("US-SOZ-12 notifies once per request: a repeated run of the job sends nothing more", async () => {
    const t = await setup();
    await t.run(job(), now);
    await t.run(job(anna, 2), now);
    expect(t.channel.sent).toHaveLength(1);
  });

  it("US-SOZ-12 words the offer by its type with the species in brackets: a cutting, a plant or an offshoot", async () => {
    const cases: [DueSwapNotice["type"], string][] = [
      ["cutting", "Anna möchte deinen Steckling (Pothos)."],
      ["plant", "Anna möchte deine Pflanze (Pothos)."],
      ["offshoot", "Anna möchte deinen Ableger (Pothos)."],
    ];
    for (const [type, body] of cases) {
      const t = await setup({
        rows: [stored({ type, speciesGerman: "Pothos", speciesLatin: "Epipremnum aureum" })],
      });
      await t.run(job(), now);
      expect(t.channel.sent[0]?.message.body).toBe(body);
    }
  });

  it("US-SOZ-12 says 'Ein Freund' without a stored name and leaves out the species when none is known (P-08)", async () => {
    const t = await setup({
      rows: [stored({ otherName: null, speciesGerman: null, speciesLatin: null, type: "cutting" })],
    });
    await t.run(job(), now);
    expect(t.channel.sent[0]?.message.body).toBe("Ein Freund möchte deinen Steckling.");
  });

  it("US-SOZ-12 falls back to the Latin name when no German name is known", async () => {
    const t = await setup({ rows: [stored({ speciesGerman: null })] });
    await t.run(job(), now);
    expect(t.channel.sent[0]?.message.body).toBe(
      "Anna möchte deinen Ableger (Monstera deliciosa).",
    );
  });

  it("US-SOZ-12 a request undone or withdrawn before the job runs never notifies", async () => {
    const t = await setup({ rows: [stored({ status: "withdrawn" })] });
    await t.run(job(), now);
    expect(t.channel.sent).toHaveLength(0);
    expect(t.notices.settled).toHaveLength(0);
  });

  it("US-SOZ-12 a request the giver already answered before the notice never notifies", async () => {
    const t = await setup({ rows: [stored({ status: "accepted" })] });
    await t.run(job(), now);
    expect(t.channel.sent).toHaveLength(0);
    expect(t.notices.settled).toHaveLength(0);
  });

  it("US-SOZ-12 a request whose visible-from time has not passed is not notified yet (US-TAU-03)", async () => {
    const t = await setup({ rows: [stored({ visibleFrom: new Date("2026-10-10T20:00:30Z") })] });
    await t.run(job(), now);
    expect(t.channel.sent).toHaveLength(0);
  });
});

describe("US-SOZ-12 a held request is sent later, once the giver can receive pushes again", () => {
  it("US-SOZ-12 the switch 'swap' off (US-ACC-02) holds the notice unrecorded, and it is sent when the switch is on again", async () => {
    const t = await setup({ switches: switchOff });
    await t.run(job(), now);
    expect(t.channel.sent).toHaveLength(0);
    expect(t.notices.settled).toHaveLength(0);
    t.switches.values.set(anna, open);
    await t.run(job(), now);
    expect(t.channel.sent).toHaveLength(1);
    expect(t.notices.settled).toEqual([{ userId: anna, swapIds: [S1], notice: "delivered" }]);
  });

  it("US-SOZ-12 calm mode (US-ACH-08, US-TAU-07) holds the notice unrecorded, and it is sent when calm mode ends", async () => {
    const t = await setup({ switches: calm });
    await t.run(job(), now);
    expect(t.channel.sent).toHaveLength(0);
    expect(t.notices.settled).toHaveLength(0);
    t.switches.values.set(anna, open);
    await t.run(job(), now);
    expect(t.channel.sent).toHaveLength(1);
  });

  it("US-SOZ-12 a pause of the occasion 'swap' through its last day (US-MON-08) holds the notice, and it is sent the day after", async () => {
    const settings = { ...pausedSettings, paused: { swap: "2026-10-10" } };
    const t = await setup({ settings });
    await t.run(job(), now);
    expect(t.channel.sent).toHaveLength(0);
    expect(t.notices.settled).toHaveLength(0);
    await t.run(job(), new Date("2026-10-11T20:00:00Z"));
    expect(t.channel.sent).toHaveLength(1);
  });

  it("US-SOZ-12 quiet hours hold the notice and it is sent at their end, never dropped (P-10)", async () => {
    const t = await setup({
      settings: { ...pausedSettings, quietFrom: "21:00", quietTo: "23:00" },
    });
    await t.run(job(), now);
    expect(t.channel.sent).toHaveLength(0);
    await t.run(job(), new Date("2026-10-10T21:00:00Z"));
    expect(t.channel.sent).toHaveLength(1);
  });

  it("US-SOZ-12 a request withdrawn while held is never sent, and the open ones still are", async () => {
    const t = await setup({
      rows: [stored({ swapId: S1 }), stored({ swapId: S2, speciesGerman: "Pothos" })],
      switches: calm,
    });
    await t.run(job(), now);
    t.notices.withdraw(S1);
    t.switches.values.set(anna, open);
    await t.run(job(), now);
    expect(t.channel.sent).toHaveLength(1);
    expect(t.channel.sent[0]?.message.body).toBe("Anna möchte deinen Ableger (Pothos).");
    expect(t.notices.settled).toEqual([{ userId: anna, swapIds: [S2], notice: "delivered" }]);
  });

  it("US-SOZ-12 a request held back and then withdrawn before the release is never sent at all", async () => {
    const t = await setup({ switches: calm });
    await t.run(job(), now);
    t.notices.withdraw(S1);
    t.switches.values.set(anna, open);
    await t.run(job(), now);
    expect(t.channel.sent).toHaveLength(0);
    expect(t.notices.settled).toHaveLength(0);
  });

  it("US-SOZ-12 several held requests become one combined push with a count, not one push each", async () => {
    const t = await setup({
      rows: [
        stored({ swapId: S1, type: "offshoot" }),
        stored({ swapId: S2, type: "cutting", speciesGerman: "Pothos", otherName: "Ben" }),
        stored({ swapId: S3, type: "plant", speciesGerman: "Ficus", otherName: null }),
      ],
      switches: calm,
    });
    await t.run(job(), now);
    t.switches.values.set(anna, open);
    await t.run(job(), now);
    expect(t.channel.sent).toHaveLength(1);
    const [sent] = t.channel.sent;
    expect(sent?.message.body).toBe("3 neue Anfragen für deine Stecklinge, Pflanzen und Ableger.");
    expect(sent?.message.items.map((i) => i.id)).toEqual([
      `swap:${S1}`,
      `swap:${S2}`,
      `swap:${S3}`,
    ]);
    expect(t.notices.settled).toEqual([
      { userId: anna, swapIds: [S1, S2, S3], notice: "delivered" },
    ]);
  });

  it("US-SOZ-12 the combined push counts only the open requests of the release", async () => {
    const t = await setup({
      rows: [
        stored({ swapId: S1 }),
        stored({ swapId: S2, type: "plant", speciesGerman: null, speciesLatin: null }),
      ],
      switches: calm,
    });
    await t.run(job(), now);
    t.notices.withdraw(S1);
    t.switches.values.set(anna, open);
    await t.run(job(), now);
    expect(t.channel.sent[0]?.message.body).toBe("Anna möchte deine Pflanze.");
  });

  it("US-SOZ-12 held requests are settled once only: a later run after the release sends nothing more", async () => {
    const t = await setup({
      rows: [stored({ swapId: S1 }), stored({ swapId: S2 })],
      switches: calm,
    });
    await t.run(job(), now);
    t.switches.values.set(anna, open);
    await t.run(job(), now);
    await t.run(job(anna, 2), now);
    expect(t.channel.sent).toHaveLength(1);
    expect(t.notices.settled).toHaveLength(1);
  });

  it("US-SOZ-12 without a time zone the held notice is recorded in_app, the list keeps the request (NFR-08)", async () => {
    const t = await setup({ switches: { ...open, timeZone: null } });
    await t.run(job(), now);
    expect(t.channel.sent).toHaveLength(0);
    expect(t.notices.settled).toEqual([{ userId: anna, swapIds: [S1], notice: "in_app" }]);
  });

  it("US-SOZ-12 without a push subscription the request stays in the list and is recorded in_app", async () => {
    const t = await setup({ subscribed: false });
    await t.run(job(), now);
    expect(t.channel.sent).toHaveLength(0);
    expect(t.notices.settled).toEqual([{ userId: anna, swapIds: [S1], notice: "in_app" }]);
  });
});

describe("US-SOZ-12 a failing push is retried and never marked delivered", () => {
  it("US-SOZ-12 a failing delivery throws for the queue to retry and records nothing before the last attempt", async () => {
    const t = await setup({ channel: new FailingChannel() });
    await expect(t.run(job(anna, 1), now)).rejects.toThrow("push service down");
    expect(t.notices.settled).toHaveLength(0);
  });

  it("US-SOZ-12 only the last attempt marks the requests failed (FR-MON-08)", async () => {
    const t = await setup({ channel: new FailingChannel() });
    await expect(t.run(job(anna, 3), now)).rejects.toThrow("push service down");
    expect(t.notices.settled).toEqual([{ userId: anna, swapIds: [S1], notice: "failed" }]);
  });
});

describe("US-SOZ-12 the scheduler orders one notice job per account with a due request", () => {
  it("US-SOZ-12 orders one job per account and merges the repeated tick into the open job", async () => {
    const queue = new InMemoryJobQueue();
    const roster: SwapNoticeRoster = { due: async () => [anna, anna, ben] };
    expect(await scheduleSwapNotices({ roster, queue }, now)).toBe(2);
    expect(await scheduleSwapNotices({ roster, queue }, now)).toBe(0);
  });
});

describe("US-SOZ-12 the notice belongs to the giver's own account", () => {
  it("US-SOZ-12 a job of another account reads and settles only that account's requests (P-04)", async () => {
    const rows = [stored({ userId: ben, swapId: S2, otherName: "Ben" })];
    const t = await setup({ rows });
    await t.run(job(anna), now);
    expect(t.channel.sent).toHaveLength(0);
    expect(t.notices.settled).toHaveLength(0);
    expect(rows[0]?.notice).toBeNull();
  });

  it("US-SOZ-12 the calm mode of another account does not hold the giver's notice", async () => {
    const notices = new InMemoryNotices([stored()]);
    const switches = new FixedSwitches(new Map([[ben, calm]]));
    const reminders = new InMemoryReminders();
    const channels = new InMemoryChannels();
    await channels.add(anna, sub);
    const channel = new RecordingChannel();
    const pushDays = new InMemorySwapPushDays();
    await swapNoticeHandler({ notices, switches, reminders, channels, channel, pushDays })(
      job(anna),
      now,
    );
    expect(channel.sent).toHaveLength(1);
  });
});

describe("US-SOZ-12 the text of the notice", () => {
  it("US-SOZ-12 a single request gives the sentence as body and as its one item", () => {
    const message = swapNoticeMessage([dueNew({ otherName: "Ben" })]);
    expect(message.body).toBe("Ben möchte deinen Ableger (Monstera).");
    expect(message.items).toHaveLength(1);
    expect(message.items[0]?.nextAction).toBe("Antworte unter „Anfragen“ in der Tauschbörse.");
  });

  it("US-SOZ-12 two requests of one kind name that kind once in the count", () => {
    const message = swapNoticeMessage([
      dueNew({ swapId: S1 }),
      dueNew({ swapId: S2, type: "offshoot" }),
    ]);
    expect(message.body).toBe("2 neue Anfragen für deine Ableger.");
    expect(message.items).toHaveLength(2);
  });
});

// US-SOZ-10 (issue 2999): the requester changes the counter-offer of a request the giver can see. Each visible change is
// one notice of its own (one notice per change), held and released like the notice of a new request, and it names the
// requester and the species only (P-05).
const CHANGED_AT = "2026-10-10T19:59:30.000Z";

describe("US-SOZ-10 a change of the counter-offer is notified once per change", () => {
  it("US-SOZ-10 a visible change of a request that was notified before sends one notice naming the requester and the species", async () => {
    const t = await setup({ rows: [stored({ notice: "delivered", changedAt: CHANGED_AT })] });
    await t.run(job(), now);
    expect(t.channel.sent).toHaveLength(1);
    expect(t.channel.sent[0]?.message.body).toBe(
      "Anna hat das Gegenangebot für deinen Ableger (Monstera) geändert.",
    );
    expect(t.notices.settled).toEqual([{ userId: anna, swapIds: [S1], notice: "delivered" }]);
    await t.run(job(anna, 2), now);
    expect(t.channel.sent).toHaveLength(1);
  });

  it("US-SOZ-10 a change held by the switch 'swap' is sent when the switch is on again, and recorded once", async () => {
    const t = await setup({
      rows: [stored({ notice: "delivered", changedAt: CHANGED_AT })],
      switches: switchOff,
    });
    await t.run(job(), now);
    expect(t.channel.sent).toHaveLength(0);
    expect(t.notices.settled).toHaveLength(0);
    t.switches.values.set(anna, open);
    await t.run(job(), now);
    await t.run(job(anna, 2), now);
    expect(t.channel.sent).toHaveLength(1);
    expect(t.notices.settled).toEqual([{ userId: anna, swapIds: [S1], notice: "delivered" }]);
  });

  it("US-SOZ-10 a change made while the request itself is still held goes out with the request, and both are recorded", async () => {
    const t = await setup({ rows: [stored({ changedAt: CHANGED_AT })], switches: calm });
    await t.run(job(), now);
    expect(t.channel.sent).toHaveLength(0);
    t.switches.values.set(anna, open);
    await t.run(job(), now);
    expect(t.channel.sent).toHaveLength(1);
    expect(t.channel.sent[0]?.message.body).toBe("Anna möchte deinen Ableger (Monstera).");
    expect(t.notices.rows[0]).toMatchObject({ notice: "delivered", counterNotice: "delivered" });
  });

  it("US-SOZ-10 a change of a request that is withdrawn before the release is never sent", async () => {
    const t = await setup({
      rows: [stored({ notice: "delivered", changedAt: CHANGED_AT, status: "withdrawn" })],
      switches: calm,
    });
    t.switches.values.set(anna, open);
    await t.run(job(), now);
    expect(t.channel.sent).toHaveLength(0);
  });

  it("US-SOZ-10 two changes held together become one count of changed counter-offers, not one push each", async () => {
    const t = await setup({
      rows: [
        stored({ swapId: S1, notice: "delivered", changedAt: CHANGED_AT, type: "offshoot" }),
        stored({ swapId: S2, notice: "delivered", changedAt: CHANGED_AT, type: "plant" }),
      ],
      switches: calm,
    });
    await t.run(job(), now);
    t.switches.values.set(anna, open);
    await t.run(job(), now);
    expect(t.channel.sent).toHaveLength(1);
    expect(t.channel.sent[0]?.message.body).toBe(
      "2 geänderte Gegenangebote für deine Pflanzen und Ableger.",
    );
    expect(t.channel.sent[0]?.message.items).toHaveLength(2);
  });

  it("US-SOZ-10 a new request and a change held together are one count with the neutral text", async () => {
    const t = await setup({
      rows: [
        stored({ swapId: S1 }),
        stored({ swapId: S2, notice: "delivered", changedAt: CHANGED_AT }),
      ],
      switches: calm,
    });
    await t.run(job(), now);
    t.switches.values.set(anna, open);
    await t.run(job(), now);
    expect(t.channel.sent).toHaveLength(1);
    expect(t.channel.sent[0]?.message.body).toBe("2 Anfragen an dich sind neu oder geändert.");
  });
});

describe("US-SOZ-10 the text of a changed counter-offer", () => {
  const change = (over: Partial<DueSwapNotice> = {}): DueSwapNotice => ({
    swapId: S1,
    requesterId: "requester",
    otherName: "Anna",
    speciesGerman: "Monstera",
    speciesLatin: "Monstera deliciosa",
    type: "offshoot",
    newRequest: false,
    changedAt: CHANGED_AT,
    ...over,
  });

  it("US-SOZ-10 a single change says that the counter-offer was changed, with the requester and the species only", () => {
    const message = swapNoticeMessage([change()]);
    expect(message.body).toBe("Anna hat das Gegenangebot für deinen Ableger (Monstera) geändert.");
    expect(message.items[0]?.text).toBe(message.body);
  });

  it("US-SOZ-10 a change without a stored name says 'Ein Freund' and leaves out an unknown species (P-08)", () => {
    const message = swapNoticeMessage([
      change({ otherName: null, speciesGerman: null, speciesLatin: null, type: "plant" }),
    ]);
    expect(message.body).toBe("Ein Freund hat das Gegenangebot für deine Pflanze geändert.");
  });

  it("US-SOZ-10 a request and a change together name the count neutrally, and each item keeps its own sentence", () => {
    const message = swapNoticeMessage([
      change({ swapId: S1, newRequest: true, changedAt: null }),
      change({ swapId: S2, type: "cutting" }),
    ]);
    expect(message.body).toBe("2 Anfragen an dich sind neu oder geändert.");
    expect(message.items.map((i) => i.text)).toEqual([
      "Anna möchte deinen Ableger (Monstera).",
      "Anna hat das Gegenangebot für deinen Steckling (Monstera) geändert.",
    ]);
  });
});

const pausedSettings: ReminderSettings = {
  sendTime: "08:00",
  quietFrom: null,
  quietTo: null,
  paused: {},
  measurementDays: 30,
};
