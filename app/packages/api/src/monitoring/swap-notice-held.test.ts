import { randomUUID } from "node:crypto";
import {
  SWAP_NOTICE_JOB_TYPE,
  swapNoticeHandler,
  type JobRow,
  type ReminderChannel,
  type ReminderMessage,
} from "@pflanzendex/core";
import {
  AchievementSettingsPostgres,
  ChannelsPostgres,
  FIXTURE_SPECIES_ID,
  FriendsPostgres,
  OffersPostgres,
  RemindersPostgres,
  SharingPostgres,
  SpecimenPostgres,
  SwapNoticePostgres,
  SwapNoticeRosterPostgres,
  SwapPushDaysPostgres,
  SwapsPostgres,
  findOrCreateAccount,
  migrate,
  openFixturePool,
  openOwnerPool,
  withAccount,
} from "@pflanzendex/db";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SwapNoticeSwitchesPostgres } from "./swap-notice-switches";

// US-SOZ-12 (issue 3000, owner decisions 2026-12-19) on real PostgreSQL (`make db-up`): a notice held by a pause, calm
// mode or the switch `swap` is sent later, once the hold ends; several held requests become one push with a count; a
// request withdrawn while held is never sent; each request is sent once; the requester's own settings hold nothing of
// the giver's notice (P-04). The api composes the modules here (the roster, the switches, the reminder settings, the
// push subscriptions and the outcome), so the held cases live here and not in `db` (AB-9).

let owner: Pool;
let admin: Pool; // superuser fixture pool: reads the giver's rows and deletes the accounts of the test
const subjects: string[] = [];
// The account that owns the fixture species (`FIXTURE_SPECIES_ACCOUNT` in db/src/fixtures.ts, not exported).
const FIXTURE_SPECIES_ACCOUNT = "00000000-0000-4000-8000-00000000fa02";
const TZ = "Europe/Berlin";
const SUB = { endpoint: "https://push.example/abc", p256dh: "k", auth: "a" };
const UNTIL_FAR = "2999-12-31";
const ago = (ms: number) => new Date(Date.now() - ms);
const now = () => new Date();
// Friend codes use the Crockford alphabet of the friends module (no I, L, O, U); hex digits map into it.
const CODE_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const newCode = () =>
  Array.from(
    randomUUID().replace(/-/g, "").slice(0, 24),
    (c) => CODE_ALPHABET[parseInt(c, 16)],
  ).join("");

interface Pair {
  readonly giver: string;
  readonly requester: string;
}

type OfferType = "cutting" | "plant" | "offshoot";

/** The push channel of a test: what would have been sent to a device. */
class Pushes implements ReminderChannel {
  readonly sent: { userId: string; message: ReminderMessage }[] = [];
  async send(userId: string, message: ReminderMessage): Promise<void> {
    this.sent.push({ userId, message });
  }
}

/** An account with its profile row (`account_data`, created by the profile flow, not with the account). */
async function account(name: string): Promise<string> {
  const subject = `swap-notice-held-${randomUUID()}`;
  subjects.push(subject);
  const id = await findOrCreateAccount(owner, subject);
  await withAccount(owner, id, (c) =>
    c.query("insert into account_data (account_id, email, display_name) values ($1, $2, $3)", [
      id,
      `${id}@example.test`,
      name,
    ]),
  );
  return id;
}

/** Two accounts, befriended: the giver has a time zone and one push subscription; the requester is "Anna". */
async function pair(): Promise<Pair> {
  const giver = await account(`Gerd ${randomUUID().slice(0, 4)}`);
  const requester = await account("Anna");
  await withAccount(owner, giver, (c) => c.query("update account_data set time_zone = $1", [TZ]));
  expect(await new ChannelsPostgres(owner).add(giver, SUB)).toBe("added");
  await befriend(giver, requester);
  return { giver, requester };
}

async function befriend(a: string, b: string): Promise<void> {
  const friends = new FriendsPostgres(owner);
  const code = newCode();
  await friends.createCode(a, { code, expiresAt: new Date(Date.now() + 86_400_000).toISOString() });
  await friends.requestWithCode(b, code);
  const id = (await friends.openRequests(a))[0]?.id as string;
  await friends.answer(a, id, true);
}

/**
 * The species every test specimen uses: the fixture species of the db suite, inserted here if it is not there yet. The
 * catalog is written by the superuser fixture pool only (the species table is not writable for the application role).
 */
