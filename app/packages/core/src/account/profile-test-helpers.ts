import {
  defaultNotifications,
  KEYBOARD_SHORTCUT_DEFAULT,
  MOTION_DEFAULT,
  REPLENISH_BUFFER_LIMITS,
  type AccountProfile,
  type ProfileChanges,
  type ProfileStore,
} from "./profile";

/** In-memory adapter for tests only; the real adapter lives in `db`. `known` are the accounts with a data row. */
export class InMemoryProfiles implements ProfileStore {
  readonly rows = new Map<string, AccountProfile>();
  writes = 0;
  /** The account of every write, in order: shows which account an operation really wrote for. */
  readonly writtenFor: string[] = [];

  constructor(known: readonly string[]) {
    for (const id of known)
      this.rows.set(id, {
        displayName: null,
        timeZone: null,
        everythingPrivate: false,
        noRecommendations: false,
        notifications: defaultNotifications(),
        replenishBuffer: REPLENISH_BUFFER_LIMITS.default,
        rarityConsent: false,
        positionThresholds: null,
        keyboardShortcuts: KEYBOARD_SHORTCUT_DEFAULT,
        motion: MOTION_DEFAULT,
      });
  }

  async find(userId: string): Promise<AccountProfile | null> {
    return this.rows.get(userId) ?? null;
  }

  async update(userId: string, changes: ProfileChanges): Promise<AccountProfile | null> {
    const stored = this.rows.get(userId);
    if (!stored) return null;
    this.writes += 1;
    this.writtenFor.push(userId);
    const saved = {
      ...changes,
      displayName: changes.displayName ?? stored.displayName,
      replenishBuffer: changes.replenishBuffer ?? stored.replenishBuffer,
      rarityConsent: changes.rarityConsent ?? stored.rarityConsent,
      positionThresholds: changes.positionThresholds ?? stored.positionThresholds,
      keyboardShortcuts: changes.keyboardShortcuts ?? stored.keyboardShortcuts,
      motion: changes.motion ?? stored.motion,
    };
    this.rows.set(userId, saved);
    return saved;
  }
}
