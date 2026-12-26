// In-memory day log of the swap notice cap for tests (US-SOZ-12, issue 3015); the PostgreSQL adapter lives in `db`.
import type { SwapPushDays } from "./swap-notice-cap";

/** The last push day per giver and requester, as the adapter keeps it: one record per pair. */
export class InMemorySwapPushDays implements SwapPushDays {
  readonly days = new Map<string, string>();

  async pushedTo(userId: string, day: string): Promise<readonly string[]> {
    return [...this.days]
      .filter(([key, d]) => key.startsWith(`${userId}|`) && d === day)
      .map(([key]) => key.slice(userId.length + 1));
  }

  async recordPush(userId: string, requesterIds: readonly string[], day: string): Promise<void> {
    for (const requester of requesterIds) this.days.set(`${userId}|${requester}`, day);
  }
}
