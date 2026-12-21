// The stock per target zone and its port (FR-LIC-04, US-LIC-02): the types of the candidate list, moved out of `types.ts`.

/** Stock of one target zone (zones 2 to 4): the number of active specimens that count there (FR-LIC-04). */
export interface ZoneStock {
  readonly zoneId: string;
  readonly name: string;
  readonly count: number;
}

/**
 * Port "stock per light zone": zones 2 to 4 of the account in zone order, also with count 0. The app root implements
 * it from the light distribution of `collection` (US-LIC-02); the wishlist never counts specimens itself.
 */
export interface ZoneStockSource {
  stock(userId: string): Promise<readonly ZoneStock[]>;
  /** The zones of the account that do not count (the cutting light); only used to name them in hints (FR-WUN-03). */
  uncounted?(userId: string): Promise<readonly OutsideZone[]>;
  /**
   * The buffer of open candidates per zone the account wants (US-WUN-02, account setting of US-ACC-02); without this
   * method the default applies.
   */
  buffer?(userId: string): Promise<number>;
}

/** A zone that is not among zones 2 to 4 (the cutting light, FR-LIC-02). */
export interface OutsideZone {
  readonly zoneId: string;
  readonly name: string;
}
