// In-memory double of the postponement port (US-ENT-12). The decisions it counts for `since` are reported by the test
// through `noteDecision`, because the wishes of the double do not carry their creation time.
import type { Postponement, PostponementStore } from "./types";

interface Entry {
  readonly name: string;
  times: number;
  postponedAt: Date;
}

export class InMemoryPostponements implements PostponementStore {
  readonly writes = { postpone: 0 };
  private readonly records = new Map<string, Map<string, Entry>>();
  private readonly decisions = new Map<string, { name: string; at: Date }[]>();

  /** The Discover decision (Yes or No) of the account at `at`; it counts for `since` and for the recent decisions. */
  noteDecision(userId: string, name: string, at: Date): void {
    const list = this.decisions.get(userId) ?? [];
    list.push({ name, at });
    this.decisions.set(userId, list);
  }

  async postponed(userId: string): Promise<readonly Postponement[]> {
    const own = [...(this.records.get(userId)?.values() ?? [])];
    return own.map((r) => ({
      name: r.name,
      times: r.times,
      postponedAt: r.postponedAt,
      since: this.decisionsSince(userId, r.postponedAt, own),
    }));
  }

  async recentDecisions(userId: string, limit: number): Promise<readonly string[]> {
    const list = [...(this.decisions.get(userId) ?? [])].sort(
      (a, b) => b.at.getTime() - a.at.getTime(),
    );
    return list.slice(0, limit).map((d) => d.name);
  }

  async postpone(
    userId: string,
    values: { readonly name: string; readonly nameKey: string; readonly at: Date },
  ): Promise<void> {
    this.writes.postpone += 1;
    const own = this.records.get(userId) ?? new Map<string, Entry>();
    const old = own.get(values.nameKey);
    own.set(values.nameKey, {
      name: values.name,
      times: (old?.times ?? 0) + 1,
      postponedAt: values.at,
    });
    this.records.set(userId, own);
  }

  /** Decisions after `at` plus the other postponements after `at` (the same rule as the database adapter). */
  private decisionsSince(userId: string, at: Date, own: readonly Entry[]): number {
    const decided = (this.decisions.get(userId) ?? []).filter((d) => d.at > at).length;
    return decided + own.filter((r) => r.postponedAt > at).length;
  }
}
