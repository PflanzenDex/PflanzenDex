import type { NoticeSwitches, NoticeSwitchSource } from "@pflanzendex/core";
import { AchievementSettingsPostgres, ProfilePostgres } from "@pflanzendex/db";
import type { Pool } from "pg";

// US-SOZ-12 (issue 3000): the switches that decide over the swap notice, read for the giver's own account: the profile's
// switch `swap` (US-ACC-02, no row or no entry means on, as the Today list reads it), the time zone of the profile
// (NFR-08) and calm mode (US-TAU-07: no push). Each call is for the account `userId` only (P-04).
export class SwapNoticeSwitchesPostgres implements NoticeSwitchSource {
  private readonly profiles: ProfilePostgres;
  private readonly calm: AchievementSettingsPostgres;

  constructor(pool: Pool) {
    this.profiles = new ProfilePostgres(pool);
    this.calm = new AchievementSettingsPostgres(pool);
  }

  async find(userId: string): Promise<NoticeSwitches> {
    const profile = await this.profiles.find(userId);
    const calm = await this.calm.find(userId);
    return {
      timeZone: profile?.timeZone ?? null,
      swapNotifications: profile?.notifications.swap !== false,
      calmMode: calm?.calmMode === true,
    };
  }
}