async function ensureSpecies(): Promise<void> {
  // The same three statements as `createFixtureSpeciesAt` (db/src/fixtures.ts), each repeatable on its own.
  await admin.query("insert into account (id) values ($1) on conflict do nothing", [
    FIXTURE_SPECIES_ACCOUNT,
  ]);
  await admin.query(
    `insert into review_case (account_id, object_kind, object_id, status)
     values ($1, 'species', $2, 'proposal') on conflict do nothing`,
    [FIXTURE_SPECIES_ACCOUNT, FIXTURE_SPECIES_ID],
  );
  await admin.query(
    `insert into species (id, genus, latin_name, difficulty, standard_level, light_demand_lux,
       growth_measure, etiolation_signs, success_criteria, created_by)
     values ($1, 'Fixtureus', 'Fixtureus tenant_test', 1, 2, 100, 'height', 'v', 'e', 'user')
     on conflict do nothing`,
    [FIXTURE_SPECIES_ID],
  );
}

/** An open offer of the giver, shared with friends (the precondition of a request, US-SOZ-08). */
async function offer(p: Pair, name: string, type: OfferType = "cutting"): Promise<string> {
  const specimen = await new SpecimenPostgres(owner).create(p.giver, {
    speciesId: FIXTURE_SPECIES_ID,
    name,
    marker: null,
    locationId: null,
    caughtAt: "2026-10-03",
  });
  if (typeof specimen === "string") throw new Error(specimen);
  await new SharingPostgres(owner).set(p.giver, specimen.id, true, false);
  const o = (await new OffersPostgres(owner).create(p.giver, {
    specimenId: specimen.id,
    type,
    mode: "swap",
    wish: null,
    note: null,
  })) as { id: string };
  return o.id;
}

/** The requester asks for the offer; the giver sees it from `visibleFrom` on (US-TAU-03). */
async function request(p: Pair, offerId: string, visibleFrom: Date): Promise<string> {
  const r = await new SwapsPostgres(owner).request(
    p.requester,
    offerId,
    { specimenId: null, text: "Gern" },
    visibleFrom.toISOString(),
  );
  if (!r.swapId) throw new Error(`request refused: ${r.outcome}`);
  return r.swapId;
}

/** A request the giver can see now, of the given kind. */
const openRequest = async (p: Pair, name: string, type: OfferType = "cutting"): Promise<string> =>
  request(p, await offer(p, name, type), ago(60_000));

/** The reminder settings with the occasion `swap` paused until `until` (inclusive), or with no pause. */
async function pauseSwap(userId: string, until: string | null): Promise<void> {
  await new RemindersPostgres(owner).saveSettings(userId, {
    sendTime: "08:00",
    quietFrom: null,
    quietTo: null,
    paused: until === null ? {} : { swap: until },
    measurementDays: 30,
  });
}

/** The profile switch `swap` (US-ACC-02): the notification settings of the profile row. */
async function setSwitch(userId: string, on: boolean): Promise<void> {
  await withAccount(owner, userId, (c) =>
    c.query("update account_data set notification_settings = $1::jsonb", [
      JSON.stringify({ swap: on }),
    ]),
  );
}

/** The outcome on the giver's row, read as the owner (the row is the giver's, P-04). */
async function noticeOf(giver: string, swapId: string): Promise<string | null> {
  const r = await admin.query<{ notice: string | null }>(
    `select visible_notice as notice from swap where swap_id = $1 and role = 'giver' and account_id = $2`,
    [swapId, giver],
  );
  return r.rows[0]?.notice ?? null;
}

/** The species the notice names: the German name, else the Latin one (as `core` words it). */
async function speciesOf(giver: string, swapId: string): Promise<string | null> {
  const r = await admin.query<{ species: string | null }>(
    `select coalesce(species_german, species_latin) as species from swap
      where swap_id = $1 and role = 'giver' and account_id = $2`,
    [swapId, giver],
  );
  return r.rows[0]?.species ?? null;
}

/**
 * One worker tick for the accounts of the test: the roster names the accounts with a due request, and each of them gets
 * its job run by the real handler over the real adapters (the job queue is left out; the handler is what decides).
 */
async function tick(at: Date, channel: Pushes, ids: readonly string[]): Promise<void> {
  const handler = swapNoticeHandler({
    notices: new SwapNoticePostgres(owner),
    switches: new SwapNoticeSwitchesPostgres(owner),
    reminders: new RemindersPostgres(owner),
    channels: new ChannelsPostgres(owner),
    channel,
    pushDays: new SwapPushDaysPostgres(owner),
  });
  for (const userId of await new SwapNoticeRosterPostgres(owner).due(at)) {
    if (!ids.includes(userId)) continue;
    const job: JobRow = {
      id: `job-${userId}`,
      type: SWAP_NOTICE_JOB_TYPE,
      dedupeKey: `swap-notice:${userId}`,
      payload: { userId },
      status: "running",
      attempts: 1,
      maxAttempts: 3,
      runAt: at,
      expiresAt: null,
      lastError: null,
    };
    await handler(job, at);
  }
}

