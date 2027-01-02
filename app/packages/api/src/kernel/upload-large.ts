/** After a reservation above the account share ends, the account's next one waits twice the time the last was held. */
export const LARGE_COOLDOWN_FACTOR = 2;
const MS_PER_SECOND = 1_000;

/**
 * Per account, at most one reservation above the account share is held or waiting, and after one ends the next one
 * waits for the cool-down (NFR-12, issue 3437). One account that repeats large uploads cannot keep the budget from the
 * others: its second large request is refused at once.
 */
export interface LargeLedger {
  /** Claims the account's large slot. Returns the Retry-After in seconds of a refusal, undefined when it may queue. */
  claim(account: string, now: number): number | undefined;
  /** Frees the slot of a large request that leaves the queue without a reservation (timeout, abort, full queue). */
  unclaim(account: string): void;
  /** A reservation of `account` ended after `heldMs`; its next large one waits until twice that has passed. */
  ended(account: string, now: number, heldMs: number): void;
}

export function createLargeLedger(retryAfterSeconds: number): LargeLedger {
  const active = new Set<string>();
  const coolUntil = new Map<string, number>();
  return {
    claim(account, now) {
      if (active.has(account)) return retryAfterSeconds;
      const until = coolUntil.get(account);
      if (until !== undefined && until > now) {
        return Math.max(1, Math.ceil((until - now) / MS_PER_SECOND));
      }
      active.add(account);
      return undefined;
    },
    unclaim(account) {
      active.delete(account);
    },
    ended(account, now, heldMs) {
      active.delete(account);
      for (const [other, at] of coolUntil) if (at <= now) coolUntil.delete(other);
      coolUntil.set(account, now + LARGE_COOLDOWN_FACTOR * heldMs);
    },
  };
}
