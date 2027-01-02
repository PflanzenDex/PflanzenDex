// Substrate components and my stock (US-SUB-01, DM-SUB-01, DM-SUB-02). Ports for persistence; adapters live in `db`.
import { EQUIPMENT_LIMITS, type SupplyLevel } from "../../store/types";

/** How well a component drains and how much water it holds (DM-SUB-01). */
export const SUBSTRATE_LEVELS = ["low", "medium", "high"] as const;
export type SubstrateLevel = (typeof SUBSTRATE_LEVELS)[number];

/** How fast a component breaks down (DM-SUB-01). */
export const BREAKDOWN_RATES = ["stable", "slow", "fast"] as const;
export type BreakdownRate = (typeof BREAKDOWN_RATES)[number];

/** A property of a component, always with the source that states it and the date it was read (P-08, FR-SUB-02). */
export interface Sourced<T> {
  readonly value: T;
  readonly sourceUrl: string;
  /** Calendar date `YYYY-MM-DD`. */
  readonly sourceDate: string;
}

/** A pH range; a single stated value has `min` equal to `max`. */
export interface PhRange {
  readonly min: number;
  readonly max: number;
}

export interface SubstrateComponent {
  readonly id: string;
  /** The German name. */
  readonly name: string;
  readonly otherNames: readonly string[];
  /** `true`: private to the keeper (FR-SUB-03); `false`: from the shared catalog. */
  readonly own: boolean;
  /** Every property is `null` while no source states it: unknown, never a guess (P-08). */
  readonly drainage: Sourced<SubstrateLevel> | null;
  readonly waterHolding: Sourced<SubstrateLevel> | null;
  readonly ph: Sourced<PhRange> | null;
  readonly breakdown: Sourced<BreakdownRate> | null;
}

/** What the keeper says about the component they have; `null` is unknown. */
export interface StockDetails {
  /** The keeper's own name for it; `null`: the component's name. */
  readonly ownName: string | null;
  readonly manufacturer: string | null;
  readonly model: string | null;
  /** GTIN/EAN or manufacturer plus model; never a URL (FR-EQU-03). */
  readonly productId: string | null;
  readonly priceEur: number | null;
  /** Local calendar date `YYYY-MM-DD` (NFR-08). */
  readonly boughtAt: string | null;
  readonly note: string | null;
}

/** Limits of the details, the same as for a piece of equipment. */
export const STOCK_LIMITS = EQUIPMENT_LIMITS;

export interface StockEntry extends StockDetails {
  readonly id: string;
  readonly componentId: string;
  /** What the app calls it: the own name, else the component's name. */
  readonly name: string;
  readonly componentName: string;
  readonly supply: SupplyLevel;
  /** The local date the supply was set (DM-SUB-02). */
  readonly changedOn: string;
}

/** The answer of a supply change: the entry as it is now and what it was before, so the change can be undone. */
export interface SupplyChange {
  readonly entry: StockEntry;
  readonly previous: { readonly supply: SupplyLevel; readonly changedOn: string };
}

/** What a bought substrate wish says about the component to refill (US-SUB-01). */
export interface RefillRequest {
  /** The component the wish links to; `null` for a wish without a link. */
  readonly componentId: string | null;
  /** The wish's name: finds the component when there is no link, or when the linked one is gone. */
  readonly name: string;
  readonly productId: string | null;
  /** The keeper's local purchase date; `null`: today in the account's time zone. */
  readonly on: string | null;
}

/** Every call applies only to the account `userId` (P-04); the shared catalog is read by everyone. */
export interface ComponentStockStore {
  /** The shared catalog and the keeper's own components, by name. */
  components(userId: string): Promise<readonly SubstrateComponent[]>;
  /** The keeper's stock, by name. */
  list(userId: string): Promise<readonly StockEntry[]>;
  /** Puts a component into the stock as `available`; a component of another account is unknown. */
  add(
    userId: string,
    componentId: string,
    changedOn: string,
  ): Promise<StockEntry | "component_unknown" | "already_in_stock">;
  /** Sets the supply and the date; the same level again changes nothing. */
  setSupply(
    userId: string,
    id: string,
    supply: SupplyLevel,
    changedOn: string,
  ): Promise<SupplyChange | "not_found">;
  update(userId: string, id: string, details: StockDetails): Promise<StockEntry | "not_found">;
  /** Deletes the entry for good, with what only existed for it (US-SUB-01). */
  remove(userId: string, id: string): Promise<"removed" | "not_found">;
  /**
   * Sets the stock of the asked component to `available`, creating the entry, and the keeper's own component when no
   * name matches. An entry that is `available` already stays as it is.
   */
  refill(userId: string, request: RefillRequest): Promise<StockEntry>;
}
