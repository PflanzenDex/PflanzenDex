import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  AchievementSettingsPostgres,
  findOrCreateAccount,
  migrate,
  openFixturePool,
  openOwnerPool,
  withAccount,
} from "@pflanzendex/db";
import { SwapNoticeSwitchesPostgres } from "./swap-notice-switches";

// US-SOZ-12 (issue 3000): the switches of the swap notice are read for the giver's own account (real PostgreSQL,
// `make db-up`): the profile switch `swap` (US-ACC-02), the time zone (NFR-08) and calm mode (US-TAU-07).
let owner: Pool;
let admin: Pool;
const subjects: string[] = [];

async function account(): Promise<string> {
  const subject = `swap-notice-${randomUUID()}`;
  subjects.push(subject);
  const id = await findOrCreateAccount(owner, subject);
  // The profile row (`account_data`) is not created with the account: the switches read it, so the test creates it.
  await withAccount(owner, id, (c) =>
    c.query("insert into account_data (account_id, email) values ($1, $2)", [
      id,
      `${id}@example.test`,
    ]),
  );
  return id;
}

beforeAll(async () => {
  owner = openOwnerPool();
  admin = openFixturePool();
  await migrate(owner);
});
afterAll(async () => {
  await admin.query("delete from account where subject = any($1)", [subjects]);
  await owner.end();
  await admin.end();
});

describe("US-SOZ-12 the switches of the swap notice come from the giver's own account", () => {
  it("US-SOZ-12 an account with the switch on, a time zone and no calm mode reads them as on (P-04)", async () => {
    const id = await account();
    await withAccount(owner, id, (c) =>
      c.query(
        `update account_data set time_zone = 'Europe/Berlin', notification_settings = '{"swap": true}'::jsonb`,
      ),
    );
    const switches = new SwapNoticeSwitchesPostgres(owner);
    expect(await switches.find(id)).toEqual({
      timeZone: "Europe/Berlin",
      swapNotifications: true,
      calmMode: false,
    });
  });

  it("US-SOZ-12 the profile switch 'swap' off and calm mode on are read as off and calm (US-ACC-02, US-TAU-07)", async () => {
    const id = await account();
    await withAccount(owner, id, (c) =>
      c.query(`update account_data set notification_settings = '{"swap": false}'::jsonb`),
    );
    await new AchievementSettingsPostgres(owner).setCalmMode(id, true);
    const switches = await new SwapNoticeSwitchesPostgres(owner).find(id);
    expect(switches).toMatchObject({ swapNotifications: false, calmMode: true });
  });

  it("US-SOZ-12 an account without a time zone gets none guessed (NFR-08)", async () => {
    const id = await account();
    await withAccount(owner, id, (c) => c.query(`update account_data set time_zone = null`));
    const switches = await new SwapNoticeSwitchesPostgres(owner).find(id);
    expect(switches.timeZone).toBeNull();
  });
});
