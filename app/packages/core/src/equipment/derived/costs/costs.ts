import { CENTS_PER_EUR } from "../../../kernel";
import {
  EQUIPMENT_TYPES,
  EQUIPMENT_TYPE_SUBSTRATE,
  type EquipmentRow,
  type EquipmentType,
} from "../../store/types";

/** The acquisition costs of one type, or of all equipment: only records with a set price count (P-08). */
export interface CostLine {
  /** All records of the type (or in total). */
  readonly count: number;
  /** How many of them have a price. */
  readonly priced: number;
  /** How many of them have none: the gap the view names and leads to (P-09); 0 when the type is complete. */
  readonly missing: number;
  /** Sum in euro over the priced records; `null` when none has a price: unknown, never 0 (P-08). */
  readonly sumEur: number | null;
}

export interface CostView {
  readonly total: CostLine & { readonly type: null };
  /** Types with at least one record, in the order of the types. */
  readonly byType: readonly (CostLine & { readonly type: EquipmentType })[];
  /** The coverage in the keeper's words, e.g. "Summe über 7 von 11 Geräten". */
  readonly coverage: string;
  /** What this view does not contain: no estimate without input (FR-EQU-01, P-08). */
  readonly note: string;
}

const NOTE = "Ohne Strom- und Ersatzkosten.";

/** What a record needs to count: its type and its price. */
type Counted = Pick<EquipmentRow, "type" | "priceEur">;

function line(items: readonly Counted[]): CostLine {
  const prices = items.flatMap((e) => (e.priceEur === null ? [] : [e.priceEur]));
  // Sum in whole cents, so that decimals never drift (assumption: prices have at most two decimals).
  const cents = prices.reduce((sum, p) => sum + Math.round(p * CENTS_PER_EUR), 0);
  return {
    count: items.length,
    priced: prices.length,
    missing: items.length - prices.length,
    sumEur: prices.length === 0 ? null : cents / CENTS_PER_EUR,
  };
}

/**
 * The cost view (US-EQU-09): the sum of the acquisition costs per type and in total, **only** across the records with a
 * set price. It says for how many records the price is missing ("Summe über 7 von 11 Geräten") and shows
 * "unbekannt" instead of 0 where no price is known (P-08). Purely derived from the keeper's own records on every call
 * (P-01); no estimate of electricity or replacement costs. A record counts here whether it is a device or a consumable.
 * An entry of the substrate stock (US-SUB-01) counts as a record of the type `Substrate`, like the record it was taken
 * over from; with such an entry the sentence speaks of entries, because a component is no device.
 */
export function equipmentCosts(
  items: readonly Counted[],
  stock: readonly Pick<EquipmentRow, "priceEur">[] = [],
): CostView {
  const records = [
    ...items,
    ...stock.map(({ priceEur }): Counted => ({ type: EQUIPMENT_TYPE_SUBSTRATE, priceEur })),
  ];
  const total = line(records);
  return {
    total: { ...total, type: null },
    byType: EQUIPMENT_TYPES.flatMap((type) => {
      const own = records.filter((e) => e.type === type);
      return own.length === 0 ? [] : [{ ...line(own), type }];
    }),
    coverage: coverageOf(total, stock.length > 0),
    note: NOTE,
  };
}

function coverageOf({ count, priced }: CostLine, withStock: boolean): string {
  if (count === 0) return "Noch kein Gerät erfasst.";
  const [one, many] = withStock ? ["Eintrag", "Einträgen"] : ["Gerät", "Geräten"];
  return `Summe über ${priced} von ${count} ${count === 1 ? one : many}`;
}
