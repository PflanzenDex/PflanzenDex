import type { Pool, PoolClient } from "pg";
import { withAccount } from "../../kernel/index.ts";

// The shapes are the types of `core` (type-only import through its public entry, AB-2).
import type { EquipmentWishChange, EquipmentWishRow, EquipmentWishValues } from "@pflanzendex/core";

const UNIQUE = "23505";
// The database refuses a substrate component the account cannot see with this code (US-SUB-01).
const FOREIGN_KEY = "23503";

// The purchase date is text `YYYY-MM-DD` (to_char), never a JS Date: a date column would shift by the driver's time zone.
const COLUMNS = `id, name, equipment_type as "equipmentType", product_id as "productId",
  price_eur::float8 as "priceEur", status, to_char(bought_at, 'YYYY-MM-DD') as "boughtAt",
  substrate_component_id as "componentId"`;

/**
 * Adapter for the wishes of type equipment (US-EQU-08); every call runs as the account of the caller under the row
 * rules (P-04, P-05). They share the table `wish` with the plant wishes, but every query here filters on
 * `type = 'equipment'` and every plant query on `type = 'plant'`: the two never mix. The name is unique among all
 * wishes of the account (FR-WUN-06). The purchase date (`bought_at`) is set only by the one update that turns an open
 * wish into bought.
 */
export class EquipmentWishesPostgres {
  constructor(private readonly pool: Pool) {}

  async create(
    userId: string,
    v: EquipmentWishValues,
  ): Promise<EquipmentWishRow | "name_taken" | "component_unknown"> {
    try {
      const r = await withAccount(this.pool, userId, (c) =>
        c.query<EquipmentWishRow>(
          `insert into wish (account_id, name, name_key, type, equipment_type, product_id, price_eur,
             substrate_component_id)
           values ($1, $2, $3, 'equipment', $4, $5, $6, $7) returning ${COLUMNS}`,
          [userId, v.name, v.nameKey, v.equipmentType, v.productId, v.priceEur, v.componentId],
        ),
      );
      return r.rows[0] as EquipmentWishRow;
    } catch (e) {
      const f = e as { code?: string; constraint?: string };
      if (f.code === UNIQUE && (f.constraint === "wish_name" || f.constraint === "wish_name_key"))
        return "name_taken";
      if (f.code === FOREIGN_KEY && v.componentId !== null) return "component_unknown";
      throw e;
    }
  }

  async list(userId: string): Promise<readonly EquipmentWishRow[]> {
    const r = await withAccount(this.pool, userId, (c) =>
      c.query<EquipmentWishRow>(
        `select ${COLUMNS} from wish where type = 'equipment'
         order by (status = 'wishlist') desc, case when status = 'wishlist' then created_at end, lower(name), id`,
      ),
    );
    return r.rows;
  }

  /** `on` is the keeper's local purchase date (`YYYY-MM-DD`) or null when the caller sent none (P-08). */
  buy(userId: string, wishId: string, on: string | null) {
    return this.change(userId, wishId, "bought", on);
  }

  discard(userId: string, wishId: string) {
    return this.change(userId, wishId, "discarded", null);
  }

  /**
   * Sets an open equipment wish to `to` in one statement; a second call (also a concurrent one) finds no open wish and
   * returns the wish with `changed: false` when it has that status already, its purchase date unchanged. The row rules
   * hide a foreign wish. Only `buy` passes a purchase date; a discard writes null, which an open wish already holds.
   */
  private async change(
    userId: string,
    wishId: string,
    to: "bought" | "discarded",
    boughtAt: string | null,
  ): Promise<EquipmentWishChange | "not_found" | "not_open"> {
    return withAccount(this.pool, userId, async (c: PoolClient) => {
      const changed = await c.query<EquipmentWishRow>(
        `update wish set status = $2, bought_at = $3::date
          where id = $1 and type = 'equipment' and status = 'wishlist' returning ${COLUMNS}`,
        [wishId, to, boughtAt],
      );
      if (changed.rows[0]) return { wish: changed.rows[0], changed: true };
      const seen = await c.query<EquipmentWishRow>(
        `select ${COLUMNS} from wish where id = $1 and type = 'equipment'`,
        [wishId],
      );
      const wish = seen.rows[0];
      if (!wish) return "not_found";
      return wish.status === to ? { wish, changed: false } : "not_open";
    });
  }
}
