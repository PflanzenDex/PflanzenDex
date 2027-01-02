import type { PoolClient } from "pg";

import type { RefillRequest } from "@pflanzendex/core";

/**
 * The component a bought wish means, best first: the linked one; the one the keeper's stock calls by this name; an own
 * component of this name; a catalog component with this name or other name (US-SUB-01). Row rules apply.
 */
const FIND = `select id from (
    select c.id, 0 as rank from substrate_component c where c.id = $1
    union all
    select s.component_id, 1 from component_stock s join substrate_component c on c.id = s.component_id
     where lower(coalesce(s.own_name, c.name)) = lower(btrim($2))
    union all
    select c.id, case when c.owner_account_id is null then 3 else 2 end from substrate_component c
     where substrate_name_matches(c, $2)
  ) found order by rank, id limit 1`;

async function componentFor(c: PoolClient, userId: string, r: RefillRequest): Promise<string> {
  const found = await c.query<{ id: string }>(FIND, [r.componentId, r.name]);
  if (found.rows[0]) return found.rows[0].id;
  // No name matches: the keeper's own private component. A component name is at most 80 characters long.
  const created = await c.query<{ id: string }>(
    `insert into substrate_component (owner_account_id, name) values ($1, left(btrim($2), 80)) returning id`,
    [userId, r.name],
  );
  return (created.rows[0] as { id: string }).id;
}

/** Sets the stock of the wished component to `available` and returns the id of the entry. */
export async function refillStock(
  c: PoolClient,
  userId: string,
  request: RefillRequest,
): Promise<string> {
  const component = await componentFor(c, userId, request);
  await c.query(
    `insert into component_stock (account_id, component_id, changed_on, product_id, bought_at)
     values ($1, $2, coalesce($3::date, substrate_local_date($1, now())), $4, $3::date)
     on conflict (account_id, component_id) do update
       set supply = 'available', changed_on = excluded.changed_on
     where component_stock.supply <> 'available'`,
    [userId, component, request.on, request.productId],
  );
  const r = await c.query<{ id: string }>(
    "select id from component_stock where component_id = $1",
    [component],
  );
  return (r.rows[0] as { id: string }).id;
}
