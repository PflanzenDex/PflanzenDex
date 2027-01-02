import { TZ, type Ctx, type Id } from "./shared.ts";

export type StockDef = {
  /** The name of a catalog component (US-SUB-01). */
  component: string;
  supply?: "low" | "empty";
  /** Manufacturer, price, purchase date and the like. */
  details?: Record<string, unknown>;
};

type View = {
  components: { id: Id; name: string }[];
  stock: { componentName: string }[];
};

/** Substrate stock by component; existing entries are kept, follow-up writes run only for new ones. */
export async function ensureStock(ctx: Ctx, defs: readonly StockDef[]): Promise<void> {
  const { api, sub } = ctx;
  const view = (await api.ok(sub, "GET", "/equipment/substrate")) as unknown as View;
  for (const d of defs) {
    if (view.stock.some((e) => e.componentName === d.component)) continue;
    const componentId = view.components.find((c) => c.name === d.component)?.id;
    if (!componentId) throw new Error(`demo seed: the catalog has no component ${d.component}`);
    const body = { componentId, timeZone: TZ };
    const made = await api.ok(sub, "POST", "/equipment/substrate", body);
    const path = `/equipment/substrate/${(made["entry"] as { id: Id }).id}`;
    if (d.details) await api.ok(sub, "PUT", path, d.details);
    if (d.supply) await api.ok(sub, "POST", `${path}/supply`, { supply: d.supply, timeZone: TZ });
  }
}
