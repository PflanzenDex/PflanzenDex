import type { Pool, PoolClient } from "pg";
import { withAccount } from "../../kernel/index.ts";
import { refillStock } from "./refill.ts";

// The shapes are the types of `core` (type-only import through its public entry, AB-2).
import type {
  RefillRequest,
  StockDetails,
  StockEntry,
  SubstrateComponent,
  SupplyChange,
  SupplyLevel,
} from "@pflanzendex/core";

/** A sourced property as one object, or `null` while nothing states it (P-08). */
const sourced = (column: string, value: string = column): string =>
  `case when ${column}_source_url is not null then json_build_object('value', ${value},
     'sourceUrl', ${column}_source_url, 'sourceDate', ${column}_source_date) end`;

const COMPONENTS = `select id, name, other_names as "otherNames", owner_account_id is not null as own,
  ${sourced("drainage")} as drainage, ${sourced("water_holding")} as "waterHolding",
  ${sourced("ph", "json_build_object('min', ph_min, 'max', ph_max)")} as ph, ${sourced("breakdown")} as breakdown
  from substrate_component order by lower(name), id`;

const ENTRIES = `select s.id, s.component_id as "componentId", coalesce(s.own_name, c.name) as name,
  c.name as "componentName", s.own_name as "ownName", s.supply,
  to_char(s.changed_on, 'YYYY-MM-DD') as "changedOn", s.manufacturer, s.model, s.product_id as "productId",
  s.price_eur::float8 as "priceEur", to_char(s.bought_at, 'YYYY-MM-DD') as "boughtAt", s.note
  from component_stock s join substrate_component c on c.id = s.component_id`;

async function entry(c: PoolClient, id: string): Promise<StockEntry> {
  const r = await c.query<StockEntry>(`${ENTRIES} where s.id = $1`, [id]);
  return r.rows[0] as StockEntry;
}

/**
 * Adapter for the substrate components and the keeper's stock (US-SUB-01). Every call runs under the row rules of the
 * account (P-04): the catalog and the own components, the own stock.
 */
export class ComponentStockPostgres {
  constructor(private readonly pool: Pool) {}

  async components(userId: string): Promise<readonly SubstrateComponent[]> {
    const r = await withAccount(this.pool, userId, (c) => c.query<SubstrateComponent>(COMPONENTS));
    return r.rows;
  }

  async list(userId: string): Promise<readonly StockEntry[]> {
    const r = await withAccount(this.pool, userId, (c) =>
      c.query<StockEntry>(`${ENTRIES} order by lower(coalesce(s.own_name, c.name)), s.id`),
    );
    return r.rows;
  }

  async add(
    userId: string,
    componentId: string,
    changedOn: string,
  ): Promise<StockEntry | "component_unknown" | "already_in_stock"> {
    return withAccount(this.pool, userId, async (c) => {
      const known = await c.query("select 1 from substrate_component where id = $1", [componentId]);
      if (!known.rowCount) return "component_unknown";
      const r = await c.query<{ id: string }>(
        `insert into component_stock (account_id, component_id, changed_on) values ($1, $2, $3::date)
         on conflict (account_id, component_id) do nothing returning id`,
        [userId, componentId, changedOn],
      );
      return r.rows[0] ? entry(c, r.rows[0].id) : "already_in_stock";
    });
  }

  async setSupply(
    userId: string,
    id: string,
    supply: SupplyLevel,
    changedOn: string,
  ): Promise<SupplyChange | "not_found"> {
    return withAccount(this.pool, userId, async (c) => {
      const before = await c.query<SupplyChange["previous"]>(
        `select supply, to_char(changed_on, 'YYYY-MM-DD') as "changedOn" from component_stock
         where id = $1 for update`,
        [id],
      );
      const previous = before.rows[0];
      if (!previous) return "not_found";
      if (previous.supply !== supply)
        await c.query(
          "update component_stock set supply = $2, changed_on = $3::date where id = $1",
          [id, supply, changedOn],
        );
      return { entry: await entry(c, id), previous };
    });
  }

  async update(userId: string, id: string, d: StockDetails): Promise<StockEntry | "not_found"> {
    return withAccount(this.pool, userId, async (c) => {
      const r = await c.query(
        `update component_stock set own_name = $2, manufacturer = $3, model = $4, product_id = $5, price_eur = $6,
           bought_at = $7::date, note = $8 where id = $1`,
        [id, d.ownName, d.manufacturer, d.model, d.productId, d.priceEur, d.boughtAt, d.note],
      );
      return r.rowCount ? entry(c, id) : "not_found";
    });
  }

  async remove(userId: string, id: string): Promise<"removed" | "not_found"> {
    return withAccount(this.pool, userId, async (c) => {
      const gone = await c.query<{ component: string; origin: string | null }>(
        `delete from component_stock where id = $1
         returning component_id as component, origin_equipment_id as origin`,
        [id],
      );
      const row = gone.rows[0];
      if (!row) return "not_found";
      // "Delete" means delete: the old entry this stock came from and the own component go with it (US-SUB-01). The
      // row rules keep a catalog component: the account may delete only its own.
      await c.query("delete from equipment where id = $1 and type = 'Substrate'", [row.origin]);
      await c.query("delete from substrate_component where id = $1", [row.component]);
      return "removed";
    });
  }

  async refill(userId: string, request: RefillRequest): Promise<StockEntry> {
    return withAccount(this.pool, userId, async (c) =>
      entry(c, await refillStock(c, userId, request)),
    );
  }
}
