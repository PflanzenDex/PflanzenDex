import { equipmentCosts, type EquipmentRow } from "@pflanzendex/core";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../equipment.de.json";
import { ITEMS_LAYER } from "../../equipment-page/equipment-screen/tiles/equipment-tiles/equipment-tiles";
import { TYPE_LABELS } from "../../labels";
import { MetaLine } from "@/shared/patterns/layout/meta-line/meta-line";
import { Stack } from "@/shared/patterns/layout/stack/stack";

const t = texts(table);

/**
 * The address part that opens the list of what I own on the records without a price (US-EQU-09): a filter of that list, so
 * it is no layer of its own (FX-41). The layer drops `tab` when it closes (`LAYER_PARTS`).
 */
export const UNPRICED_FILTER = { tab: "unpriced" } as const;

/** Its own id, so the focus finds the row again on Back; the tile "Geräte" has the opener id of the list. */
const ROW_ID = "costs-unpriced-row";

/** Kinds per page until the layout measures the free height of the layer (starting value, assumption; #1029, issue 1182). */
const COSTS_PER_PAGE = 4;
const euro = (sum: number | null) =>
  sum === null ? t("costs.unknown") : `${sum.toFixed(2).replace(".", ",")} €`;

/**
 * The one row for the records without a price (US-EQU-09, P-09): it opens the list of the devices on them, so the price is
 * entered where the gap is named. One record is the same list with one entry.
 */
function Unpriced({ missing }: { missing: number }) {
  const { openLayer, open } = useLayer(ITEMS_LAYER);
  return (
    <GroupedList>
      <GroupedRow
        id={ROW_ID}
        onClick={(event) => openLayer(event.currentTarget, UNPRICED_FILTER)}
        haspopup="dialog"
        expanded={open}
        title={t(`costs.unpriced.${missing === 1 ? "one" : "other"}`, { count: missing })}
      />
    </GroupedList>
  );
}

/**
 * The costs (US-EQU-09): the sum of the acquisition costs per type and in total, only over the records with a price. A
 * type with a gap says how many of its records have none, and one row under the types leads to all of them. Where no price
 * is known it reads "unbekannt", never 0 (P-08). Computed from the keeper's own records on every render (P-01); no
 * estimate of electricity or replacement costs. The section is as high as its content, so the layer scrolls and nothing
 * overlaps (US-QS-32, issue 1940).
 */
export function CostsView(props: { items: readonly EquipmentRow[] }) {
  const view = equipmentCosts(props.items);
  if (props.items.length === 0) return null;
  return (
    <section aria-labelledby="equipment-costs-title" className="min-w-0">
      <Stack>
        <h2 id="equipment-costs-title" className="sr-only">
          {t("costs.title")}
        </h2>
        <p className="m-0">
          <span className="text-xl font-semibold">{euro(view.total.sumEur)}</span>{" "}
          <span className="text-muted-foreground">{view.coverage}</span>
        </p>
        <ScrollEntries
          items={view.byType}
          pageSize={COSTS_PER_PAGE}
          label={t("costs.list")}
          getKey={(l) => l.type}
          listClassName="gap-0"
          renderItem={(l) => (
            <div className="min-w-0 border-b border-border py-2">
              <MetaLine justify="split" align="baseline">
                <span className="font-semibold">{TYPE_LABELS[l.type]}</span>
                <span>{euro(l.sumEur)}</span>
                {l.missing > 0 ? (
                  <span className="w-full text-sm text-muted-foreground">
                    {t("costs.missing", { missing: l.missing, count: l.count })}
                  </span>
                ) : null}
              </MetaLine>
            </div>
          )}
        />
        {view.total.missing > 0 ? <Unpriced missing={view.total.missing} /> : null}
        <p className="m-0 text-sm text-muted-foreground">{view.note}</p>
      </Stack>
    </section>
  );
}
