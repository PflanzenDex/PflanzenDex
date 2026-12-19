import { describe, expect, it } from "vitest";
import type { JobRow } from "../../jobs";
import { InMemoryJobQueue } from "../../jobs/test-helpers";
import { InMemoryChannels, InMemoryReminders, RecordingChannel } from "../test-helpers";
import type { ReminderSettings } from "../types";
import {
  SWAP_NOTICE_JOB_TYPE,
  scheduleSwapNotices,
  swapNoticeHandler,
  swapNoticeMessage,
  type GiverSwapRow,
  type NoticeSwitches,
  type SwapNotice,
  type SwapNoticeStore,
  type SwapNoticeRoster,
} from "./swap-notice";

// US-SOZ-12 (issue 3000): the giver is told once about a swap request, when the request becomes visible (US-TAU-03).
// The notice names the requester's display name and the species, nothing else (P-05). Switches, pauses, calm mode and
// quiet hours hold it back as the daily reminder does (US-MON-01, US-MON-08, US-ACH-08); nothing is dropped (P-10).
const anna = "anna";
const ben = "ben";
const S1 = "11111111-1111-4111-8111-111111111111";
const S2 = "22222222-2222-4222-8222-222222222222";
const TZ = "Europe/Berlin";
const sub = { endpoint: "https://push.example/abc", p256dh: "k", auth: "a" };

/** The giver's row of request S1: an offshoot of a Monstera, requested by Anna. */
const requested = (over: Partial<GiverSwapRow> = {}): GiverSwapRow => ({
  status: "requested",
  otherName: "Anna",
  speciesGerman: "Monstera",
  speciesLatin: "Monstera deliciosa",
  type: "offshoot",
  notice: null,
  ...over,
});

class InMemoryNotices implements SwapNoticeStore {
  readonly rows = new Map<string, GiverSwapRow>();
  readonly settled: { userId: string; swapId: string; notice: SwapNotice }[] = [];

  key(userId: string, swapId: string) {
    return `${userId}|${swapId}`;
  }
  async find(userId: string, swapId: string) {
    return this.rows.get(this.key(userId, swapId)) ?? null;
  }
  async settle(userId: string, swapId: string, notice: SwapNotice) {
    const row = this.rows.get(this.key(userId, swapId));
    if (!row || row.notice !== null) return;
    this.rows.set(this.key(userId, swapId), { ...row, notice });
    this.settled.push({ userId, swapId, notice });
  }
}

class FixedSwitches {
  constructor(private readonly value: NoticeSwitches) {}
  async find(): Promise<NoticeSwitches> {
    return this.value;
  }
}

const job = (over: Partial<JobRow> = {}): JobRow => ({
  id: "j1",
  type: SWAP_NOTICE_JOB_TYPE,
  dedupeKey: `swap-notice:${S1}`,
  payload: { userId: anna, swapId: S1 },
  status: "running",
  attempts: 1,
  maxAttempts: 3,
  runAt: new Date("2026-10-10T20:00:00Z"),
  expiresAt: null,
  lastError: null,
  ...over,
});

/** 2026-10-10 20:00 UTC is 22:00 in Berlin (summer time). */
const now = new Date("2026-10-10T20:00:00Z");

function setup(
  over: {
    row?: GiverSwapRow | null;
    switches?: Partial<NoticeSwitches>;
    settings?: ReminderSettings;
  } = {},
) {
  const notices = new InMemoryNotices();
  if (over.row !== null) notices.rows.set(notices.key(anna, S1), over.row ?? requested());
  const reminders = new InMemoryReminders();
  if (over.settings) void reminders.saveSettings(anna, over.settings);
  const channels = new InMemoryChannels();
  const channel = new RecordingChannel();
  const switches = new FixedSwitches({
    timeZone: TZ,
    swapNotifications: true,
    calmMode: false,
    ...over.switches,
  });
  const run = swapNoticeHandler({ notices, switches, reminders, channels, channel });
  return { notices, reminders, channels, channel, run };
}