beforeAll(async () => {
  owner = openOwnerPool();
  admin = openFixturePool();
  await migrate(owner);
  await ensureSpecies();
});
afterAll(async () => {
  await admin.query("delete from account where subject = any($1)", [subjects]);
  await owner.end();
  await admin.end();
});

describe("US-SOZ-12 a held request is sent later, once the giver can receive pushes again", () => {
  it("US-SOZ-12 a request held by a pause of the swap occasion is sent once the pause has ended", async () => {
    const p = await pair();
    const swapId = await openRequest(p, "Pause");
    const channel = new Pushes();
    await pauseSwap(p.giver, UNTIL_FAR);
    await tick(now(), channel, [p.giver]);
    expect(channel.sent).toHaveLength(0);
    expect(await noticeOf(p.giver, swapId)).toBeNull();

    await pauseSwap(p.giver, null);
    await tick(now(), channel, [p.giver]);
    await tick(now(), channel, [p.giver]);
    expect(channel.sent).toHaveLength(1);
    const species = await speciesOf(p.giver, swapId);
    expect(channel.sent[0]?.message.body).toBe(
      `Anna möchte deinen Steckling${species ? ` (${species})` : ""}.`,
    );
    expect(await noticeOf(p.giver, swapId)).toBe("delivered");
  });

  it("US-SOZ-12 a request held by calm mode is sent once calm mode has ended", async () => {
    const p = await pair();
    const swapId = await openRequest(p, "Ruhe", "plant");
    const channel = new Pushes();
    await new AchievementSettingsPostgres(owner).setCalmMode(p.giver, true);
    await tick(now(), channel, [p.giver]);
    expect(channel.sent).toHaveLength(0);
    expect(await noticeOf(p.giver, swapId)).toBeNull();

    await new AchievementSettingsPostgres(owner).setCalmMode(p.giver, false);
    await tick(now(), channel, [p.giver]);
    expect(channel.sent).toHaveLength(1);
    expect(channel.sent[0]?.message.body).toMatch(/^Anna möchte deine Pflanze/);
    expect(await noticeOf(p.giver, swapId)).toBe("delivered");
  });

  it("US-SOZ-12 a request held by the switch swap off (US-ACC-02) is sent once the switch is on again", async () => {
    const p = await pair();
    const swapId = await openRequest(p, "Schalter", "offshoot");
    const channel = new Pushes();
    await setSwitch(p.giver, false);
    await tick(now(), channel, [p.giver]);
    expect(channel.sent).toHaveLength(0);
    expect(await noticeOf(p.giver, swapId)).toBeNull();

    await setSwitch(p.giver, true);
    await tick(now(), channel, [p.giver]);
    expect(channel.sent).toHaveLength(1);
    expect(channel.sent[0]?.message.body).toMatch(/^Anna möchte deinen Ableger/);
    expect(await noticeOf(p.giver, swapId)).toBe("delivered");
  });

  it("US-SOZ-12 a request withdrawn while held is never sent, and the open one still is", async () => {
    const p = await pair();
    const gone = await openRequest(p, "Zurueckgezogen", "cutting");
    const open = await openRequest(p, "Offen", "plant");
    const channel = new Pushes();
    await new AchievementSettingsPostgres(owner).setCalmMode(p.giver, true);
    await tick(now(), channel, [p.giver]);
    const withdrawn = await new SwapsPostgres(owner).answer(p.requester, gone, {
      action: "withdraw",
      reason: null,
      proposal: null,
    });
    expect(withdrawn.outcome).toBe("ok");
    await new AchievementSettingsPostgres(owner).setCalmMode(p.giver, false);
    await tick(now(), channel, [p.giver]);
    expect(channel.sent).toHaveLength(1);
    expect(channel.sent[0]?.message.body).toMatch(/^Anna möchte deine Pflanze/);
    expect(await noticeOf(p.giver, gone)).toBeNull();
    expect(await noticeOf(p.giver, open)).toBe("delivered");
  });

  it("US-SOZ-12 several held requests become one combined push with a count, not one push each", async () => {
    const p = await pair();
    const ids = [
      await openRequest(p, "Eins", "cutting"),
      await openRequest(p, "Zwei", "plant"),
      await openRequest(p, "Drei", "offshoot"),
    ];
    const channel = new Pushes();
    await pauseSwap(p.giver, UNTIL_FAR);
    await tick(now(), channel, [p.giver]);
    await pauseSwap(p.giver, null);
    await tick(now(), channel, [p.giver]);
    expect(channel.sent).toHaveLength(1);
    expect(channel.sent[0]?.message.body).toBe(
      "3 neue Anfragen für deine Stecklinge, Pflanzen und Ableger.",
    );
    expect(channel.sent[0]?.message.items).toHaveLength(3);
    for (const id of ids) expect(await noticeOf(p.giver, id)).toBe("delivered");
  });

  it("US-SOZ-12 a held notice is sent once only: later ticks after the release send nothing more", async () => {
    const p = await pair();
    await openRequest(p, "Einmal");
    const channel = new Pushes();
    await new AchievementSettingsPostgres(owner).setCalmMode(p.giver, true);
    await tick(now(), channel, [p.giver]);
    await new AchievementSettingsPostgres(owner).setCalmMode(p.giver, false);
    await tick(now(), channel, [p.giver]);
    await tick(now(), channel, [p.giver]);
    expect(channel.sent).toHaveLength(1);
    expect(await new SwapNoticeRosterPostgres(owner).due(now())).not.toContain(p.giver);
  });

  it("US-SOZ-12 the requester's own calm mode or pause never holds the giver's notice, and the requester gets none (P-04)", async () => {
    const p = await pair();
    await openRequest(p, "Fremd");
    const channel = new Pushes();
    await new AchievementSettingsPostgres(owner).setCalmMode(p.requester, true);
    await pauseSwap(p.requester, UNTIL_FAR);
    await tick(now(), channel, [p.giver, p.requester]);
    expect(channel.sent.map((s) => s.userId)).toEqual([p.giver]);
  });
});

