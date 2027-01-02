import { EQUIPMENT_TYPE_SUBSTRATE, type EquipmentWishRow } from "@pflanzendex/core";
import { Shovel } from "lucide-react";
import { UndoRow } from "@/shared/feedback/undo-row/undo-row";
import { placeHeld } from "@/shared/feedback/undo-row/use-undo";
import { plurals, texts } from "@/shared/lib/text-rules/texts";
import { GroupedList } from "@/shared/lists/grouped-list/grouped-list";
import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import { Columns } from "@/shared/patterns/layout/columns/columns";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { layerOpenerId } from "@/shared/patterns/responsive/layer-sheet/use-layer";
import type { ApiError } from "../../../shared/data";
import { AddLayer, SUBSTRATE_ADD_LAYER } from "./add-layer/add-layer";
import { EditLayer } from "./edit-layer/edit-layer";
import { StockCard } from "./stock-card/stock-card";
import type { StockEntry, SubstrateStockView } from "./substrate-api";
import table from "./substrate-view.de.json";
import type { StockActions } from "./use-stock-actions";

const t = texts(table);
const plural = plurals(table);

/** An open wish for the component: linked to it, or, without a link, of the same name (US-SUB-01). */
const isListed = (entry: StockEntry, wishes: readonly EquipmentWishRow[]): boolean =>
  wishes.some(
    (wish) =>
      wish.equipmentType === EQUIPMENT_TYPE_SUBSTRATE &&
      (wish.componentId === null
        ? wish.name.trim().toLowerCase() === entry.name.toLowerCase()
        : wish.componentId === entry.componentId),
  );

/** Without a component the page is its empty state with the one action (P-09, SG-STATE-01). */
function NoStock() {
  const { openLayer } = useLayer(SUBSTRATE_ADD_LAYER);
  return (
    <EmptyState
      level={2}
      icon={Shovel}
      title={t("empty.title")}
      description={t("empty.description")}
      action={{
        label: t("add.action"),
        id: layerOpenerId(SUBSTRATE_ADD_LAYER),
        onClick: (event) => openLayer(event.currentTarget),
      }}
    />
  );
}

interface ViewProps {
  view: SubstrateStockView;
  /** The open wishes. */
  wishes: readonly EquipmentWishRow[];
  actions: StockActions;
  /** The refusal of a write that belongs to the sheet of the add. */
  error: ApiError | null;
  /** The refusal of the save of "Bearbeiten". */
  editError: ApiError | null;
}

/** The entries that count, and the rows as they show: a removed one keeps its place while its undo waits (SG-FEED-03). */
function rowsOf({ view, actions }: ViewProps) {
  const kept = view.stock.filter((entry) => !actions.hidden.has(entry.id));
  return { count: kept.length, rows: placeHeld(kept, actions.held, (entry) => entry.id) };
}

/** The stock as cards under one heading with their count (SG-LIST-08). */
function Cards(props: ViewProps & ReturnType<typeof rowsOf>) {
  const { view, wishes, actions, rows } = props;
  if (rows.length === 0) return <NoStock />;
  const held = new Map(actions.held.map((item) => [item.key, item]));
  const components = new Map(view.components.map((component) => [component.id, component]));
  return (
    <GroupedList free sticky="page" level={2} label={plural.counted("stock.head", props.count)}>
      <Columns kind="cards" as="ul">
        {rows.map((entry) => {
          const removed = held.get(entry.id);
          return removed ? (
            <li key={entry.id} className="min-w-0 rounded-lg border border-border p-3">
              <UndoRow
                result={removed.result}
                subject={t("remove.undoSubject", { name: entry.name })}
                onUndo={() => actions.onUndoRemove(removed.key)}
              />
            </li>
          ) : (
            <StockCard
              key={entry.id}
              entry={entry}
              component={components.get(entry.componentId)}
              listed={isListed(entry, wishes)}
              actions={actions}
            />
          );
        })}
      </Columns>
    </GroupedList>
  );
}

/**
 * The page "Substrat" (US-SUB-01): the own stock of components with their supply, properties and sources; adding from the
 * catalog, and editing and removing an entry. The stock is private to the account (P-05).
 */
export function SubstrateView(props: ViewProps) {
  const { count, rows } = rowsOf(props);
  // The place of a row in the list, so a removal keeps it until the undo window ends.
  const place = (id: string) => rows.findIndex((row) => row.id === id);
  return (
    <Stack>
      <Cards {...props} count={count} rows={rows} />
      <AddLayer view={props.view} actions={props.actions} error={props.error} />
      {props.view.stock.map((entry) => (
        <EditLayer
          key={entry.id}
          entry={entry}
          saving={props.actions.saving}
          error={props.editError}
          onSave={(target, details, tap) => props.actions.onSave(target, details, tap.onBuffered)}
          onRemove={() => props.actions.onRemove(entry, place(entry.id))}
        />
      ))}
    </Stack>
  );
}
