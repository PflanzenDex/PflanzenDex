import { REPLENISH_BUFFER } from "./hints/replenishment";
import type { OutsideZone, ZoneStock, ZoneStockSource } from "./types";

/** Stock per zone and account for tests only (the real source is the light distribution of `collection`). */
export class ZoneStockStub implements ZoneStockSource {
  readonly calls: string[] = [];

  constructor(
    private readonly table: Readonly<Record<string, readonly ZoneStock[]>>,
    private readonly outside: Readonly<Record<string, readonly OutsideZone[]>> = {},
    /** The buffer per account (US-WUN-02); an account without an entry has none stored. */
    private readonly buffers: Readonly<Record<string, number>> = {},
    /** The zone numbers with an undecided catalog species per account (US-ENT-07); an account without an entry has none. */
    private readonly discoverables: Readonly<Record<string, readonly number[]>> = {},
  ) {}

  async buffer(userId: string): Promise<number> {
    return this.buffers[userId] ?? REPLENISH_BUFFER;
  }

  async discoverable(userId: string): Promise<readonly number[]> {
    return this.discoverables[userId] ?? [];
  }

  async uncounted(userId: string): Promise<readonly OutsideZone[]> {
    return this.outside[userId] ?? [];
  }

  async stock(userId: string): Promise<readonly ZoneStock[]> {
    this.calls.push(userId);
    return this.table[userId] ?? [];
  }
}