// US-SOZ-12 (the daily cap, issue 3015): a requester is pushed at most once per giver's local day. A later request of the
// same requester that day is settled in the app, also after a withdraw and a new request; another requester still pushes;
// the next local day pushes again. The cap is kept by the api composition (`pushDays` over the real adapter).
describe("US-SOZ-12 the daily cap: one swap push per requester and giver day", () => {
  const withdraw = async (requester: string, swapId: string): Promise<string> =>
    (
      await new SwapsPostgres(owner).answer(requester, swapId, {
        action: "withdraw",
        reason: null,
        proposal: null,
      })
    ).outcome;

  it("US-SOZ-12 a requester pushed today is settled in the app again after a withdraw and a new request for the same offer", async () => {
    const p = await pair();
    const o = await offer(p, "Erneut", "cutting");
    const channel = new Pushes();
    const first = await request(p, o, ago(60_000));
    await tick(now(), channel, [p.giver]);
    expect(channel.sent).toHaveLength(1);
    expect(await noticeOf(p.giver, first)).toBe("delivered");

    expect(await withdraw(p.requester, first)).toBe("ok");
    const second = await request(p, o, ago(60_000));
    await tick(now(), channel, [p.giver]);
    expect(channel.sent).toHaveLength(1);
    expect(await noticeOf(p.giver, second)).toBe("in_app");
  });

  it("US-SOZ-12 a requester pushed today is settled in the app again after a withdraw and a new request for another offer", async () => {
    const p = await pair();
    const first = await openRequest(p, "Erste", "plant");
    const channel = new Pushes();
    await tick(now(), channel, [p.giver]);
    expect(channel.sent).toHaveLength(1);

    expect(await withdraw(p.requester, first)).toBe("ok");
    const other = await openRequest(p, "Zweite", "offshoot");
    await tick(now(), channel, [p.giver]);
    expect(channel.sent).toHaveLength(1);
    expect(await noticeOf(p.giver, other)).toBe("in_app");
  });

  it("US-SOZ-12 a requester pushed today does not push again, but another requester of the same day still does", async () => {
    const p = await pair();
    const ben = await account("Ben");
    await befriend(p.giver, ben);
    const channel = new Pushes();
    await openRequest(p, "Anna eins", "plant");
    await tick(now(), channel, [p.giver]);
    expect(channel.sent).toHaveLength(1);

    const again = await openRequest(p, "Anna zwei", "plant");
    const benSwap = await request(
      { giver: p.giver, requester: ben },
      await offer(p, "Ben", "offshoot"),
      ago(60_000),
    );
    await tick(now(), channel, [p.giver]);
    expect(channel.sent).toHaveLength(2);
    expect(channel.sent[1]?.message.body).toMatch(/^Ben möchte deinen Ableger/);
    expect(await noticeOf(p.giver, benSwap)).toBe("delivered");
    expect(await noticeOf(p.giver, again)).toBe("in_app");
  });

  it("US-SOZ-12 the next local day of the giver pushes again to a requester pushed the day before", async () => {
    const p = await pair();
    const channel = new Pushes();
    await openRequest(p, "Morgen eins", "cutting");
    await tick(now(), channel, [p.giver]);
    expect(channel.sent).toHaveLength(1);

    const later = await openRequest(p, "Morgen zwei", "cutting");
    // 36 h is always a later local calendar day of the giver (a day has 23 to 25 h), so the cap starts afresh.
    await tick(new Date(Date.now() + 36 * 3_600_000), channel, [p.giver]);
    expect(channel.sent).toHaveLength(2);
    expect(await noticeOf(p.giver, later)).toBe("delivered");
  });
});
