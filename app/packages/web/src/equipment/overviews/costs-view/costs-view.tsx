import { equipmentCosts, type EquipmentRow } from "@pflanzendex/core";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { ROW_GROUP } from "@/shared/lists/grouped-list/group-classes";
import { UNPRICED_DEVICES_ADDRESS } from "@/shared/patterns/navigation/navigation/navigation";
import { pushedState } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../equipment.de.json";
import { TYPE_LABELS } from "../../labels";
import { Stack } from "@/shared/patterns/layout/stack/stack";

const t = texts(table);

/** Its own id, so the focus finds the row again on Back. */
const ROW_ID = "costs-unpriced-row";

/** Kinds per page until the layout measures the free height of the layer (starting value, assumption; #1029, issue 1182). */
const COSTS_PER_PAGE = 4;
const euro = (sum: number | null) =>
  sum === null ? t("costs.unknown") : `${sum.toFixed(2).replace(".", ",")} €`;

/**
 * The one row for the records without a price (US-EQU-09, P-09): it opens the page of the devices on them, so the price is
 * entered where the gap is named; Back returns to the costs. One record is the same list with one entry.
 */
function Unpriced({ missing }: { missing: number }) {
  return (
    <GroupedList>
      <GroupedRow
        id={ROW_ID}
        to={UNPRICED_DEVICES_ADDRESS}
        linkState={pushedState()}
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
 * overlaps (US-QS-32, issue 1940). The types are one inset list (SG-SHAPE-03).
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
        {view.total.missing > 0 ? <Unpriced missing={view.total.missing} /> : null}
        <p className="m-0 text-sm text-muted-foreground">{view.note}</p>
      </Stack>
    </section>
  );
}
