import type { Pool } from "pg";
import { withAccount } from "../kernel/index.ts";
import { COLUMNS } from "./columns.ts";
import { deleteEquipment, isZoneKey, translate, updateEquipment } from "./change.ts";
import * as upkeep from "./upkeep.ts";

// The shapes are the types of `core` (type-only import through its public entry, AB-2).
import type {
  ChangeResult,
  EquipmentRow,
  EquipmentStatus,
  EquipmentValues,
  MaintenanceData,
  SupplyLevel,
} from "@pflanzendex/core";
export type { EquipmentRow, EquipmentStatus, EquipmentValues };

/**
 * Adapter for equipment; every call runs as the account of the caller under the row rules (P-04, P-05). The light zone
 * of a lamp hangs on the own account through the composite foreign key (account_id, light_zone_id).
 */
export class EquipmentPostgres {
  constructor(private readonly pool: Pool) {}

  async list(userId: string): Promise<readonly EquipmentRow[]> {
    const r = await withAccount(this.pool, userId, (c) =>
      c.query<EquipmentRow>(`select ${COLUMNS} from equipment order by lower(name)`),
    );
    return r.rows;
  }

  /** Whether the account has any equipment, whatever its status (as `list`, NFR-12). */
  async hasAny(userId: string): Promise<boolean> {
    const r = await withAccount(this.pool, userId, (c) =>
      c.query<{ found: boolean }>("select exists(select 1 from equipment) as found"),
    );
    return r.rows[0]?.found === true;
  }

  async create(
    userId: string,
    v: EquipmentValues,
    status: EquipmentStatus | null,
  ): Promise<EquipmentRow | "name_taken" | "zone_unknown"> {
    try {
      const r = await withAccount(this.pool, userId, (c) =>
        c.query<EquipmentRow>(
          `insert into equipment (account_id, type, name, status, manufacturer, model, product_id, price_eur, bought_at, note, light_zone_id, supply,
                                  diameter_cm, height_cm, material, drainage)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9::date, $10, $11, case when $4::text is null then 'available' end,
                   $12, $13, $14, $15) returning ${COLUMNS}`,
          [
            userId,
            v.type,
            v.name,
            status,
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
          ],
        ),
      );
      return r.rows[0] as EquipmentRow;
    } catch (e) {
      return translate(e);
    }
  }

  async setZone(
    userId: string,
    id: string,
    lightZoneId: string,
  ): Promise<ChangeResult<"not_lamp" | "zone_unknown">> {
    try {
      const r = await withAccount(this.pool, userId, async (c) => {
        const changed = await c.query<EquipmentRow>(
          `update equipment set light_zone_id = $2 where id = $1 and type = 'Lamp' returning ${COLUMNS}`,
          [id, lightZoneId],
        );
        if (changed.rows[0]) return changed.rows[0];
        const known = await c.query("select 1 from equipment where id = $1", [id]);
        return known.rowCount ? "not_lamp" : "not_found";
      });
      return r;
    } catch (e) {
      if (isZoneKey(e)) return "zone_unknown";
      throw e;
    }
  }

  async setStatus(
    userId: string,
    id: string,
    status: EquipmentStatus,
  ): Promise<ChangeResult<"no_status">> {
    return withAccount(this.pool, userId, async (c) => {
      const changed = await c.query<EquipmentRow>(
        `update equipment set status = $2 where id = $1 and status is not null returning ${COLUMNS}`,
        [id, status],
      );
      if (changed.rows[0]) return changed.rows[0];
      const known = await c.query("select 1 from equipment where id = $1", [id]);
      return known.rowCount ? "no_status" : "not_found";
    });
  }

  /** Sets power and light statement of a lamp; `null` clears a value back to unknown. */
  async setLampData(
    userId: string,
    id: string,
    data: { powerW: number | null; luxStatement: number | null },
  ): Promise<ChangeResult<"not_lamp">> {
    return withAccount(this.pool, userId, async (c) => {
      const changed = await c.query<EquipmentRow>(
        `update equipment set power_w = $2, lux_statement = $3 where id = $1 and type = 'Lamp' returning ${COLUMNS}`,
        [id, data.powerW, data.luxStatement],
      );
      if (changed.rows[0]) return changed.rows[0];
      const known = await c.query("select 1 from equipment where id = $1", [id]);
      return known.rowCount ? "not_lamp" : "not_found";
    });
  }

  /** Sets the operation data of a device (not of a consumable); `null` clears a value back to unknown. */
  setMaintenance(
    userId: string,
    id: string,
    data: MaintenanceData,
  ): Promise<ChangeResult<"consumable">> {
    return upkeep.setMaintenance(this.pool, userId, id, data);
  }

  /** Assigns a sensor to a specimen or a location of the account, or to none. */
  setSensorTarget(
    userId: string,
    id: string,
    target: { specimenId: string | null; locationId: string | null },
  ): Promise<ChangeResult<"not_sensor" | "target_unknown">> {
    return upkeep.setSensorTarget(this.pool, userId, id, target);
  }

  /** Sets the supply of a consumable; a device has none. */
  setSupply(
    userId: string,
    id: string,
    supply: SupplyLevel,
  ): Promise<ChangeResult<"not_consumable">> {
    return upkeep.setSupply(this.pool, userId, id, supply);
  }

  /** Links a plant agent to the text of `Treatment.Agent`; `null` removes the link. */
  setAgentLink(
    userId: string,
    id: string,
    agentLink: string | null,
  ): Promise<ChangeResult<"not_plant_agent">> {
    return upkeep.setAgentLink(this.pool, userId, id, agentLink);
  }

  /** Notes the date the keeper checked a device. */
  markChecked(userId: string, id: string, checkedOn: string): Promise<ChangeResult<"consumable">> {
    return upkeep.markChecked(this.pool, userId, id, checkedOn);
  }

  /** Changes the fields of a record, never its type; a `null` status keeps the state (US-QS-32). */
  update(
    userId: string,
    id: string,
    change: EquipmentValues & { readonly status: EquipmentStatus | null },
  ): Promise<ChangeResult<"name_taken" | "zone_unknown" | "type_locked">> {
    return updateEquipment(this.pool, userId, id, change);
  }

  /** Deletes a record for good, with the measurements of a lamp; a pot that holds a plant stays (US-QS-32). */
  delete(userId: string, id: string): Promise<"deleted" | "not_found" | "in_use"> {
    return deleteEquipment(this.pool, userId, id);
  }

  /** The lamps of a zone, by name (usage source for "delete zone", port ZoneUsage in core). */
  async usingZone(userId: string, lightZoneId: string): Promise<readonly EquipmentRow[]> {
    const r = await withAccount(this.pool, userId, (c) =>
      c.query<EquipmentRow>(
        `select ${COLUMNS} from equipment where light_zone_id = $1 order by lower(name), id`,
        [lightZoneId],
      ),
    );
    return r.rows;
  }
}
