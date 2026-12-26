import type {
  PrivacySwitch,
  SharedFact,
  SharedFacts,
  SharedPhotos,
  SharingRow,
  SharingRowSince,
  SharingStore,
  SpecimenFact,
  SpecimenLookup,
} from "./types";

/** In-memory adapters for tests only; the real ones live in `db` and the app root. */
export class InMemorySharing implements SharingStore {
  /** `owner:specimen` -> photos */
  readonly rows = new Map<string, boolean>();
  writes = 0;
  /** Pairs that are confirmed friends, as `viewer>owner`. */
  readonly friends = new Set<string>();
  /** When a specimen was shared (`owner:specimen`) and when a friendship started (`viewer>owner`), as ISO instants. */
  readonly sharedAt = new Map<string, string>();
  readonly friendsSince = new Map<string, string>();
  now = "2026-10-01T00:00:00.000Z";

  async set(userId: string, specimenId: string, shared: boolean, photos: boolean) {
    await this.setMany(userId, [specimenId], shared, photos);
  }

  async setMany(userId: string, ids: readonly string[], shared: boolean, photos: boolean) {
    this.writes += 1;
    for (const id of ids)
      if (shared) {
        this.rows.set(`${userId}:${id}`, photos);
        if (!this.sharedAt.has(`${userId}:${id}`)) this.sharedAt.set(`${userId}:${id}`, this.now);
      } else this.rows.delete(`${userId}:${id}`);
  }

  /** Like the database: a row that exists keeps its photo choice (`on conflict do nothing`). */
  async shareMany(userId: string, ids: readonly string[]) {
    this.writes += 1;
    for (const id of ids) {
      const key = `${userId}:${id}`;
      if (this.rows.has(key)) continue;
      this.rows.set(key, false);
      if (!this.sharedAt.has(key)) this.sharedAt.set(key, this.now);
    }
  }

  /** One statement like the database: `false` and no write when the specimen is not shared. */
  async setPhotos(userId: string, specimenId: string, photos: boolean): Promise<boolean> {
    const key = `${userId}:${specimenId}`;
    if (!this.rows.has(key)) return false;
    this.writes += 1;
    this.rows.set(key, photos);
    return true;
  }

  async list(userId: string): Promise<readonly SharingRow[]> {
    return this.of(userId);
  }

  async sharedBy(userId: string, ownerId: string): Promise<readonly SharingRow[]> {
    return this.friends.has(`${userId}>${ownerId}`) ? this.of(ownerId) : [];
  }

  async sharedBySince(userId: string, ownerId: string): Promise<readonly SharingRowSince[]> {
    if (!this.friends.has(`${userId}>${ownerId}`)) return [];
    const start = this.friendsSince.get(`${userId}>${ownerId}`) ?? "1970-01-01T00:00:00.000Z";
    return this.of(ownerId).map((r) => {
      const shared = this.sharedAt.get(`${ownerId}:${r.specimenId}`) ?? start;
      return { ...r, visibleSince: shared > start ? shared : start };
    });
  }

  private of(owner: string): SharingRow[] {
    return [...this.rows]
      .filter(([k]) => k.startsWith(`${owner}:`))
      .map(([k, photos]) => ({ specimenId: k.slice(owner.length + 1), photos }));
  }
}

export class InMemorySpecimens implements SpecimenLookup {
  constructor(private readonly byOwner: Readonly<Record<string, readonly SpecimenFact[]>>) {}
  async find(userId: string, id: string) {
    return this.byOwner[userId]?.find((s) => s.id === id) ?? null;
  }
  async list(userId: string) {
    return this.byOwner[userId] ?? [];
  }
}

export class InMemoryPrivacy implements PrivacySwitch {
  readonly on = new Set<string>();
  async everythingPrivate(userId: string) {
    return this.on.has(userId);
  }
}

/** Facts per specimen id; a specimen id that is missing is left out like an archived one. */
export class InMemoryFacts implements SharedFacts {
  constructor(private readonly table: Readonly<Record<string, SharedFact>>) {}
  async describe(_ownerId: string, ids: readonly string[]) {
    return ids.flatMap((id) => (this.table[id] ? [this.table[id]] : []));
  }
}

/** The stored photo name per `owner:specimen`; counts the reads, so a test proves a private photo is never asked for. */
export class InMemorySharedPhotos implements SharedPhotos {
  readonly names = new Map<string, string>();
  readonly asked: string[][] = [];
  async of(ownerId: string, specimenIds: readonly string[]) {
    this.asked.push([...specimenIds]);
    return new Map(
      specimenIds.flatMap((id) => {
        const name = this.names.get(`${ownerId}:${id}`);
        return name === undefined ? [] : [[id, name] as const];
      }),
    );
  }
}
