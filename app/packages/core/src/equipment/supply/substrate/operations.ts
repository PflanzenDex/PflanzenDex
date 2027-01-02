import {
  appError,
  calendarDateField,
  choiceField,
  defineOperation,
  failed,
  idField,
  ok,
  orNull,
  recentWriteDay,
  shape,
  textField,
  timeZoneField,
} from "../../../kernel";
import { priceField, productIdField } from "../../record";
import { SUPPLY_LEVELS } from "../../store/types";
import {
  STOCK_LIMITS,
  type ComponentStockStore,
  type StockEntry,
  type SubstrateComponent,
} from "./types";

export interface ComponentStockDependencies {
  readonly componentStock: ComponentStockStore;
  readonly now: () => Date;
}

const day = { timeZone: timeZoneField("timeZone"), date: orNull(calendarDateField("date")) };

const addSchema = shape({ componentId: idField("componentId"), ...day });

/**
 * Takes a component into the keeper's stock, with supply `available` and the keeper's local date (US-SUB-01,
 * DM-SUB-02). A component stands in the stock once. Nothing is written on refusal, the same Idempotency-Key writes once
 * (US-QS-03).
 */
export const componentStockAdd = (deps: ComponentStockDependencies) =>
  defineOperation({
    name: "component_stock.add",
    schema: addSchema,
    run: async ({ userId }, input) => {
      const on = recentWriteDay(deps.now(), input);
      if (!on.ok) return on;
      const r = await deps.componentStock.add(userId, input.componentId, on.value);
      if (r === "component_unknown") return failed(appError("substrate_component.not_found"));
      if (r === "already_in_stock") return failed(appError("component_stock.already_in_stock"));
      return ok(r);
    },
  });

const supplySchema = shape({
  id: idField("id"),
  supply: choiceField("supply", SUPPLY_LEVELS),
  ...day,
});

/**
 * Sets how much of a component is left (US-SUB-01), one tap. The answer carries the level and date from before, so the
 * change can be taken back. The same level again keeps its date.
 */
export const componentStockSetSupply = (deps: ComponentStockDependencies) =>
  defineOperation({
    name: "component_stock.set_supply",
    schema: supplySchema,
    run: async ({ userId }, input) => {
      const on = recentWriteDay(deps.now(), input);
      if (!on.ok) return on;
      const r = await deps.componentStock.setSupply(userId, input.id, input.supply, on.value);
      return r === "not_found" ? failed(appError("component_stock.not_found")) : ok(r);
    },
  });

const detailsSchema = shape({
  id: idField("id"),
  ownName: orNull(textField("ownName", STOCK_LIMITS.name)),
  manufacturer: orNull(textField("manufacturer", STOCK_LIMITS.manufacturer)),
  model: orNull(textField("model", STOCK_LIMITS.model)),
  productId: orNull(productIdField("productId")),
  priceEur: orNull(priceField("priceEur")),
  boughtAt: orNull(calendarDateField("boughtAt")),
  note: orNull(textField("note", STOCK_LIMITS.note)),
});

/**
 * Changes the details of a stock entry (US-SUB-01). All fields are replaced: one left out becomes unknown again (P-08).
 * `ownName` is what the keeper calls it; `null` shows the name of the component.
 */
export const componentStockUpdate = (deps: Pick<ComponentStockDependencies, "componentStock">) =>
  defineOperation({
    name: "component_stock.update",
    schema: detailsSchema,
    run: async ({ userId }, { id, ...details }) => {
      const r = await deps.componentStock.update(userId, id, details);
      return r === "not_found" ? failed(appError("component_stock.not_found")) : ok(r);
    },
  });

const removeSchema = shape({ id: idField("id") });

/**
 * Deletes a stock entry for good (US-SUB-01): the component leaves the keeper's stock, and an own component is deleted
 * with it. Nothing of it comes back on its own.
 */
export const componentStockRemove = (deps: Pick<ComponentStockDependencies, "componentStock">) =>
  defineOperation({
    name: "component_stock.remove",
    schema: removeSchema,
    run: async ({ userId }, { id }) => {
      const r = await deps.componentStock.remove(userId, id);
      return r === "not_found" ? failed(appError("component_stock.not_found")) : ok({ id });
    },
  });

/** The components the keeper can choose from and the own stock of them (US-SUB-01). */
export interface SubstrateStockView {
  readonly components: readonly SubstrateComponent[];
  readonly stock: readonly StockEntry[];
}

export async function substrateStock(
  deps: Pick<ComponentStockDependencies, "componentStock">,
  userId: string,
): Promise<SubstrateStockView> {
  const [components, stock] = await Promise.all([
    deps.componentStock.components(userId),
    deps.componentStock.list(userId),
  ]);
  return { components, stock };
}
