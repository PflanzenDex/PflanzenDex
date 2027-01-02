import {
  componentStockAdd,
  componentStockRemove,
  componentStockSetSupply,
  componentStockUpdate,
  substrateStock,
  type StockEntry,
} from "@pflanzendex/core";
import { ComponentStockPostgres, type IdempotencyPostgres } from "@pflanzendex/db";
import type { Hono } from "hono";
import type { Pool } from "pg";
import { body, write, type AuthEnv } from "../../kernel";

/**
 * Substrate components and my stock (US-SUB-01). Reading lists the shared catalog with the keeper's own components and
 * the own stock; writing goes only through the validating operations `component_stock.add`, `.set_supply`, `.update` and
 * `.remove` (P-03, with `Idempotency-Key`). The stock is private to the account and no friend sees it (P-04, P-05).
 */
export function addStockRoutes(
  routes: Hono<AuthEnv>,
  pool: Pool,
  deps: { idempotency: IdempotencyPostgres },
): void {
  const componentStock = new ComponentStockPostgres(pool);
  const now = () => new Date();
  const add = componentStockAdd({ componentStock, now });
  const setSupply = componentStockSetSupply({ componentStock, now });
  const update = componentStockUpdate({ componentStock });
  const remove = componentStockRemove({ componentStock });
  routes.get("/equipment/substrate", async (c) =>
    c.json(await substrateStock({ componentStock }, c.get("account").id)),
  );
  routes.post("/equipment/substrate", async (c) =>
    write(c, deps, add, {
      input: await body(c, add),
      success: 201,
      wrapper: (entry: StockEntry) => ({ entry }),
    }),
  );
  routes.post("/equipment/substrate/:id/supply", async (c) =>
    write(c, deps, setSupply, {
      input: await body(c, setSupply, { server: { id: c.req.param("id") } }),
    }),
  );
  routes.put("/equipment/substrate/:id", async (c) =>
    write(c, deps, update, {
      input: await body(c, update, { server: { id: c.req.param("id") } }),
    }),
  );
  routes.delete("/equipment/substrate/:id", async (c) =>
    write(c, deps, remove, { input: await body(c, [], { server: { id: c.req.param("id") } }) }),
  );
}
