import type { WishStatus } from "../../wishlist";
import { wishNameKey } from "../../wishlist";
import type {
  EquipmentWishChange,
  EquipmentWishRow,
  EquipmentWishStore,
  EquipmentWishValues,
} from "./types";

/** In-memory adapter for tests only; the real adapter lives in `db`. */
export class InMemoryEquipmentWishes implements EquipmentWishStore {
  readonly rows: (Omit<EquipmentWishRow, "status" | "boughtAt"> & {
    status: WishStatus;
    boughtAt: string | null;
    userId: string;
  })[] = [];
  writes = 0;
  /** Component ids the database would refuse for the wish (foreign or unknown). */
  readonly unknownComponents = new Set<string>();

  async create(userId: string, v: EquipmentWishValues) {
    if (v.componentId !== null && this.unknownComponents.has(v.componentId))
      return "component_unknown" as const;
    this.writes += 1;
    // Only open wishes hold a name (FR-WUN-06), as the partial unique indexes in the database do.
    if (
      this.rows.some(
        (r) => r.userId === userId && r.status === "wishlist" && wishNameKey(r.name) === v.nameKey,
      )
    )
      return "name_taken" as const;
    const row = {
      id: `00000000-0000-4000-8000-${String(this.rows.length + 1).padStart(12, "0")}`,
      name: v.name,
      equipmentType: v.equipmentType,
      productId: v.productId,
      priceEur: v.priceEur,
      status: "wishlist" as const,
      boughtAt: null,
      componentId: v.componentId,
    };
    this.rows.push({ ...row, userId });
    return row;
  }

  async list(userId: string): Promise<readonly EquipmentWishRow[]> {
    return this.rows.filter((r) => r.userId === userId);
  }

  private change(userId: string, id: string, to: "bought" | "discarded", boughtAt: string | null) {
    const row = this.rows.find((r) => r.userId === userId && r.id === id);
    if (!row) return "not_found" as const;
    if (row.status === to) return { wish: row, changed: false } satisfies EquipmentWishChange;
    if (row.status !== "wishlist") return "not_open" as const;
    this.writes += 1;
    row.status = to;
    if (to === "bought") row.boughtAt = boughtAt;
    return { wish: row, changed: true } satisfies EquipmentWishChange;
  }

  async buy(userId: string, id: string, on: string | null) {
    return this.change(userId, id, "bought", on);
  }

  async discard(userId: string, id: string) {
    return this.change(userId, id, "discarded", null);
  }
}
