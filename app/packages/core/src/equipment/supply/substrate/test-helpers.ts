import type { SupplyLevel } from "../../store/types";
import type {
  ComponentStockStore,
  RefillRequest,
  StockDetails,
  StockEntry,
  SubstrateComponent,
  SupplyChange,
} from "./types";

const noDetails: StockDetails = {
  ownName: null,
  manufacturer: null,
  model: null,
  productId: null,
  priceEur: null,
  boughtAt: null,
  note: null,
};

const uuid = (kind: number, n: number) =>
  `00000000-0000-4000-8000-${String(kind * 1000 + n).padStart(12, "0")}`;

type Stored = StockEntry & { userId: string };
type Component = SubstrateComponent & { userId: string | null };

/** In-memory adapter for tests only; the real adapter lives in `db`. */
export class InMemoryComponentStock implements ComponentStockStore {
  readonly entries: Stored[] = [];
  readonly catalog: Component[] = [];
  writes = 0;
  private made = 0;

  /** A component of the shared catalog, or of one keeper when `userId` is given. */
  component(name: string, userId: string | null = null): string {
    const id = uuid(1, this.catalog.length + 1);
    this.catalog.push({
      id,
      name,
      otherNames: [],
      own: userId !== null,
      drainage: null,
      waterHolding: null,
      ph: null,
      breakdown: null,
      userId,
    });
    return id;
  }

  private visible(userId: string) {
    return this.catalog.filter((c) => c.userId === null || c.userId === userId);
  }

  async components(userId: string): Promise<readonly SubstrateComponent[]> {
    // Like the adapter, the answer does not name the owner.
    return this.visible(userId).map((c) => {
      const row: Partial<Component> = { ...c };
      delete row.userId;
      return row as SubstrateComponent;
    });
  }

  async list(userId: string): Promise<readonly StockEntry[]> {
    return this.entries.filter((e) => e.userId === userId);
  }

  private find(userId: string, id: string) {
    return this.entries.find((e) => e.userId === userId && e.id === id);
  }

  private insert(userId: string, componentId: string, changedOn: string): Stored {
    const name = this.catalog.find((c) => c.id === componentId)?.name ?? "";
    this.writes += 1;
    this.made += 1;
    const entry: Stored = {
      ...noDetails,
      id: uuid(2, this.made),
      componentId,
      name,
      componentName: name,
      supply: "available",
      changedOn,
      userId,
    };
    this.entries.push(entry);
    return entry;
  }

  private replace(entry: Stored, changes: Partial<Stored>): Stored {
    const next = { ...entry, ...changes };
    this.entries[this.entries.indexOf(entry)] = next;
    this.writes += 1;
    return next;
  }

  async add(userId: string, componentId: string, changedOn: string) {
    if (!this.visible(userId).some((c) => c.id === componentId))
      return "component_unknown" as const;
    if (this.entries.some((e) => e.userId === userId && e.componentId === componentId))
      return "already_in_stock" as const;
    return this.insert(userId, componentId, changedOn);
  }

  async setSupply(
    userId: string,
    id: string,
    supply: SupplyLevel,
    changedOn: string,
  ): Promise<SupplyChange | "not_found"> {
    const entry = this.find(userId, id);
    if (!entry) return "not_found";
    const previous = { supply: entry.supply, changedOn: entry.changedOn };
    const next = entry.supply === supply ? entry : this.replace(entry, { supply, changedOn });
    return { entry: next, previous };
  }

  async update(userId: string, id: string, details: StockDetails) {
    const entry = this.find(userId, id);
    if (!entry) return "not_found" as const;
    return this.replace(entry, { ...details, name: details.ownName ?? entry.componentName });
  }

  async remove(userId: string, id: string) {
    const entry = this.find(userId, id);
    if (!entry) return "not_found" as const;
    this.entries.splice(this.entries.indexOf(entry), 1);
    const own = this.catalog.findIndex((c) => c.id === entry.componentId && c.userId === userId);
    if (own >= 0) this.catalog.splice(own, 1);
    this.writes += 1;
    return "removed" as const;
  }

  // The name matching of the real adapter, without the other names.
  async refill(userId: string, r: RefillRequest): Promise<StockEntry> {
    const same = (name: string) => name.toLowerCase() === r.name.trim().toLowerCase();
    const visible = this.visible(userId);
    const componentId =
      visible.find((c) => c.id === r.componentId)?.id ??
      this.entries.find((e) => e.userId === userId && same(e.name))?.componentId ??
      visible.find((c) => same(c.name))?.id ??
      this.component(r.name.trim(), userId);
    const on = r.on ?? "2026-10-15";
    const entry = this.entries.find((e) => e.userId === userId && e.componentId === componentId);
    if (entry)
      return entry.supply === "available"
        ? entry
        : this.replace(entry, { supply: "available", changedOn: on });
    const made = this.insert(userId, componentId, on);
    return this.replace(made, { productId: r.productId, boughtAt: r.on });
  }
}