describe("US-SOZ-12 the giver is told once, when the request becomes visible", () => {
  it("US-SOZ-12 sends one notice that names the requester and the species, for a subscribed giver", async () => {
    const t = setup();
    await t.channels.add(anna, sub);
    await t.run(job(), now);
    expect(t.channel.sent).toHaveLength(1);
    const [sent] = t.channel.sent;
    expect(sent?.userId).toBe(anna);
    expect(sent?.message.body).toBe("Anna möchte deinen Ableger der Monstera.");
    expect(sent?.message.items).toEqual([
      expect.objectContaining({
        id: `swap:${S1}`,
        occasion: "swap",
        text: "Anna möchte deinen Ableger der Monstera.",
      }),
    ]);
    expect(t.notices.settled).toEqual([{ userId: anna, swapId: S1, notice: "delivered" }]);
  });

  it("US-SOZ-12 notifies once per request: a repeated run of the job sends nothing more", async () => {
    const t = setup();
    await t.channels.add(anna, sub);
    await t.run(job(), now);
    await t.run(job({ attempts: 2 }), now);
    expect(t.channel.sent).toHaveLength(1);
  });

  it("US-SOZ-12 takes nothing but the display name and the species into the text (P-05)", async () => {
    const t = setup({
      row: requested({ otherName: "Ben", speciesGerman: null, speciesLatin: "Pothos" }),
    });
    await t.channels.add(anna, sub);
    await t.run(job(), now);
    expect(t.channel.sent[0]?.message.body).toBe("Ben möchte deinen Ableger der Pothos.");
    const text = JSON.stringify(t.channel.sent[0]?.message);
    expect(text).not.toMatch(/Wunsch|Notiz|Gegen|Kennzeichen|Ruhe/);
  });

  it("US-SOZ-12 words the offer by its type: a cutting, a plant or an offshoot", () => {
    const base = { otherName: "Anna", speciesGerman: "Monstera", speciesLatin: null };
    expect(swapNoticeMessage({ ...base, type: "cutting" }, S1).body).toBe(
      "Anna möchte deinen Steckling der Monstera.",
    );
    expect(swapNoticeMessage({ ...base, type: "plant" }, S1).body).toBe(
      "Anna möchte deine Pflanze der Monstera.",
    );
    expect(swapNoticeMessage({ ...base, type: "offshoot" }, S1).body).toBe(
      "Anna möchte deinen Ableger der Monstera.",
    );
  });

  it("US-SOZ-12 says 'Ein Freund' without a stored name and leaves the species out when none is known (P-08)", () => {
    expect(
      swapNoticeMessage(
        { otherName: null, speciesGerman: null, speciesLatin: null, type: "cutting" },
        S1,
      ).body,
    ).toBe("Ein Freund möchte deinen Steckling.");
  });

  it("US-SOZ-12 a request undone or withdrawn before the job runs never notifies", async () => {
    const gone = setup({ row: null });
    await gone.channels.add(anna, sub);
    await gone.run(job(), now);
    expect(gone.channel.sent).toHaveLength(0);

    const withdrawn = setup({ row: requested({ status: "withdrawn" }) });
    await withdrawn.channels.add(anna, sub);
    await withdrawn.run(job(), now);
    expect(withdrawn.channel.sent).toHaveLength(0);
    expect(withdrawn.notices.settled).toEqual([{ userId: anna, swapId: S1, notice: "answered" }]);
  });

  it("US-SOZ-12 a request the giver already answered before the notice never notifies", async () => {
    const t = setup({ row: requested({ status: "accepted" }) });
    await t.channels.add(anna, sub);
    await t.run(job(), now);
    expect(t.channel.sent).toHaveLength(0);
    expect(t.notices.settled).toEqual([{ userId: anna, swapId: S1, notice: "answered" }]);
  });

  it("US-SOZ-12 respects the switch 'swap' of the profile (US-ACC-02): no notice, recorded as off", async () => {
    const t = setup({ switches: { swapNotifications: false } });
    await t.channels.add(anna, sub);
    await t.run(job(), now);
    expect(t.channel.sent).toHaveLength(0);
    expect(t.notices.settled).toEqual([{ userId: anna, swapId: S1, notice: "off" }]);
  });

  it("US-SOZ-12 respects calm mode (US-ACH-08, US-TAU-07): no push, recorded as calm", async () => {
    const t = setup({ switches: { calmMode: true } });
    await t.channels.add(anna, sub);
    await t.run(job(), now);
    expect(t.channel.sent).toHaveLength(0);
    expect(t.notices.settled).toEqual([{ userId: anna, swapId: S1, notice: "calm" }]);
  });

  it("US-SOZ-12 respects the pause of the occasion 'swap' through its last day (US-MON-08)", async () => {
    const paused = (until: string): ReminderSettings => ({
      sendTime: "08:00",
      quietFrom: null,
      quietTo: null,
      paused: { swap: until },
      measurementDays: 30,
    });
    const onPause = setup({ settings: paused("2026-10-10") });
    await onPause.channels.add(anna, sub);
    await onPause.run(job(), now);
    expect(onPause.channel.sent).toHaveLength(0);
    expect(onPause.notices.settled).toEqual([{ userId: anna, swapId: S1, notice: "paused" }]);

    const over = setup({ settings: paused("2026-10-09") });
    await over.channels.add(anna, sub);
    await over.run(job(), now);
    expect(over.channel.sent).toHaveLength(1);
  });

  it("US-SOZ-12 holds the notice in quiet hours and sends it at their end, never drops it (P-10)", async () => {
    const quiet: ReminderSettings = {
      sendTime: "08:00",
      quietFrom: "21:00",
      quietTo: "07:00",
      paused: {},
      measurementDays: 30,
    };
    const t = setup({ settings: quiet });
    await t.channels.add(anna, sub);
    await t.run(job(), now); // 22:00 Berlin: inside the quiet hours
    expect(t.channel.sent).toHaveLength(0);
    expect(t.notices.settled).toEqual([]);

    const morning = new Date("2026-10-11T06:00:00Z"); // 08:00 Berlin: after the quiet hours
    await t.run(job({ attempts: 1 }), morning);
    expect(t.channel.sent).toHaveLength(1);
    expect(t.notices.settled).toEqual([{ userId: anna, swapId: S1, notice: "delivered" }]);
  });

  it("US-SOZ-12 without a push subscription the request stays in the list and the notice is recorded as in_app", async () => {
    const t = setup();
    await t.run(job(), now);
    expect(t.channel.sent).toHaveLength(0);
    expect(t.notices.settled).toEqual([{ userId: anna, swapId: S1, notice: "in_app" }]);
  });

  it("US-SOZ-12 without a time zone nothing is guessed: the notice is recorded as in_app (NFR-08)", async () => {
    const t = setup({ switches: { timeZone: null } });
    await t.channels.add(anna, sub);
    await t.run(job(), now);
    expect(t.channel.sent).toHaveLength(0);
    expect(t.notices.settled).toEqual([{ userId: anna, swapId: S1, notice: "in_app" }]);
  });

  it("US-SOZ-12 a failing delivery is retried and only the last attempt marks the notice as failed", async () => {
    const t = setup();
    await t.channels.add(anna, sub);
    t.channel.failures = 2;
    await expect(t.run(job({ attempts: 1 }), now)).rejects.toThrow("channel down");
    expect(t.notices.settled).toEqual([]);
    await expect(t.run(job({ attempts: 3 }), now)).rejects.toThrow("channel down");
    expect(t.notices.settled).toEqual([{ userId: anna, swapId: S1, notice: "failed" }]);
  });
});

describe("US-SOZ-12 the scheduler orders one notice job per visible open request", () => {
  it("US-SOZ-12 orders the job once and merges the repeated tick into the open job", async () => {
    const queue = new InMemoryJobQueue();
    const roster: SwapNoticeRoster = {
      due: async () => [
        { userId: anna, swapId: S1 },
        { userId: anna, swapId: S2 },
      ],
    };
    expect(await scheduleSwapNotices({ roster, queue }, now)).toBe(2);
    expect(await scheduleSwapNotices({ roster, queue }, now)).toBe(0);
  });
});

describe("US-SOZ-12 the message belongs to the giver only", () => {
  it("US-SOZ-12 a notice for another account's request is not built from this row", () => {
    const message = swapNoticeMessage(requested({ otherName: ben }), S1);
    expect(message.body).toContain(ben);
    expect(message.items[0]?.nextAction).toBe("Antworte unter „Anfragen“ in der Tauschbörse.");
  });
});
