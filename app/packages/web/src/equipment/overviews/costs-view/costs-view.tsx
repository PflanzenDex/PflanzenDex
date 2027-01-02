import { equipmentCosts, type EquipmentRow } from "@pflanzendex/core";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { ROW_GROUP } from "@/shared/lists/grouped-list/row-classes";
import {
  READ_PAGE_PATHS,
  UNPRICED_DEVICES_ADDRESS,
} from "@/shared/patterns/navigation/navigation/navigation";
import { pushedState } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../equipment.de.json";
import { TYPE_LABELS } from "../../labels";
import { Stack } from "@/shared/patterns/layout/stack/stack";

const t = texts(table);

/** Their own ids, so the focus finds the row again on Back. */
const ROW_ID = "costs-unpriced-row";
const STOCK_ROW_ID = "costs-unpriced-stock-row";

/** Kinds per page until the layout measures the free height of the layer (starting value, assumption; #1029, issue 1182). */
const COSTS_PER_PAGE = 4;
const euro = (sum: number | null) =>
  sum === null ? t("costs.unknown") : `${sum.toFixed(2).replace(".", ",")} €`;

/** One row that leads to the place where the prices that are missing are entered. */
function Gap(props: { id: string; to: string; kind: "unpriced" | "unpricedStock"; count: number }) {
  const { count } = props;
  if (count === 0) return null;
  return (
    <GroupedRow
      id={props.id}
      to={props.to}
      linkState={pushedState()}
      title={t(`costs.${props.kind}.${count === 1 ? "one" : "other"}`, { count })}
    />
  );
}

/**
 * The rows for the records without a price (US-EQU-09, P-09): one opens the page of the devices on them, one the page of the
 * substrate (US-SUB-01), so a price is entered where the gap is named; Back returns to the costs. One record is the same list
 * with one entry.
 */
function Unpriced({ devices, components }: { devices: number; components: number }) {
  return (
    <GroupedList>
      <Gap id={ROW_ID} to={UNPRICED_DEVICES_ADDRESS} kind="unpriced" count={devices} />
      <Gap
        id={STOCK_ROW_ID}
        to={READ_PAGE_PATHS.substrate}
        kind="unpricedStock"
        count={components}
      />
    </GroupedList>
  );
}

/**
 * The costs (US-EQU-09): the sum of the acquisition costs per type and in total, only over the records with a price. A
 * type with a gap says how many of its records have none, and one row under the types leads to all of them. Where no price
 * is known it reads "unbekannt", never 0 (P-08). Computed from the keeper's own records on every render (P-01); no
 * estimate of electricity or replacement costs. The view is as high as its content, so the page scrolls and nothing
 * overlaps (US-QS-32, issue 1940). The types are one inset list (SG-SHAPE-03); the page title names it, so it has no
 * heading of its own (SG-BASE-01).
 */
export function CostsView(props: {
  items: readonly EquipmentRow[];
  /** The substrate stock: its prices count like those of the records (US-SUB-01). */
  stock?: readonly { priceEur: number | null }[];
}) {
  const { items, stock = [] } = props;
  const view = equipmentCosts(items, stock);
  const unpricedStock = stock.filter((entry) => entry.priceEur === null).length;
  if (items.length + stock.length === 0) return null;
  return (
    <div className="min-w-0">
      <Stack>
        <p className="m-0">
          <span className="text-xl font-semibold">{euro(view.total.sumEur)}</span>{" "}
          <span className="text-muted-foreground">{view.coverage}</span>
        </p>
        <ScrollEntries
          items={view.byType}
          pageSize={COSTS_PER_PAGE}
          label={t("costs.list")}
          getKey={(l) => l.type}
          listClassName={ROW_GROUP}
          renderItem={(l) => (
            <GroupedRow
              bare
              title={TYPE_LABELS[l.type]}
              trailing={euro(l.sumEur)}
              meta={
                l.missing > 0
                  ? t("costs.missing", { missing: l.missing, count: l.count })
                  : undefined
              }
            />
          )}
        />
        {view.total.missing > 0 ? (
          <Unpriced devices={view.total.missing - unpricedStock} components={unpricedStock} />
        ) : null}
        <p className="m-0 text-sm text-muted-foreground">{view.note}</p>
      </Stack>
    </div>
  );
}
