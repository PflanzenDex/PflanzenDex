import { EQUIPMENT_TYPE_SUBSTRATE, type EquipmentWishRow } from "@pflanzendex/core";
import { UndoRow } from "@/shared/feedback/undo-row/undo-row";
import { placeHeld } from "@/shared/feedback/undo-row/use-undo";
import { texts } from "@/shared/lib/text-rules/texts";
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

/** The stock as cards; a removed component keeps its place with the undo until the window ends (SG-FEED-03). */
function Cards({ view, wishes, actions }: ViewProps) {
  const kept = view.stock.filter((entry) => !actions.hidden.has(entry.id));
  const rows = placeHeld(kept, actions.held, (entry) => entry.id);
  if (rows.length === 0) return <NoStock />;
  const held = new Map(actions.held.map((item) => [item.key, item]));
  const components = new Map(view.components.map((component) => [component.id, component]));
  return (
    <Columns kind="cards" as="ul">
      {rows.map((entry, index) => {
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
            index={index}
          />
        );
      })}
    </Columns>
  );
}

/**
 * The page "Substrat" (US-SUB-01): the own stock of components with their supply, properties and sources; adding from the
 * catalog, and editing and removing an entry. The stock is private to the account (P-05).
 */
export function SubstrateView(props: ViewProps) {
  return (
    <Stack>
      <Cards {...props} />
      <AddLayer view={props.view} actions={props.actions} error={props.error} />
      {props.view.stock.map((entry) => (
        <EditLayer
          key={entry.id}
          entry={entry}
          saving={props.actions.saving}
          error={props.editError}
          onSave={(target, details, tap) => props.actions.onSave(target, details, tap.onBuffered)}
        />
      ))}
    </Stack>
  );
}
