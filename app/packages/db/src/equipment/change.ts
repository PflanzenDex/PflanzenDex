import type { Pool } from "pg";
import { withAccount } from "../kernel/index.ts";
import { COLUMNS, NOT_MOVED } from "./columns.ts";
import { potHeldOn } from "./pot/index.ts";
import type {
  ChangeResult,
  EquipmentRow,
  EquipmentStatus,
  EquipmentValues,
} from "@pflanzendex/core";

const UNIQUE = "23505";
const FOREIGN_KEY = "23503";
const ZONE_KEY = "equipment_light_zone";

/** Only the foreign key of the zone means "unknown zone"; any other violation is a real fault (P-10). */
export const isZoneKey = (e: unknown): boolean =>
  (e as { code?: string }).code === FOREIGN_KEY &&
  (e as { constraint?: string }).constraint === ZONE_KEY;

/** A duplicate name and an unknown zone are answers; anything else is rethrown (P-10). */
export function translate(e: unknown): "name_taken" | "zone_unknown" {
  if ((e as { code?: string }).code === UNIQUE) return "name_taken";
  if (isZoneKey(e)) return "zone_unknown";
  throw e;
}

type Change = EquipmentValues & { readonly status: EquipmentStatus | null };

/**
 * Changes the fields of a record of the account (US-EQU-01, US-QS-32); the type never changes. A `null` status keeps
 * the state, the lamp data, the maintenance data, the supply and the sensor target are not touched. A name of another
 * record and a zone of another account are told apart from a fault; any other violation throws (P-10).
 */
export async function updateEquipment(
  pool: Pool,
  userId: string,
  id: string,
  v: Change,
): Promise<ChangeResult<"name_taken" | "zone_unknown" | "type_locked">> {
  try {
    return await withAccount(pool, userId, async (c) => {
      const changed = await c.query<EquipmentRow>(
        `update equipment set name = $3, manufacturer = $4, model = $5, product_id = $6, price_eur = $7,
                bought_at = $8::date, note = $9, light_zone_id = $10, diameter_cm = $11, height_cm = $12,
                material = $13, drainage = $14, status = coalesce($15, status)
          where id = $1 and type = $2 and ${NOT_MOVED} returning ${COLUMNS}`,
        [
          id,
          v.type,
          v.name,
          v.manufacturer,
          v.model,
          v.productId,
          v.priceEur,
          v.boughtAt,
          v.note,
          v.lightZoneId,
          v.diameterCm,
          v.heightCm,
          v.material,
          v.drainage,
          v.status,
        ],
      );
      if (changed.rows[0]) return changed.rows[0];
      const known = await c.query(`select 1 from equipment where id = $1 and ${NOT_MOVED}`, [id]);
      return known.rowCount ? "type_locked" : "not_found";
    });
  } catch (e) {
    return translate(e);
  }
}

/**
 * Deletes a record of the account for good (US-QS-32), in one transaction: the measurements of a lamp (their key does
 * not cascade) and the placement history of a pot go with it. A pot that a plant sits in stays (P-10).
 */
export function deleteEquipment(
  pool: Pool,
  userId: string,
  id: string,
): Promise<"deleted" | "not_found" | "in_use"> {
  return withAccount(pool, userId, async (c) => {
    const known = await c.query(
      `select 1 from equipment where id = $1 and ${NOT_MOVED} for update`,
      [id],
    );
    if (!known.rowCount) return "not_found";
    if (await potHeldOn(c, id)) return "in_use";
    await c.query("delete from lamp_measurement where equipment_id = $1", [id]);
    await c.query("delete from equipment where id = $1", [id]);
    return "deleted";
  });
}
