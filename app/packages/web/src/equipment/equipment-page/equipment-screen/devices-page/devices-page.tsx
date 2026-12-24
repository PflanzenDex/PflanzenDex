import type { MouseEvent, ReactNode } from "react";
import { useLocation, useSearchParams } from "react-router";
import { equipmentCosts } from "@pflanzendex/core";
import { placeHeld } from "@/shared/feedback/undo-row/use-undo";
import { plurals, texts } from "@/shared/lib/text-rules/texts";
import { GroupedList } from "@/shared/lists/grouped-list/grouped-list";
import { EmptySection } from "@/shared/patterns/elements/empty-state/empty-section/empty-section";
import { SegmentedControl } from "@/shared/patterns/elements/segmented-control/segmented-control";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { UNPRICED_TAB } from "@/shared/patterns/navigation/navigation/navigation";
import { PageHeader, type PageActions } from "@/shared/patterns/navigation/page-header/page-header";
import { useDevicesBack } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import type { EquipmentData } from "../../../equipment-api";
import table from "../../../equipment.de.json";
import { NewLayer } from "../layers/equipment-layers/equipment-layers";
import type { useDelete } from "../use-change/use-delete";
import type { useRecord } from "../use-record/use-record";
import { DeviceList } from "./device-list/device-list";

const t = texts(table);
const plural = plurals(table);

type Filter = "all" | typeof UNPRICED_TAB;

/**
 * The filter of the list as it stands in the address (`?tab=unpriced`); every other value shows all. A change replaces the
 * history entry, so one Back leaves the page (SG-NAV-05).
 */
function useFilter(): [Filter, (next: Filter) => void] {
  const [params, setParams] = useSearchParams();
  const { state } = useLocation();
  const filter: Filter = params.get("tab") === UNPRICED_TAB ? UNPRICED_TAB : "all";
  const choose = (next: Filter) =>
    setParams(
      (old) => {
        const copy = new URLSearchParams(old);
        if (next === "all") copy.delete("tab");
        else copy.set("tab", next);
        return copy;
      },
      { replace: true, state },
    );
  return [filter, choose];
}

/**
 * The choice between all records and those without a price, with their counts (US-EQU-09, SG-SEARCH-03). It is there while a
 * record has no price, and while the filter is set, so the filtered state always shows and can be left.
 */
function PriceFilter(props: {
  total: number;
  missing: number;
  value: Filter;
  onChange: (next: Filter) => void;
}) {
  if (props.missing === 0 && props.value === "all") return null;
  return (
    <SegmentedControl<Filter>
      label={t("items.filter")}
      options={[
        {
          value: "all",
          label: t("items.all", { count: props.total }),
          shortLabel: t("items.allShort"),
        },
        {
          value: UNPRICED_TAB,
          label: t("items.unpriced", { count: props.missing }),
          shortLabel: t("layers.unpriced"),
        },
      ]}
      value={props.value}
      onChange={props.onChange}
    />
  );
}

/**
 * The records the filter lets through, as rows. The count heads the list (SG-LIST-08); while the filter stands above it, its
 * segments carry the counts instead. Without a record the list says so in one line and offers the next step: to record one,
 * or, filtered, to leave the page once the last price is entered (SG-STATE-01, US-QS-32, US-EQU-09).
 */
function Records(props: {
  data: EquipmentData;
  del: ReturnType<typeof useDelete>;
  filter: Filter;
  headed: boolean;
  onRecord: (event: MouseEvent<HTMLElement>) => void;
  onDone: () => void;
}) {
  const { data, del, filter } = props;
  const all = placeHeld(data.items, del.held, (item) => item.id);
  const unpriced = filter === UNPRICED_TAB;
  const rows = unpriced ? all.filter((item) => item.priceEur === null) : all;
  if (rows.length === 0)
    return (
      <EmptySection
        text={t(unpriced ? "unpriced.none" : "items.none.line")}
        action={
          unpriced
            ? { label: t("unpriced.done"), onClick: props.onDone }
            : { label: t("items.none.action"), onClick: props.onRecord }
        }
      />
    );
  const list = (
    <DeviceList
      rows={rows}
      zones={data.zones.zones}
      del={del}
      label={t(unpriced ? "unpriced.label" : "items.label")}
    />
  );
  return props.headed ? (
    <GroupedList
      free
      sticky="page"
      level={2}
      label={plural.counted("items.head", data.items.length)}
    >
      {list}
    </GroupedList>
  ) : (
    list
  );
}

/**
 * The bar of a page of the equipment (the list "Geräte" and the pages of its topics): the way back to the Sammlung, the title
 * and the "+" (SG-HEAD-04, SG-HEAD-05). The screen draws it above the load state, so nothing in it moves while the page loads
 * or after a failed load (SG-STATE-02).
 */
export function PageTitleBar(props: {
  headingId: string;
  title: string;
  actions: PageActions | undefined;
}) {
  const back = useDevicesBack();
  return (
    <PageHeader
      headingId={props.headingId}
      title={props.title}
      back={back}
      {...(props.actions ? { actions: props.actions } : {})}
    />
  );
}

/**
 * The list "Geräte" as a page of its own (`/collection/devices`, US-QS-32, US-EQU-01, SG-NAV-04). "Ohne Preis" is its filtered
 * state, not a second page (US-EQU-09): "Kosten" opens it directly, and Back leads there again. A device opens above the page,
 * so Back from it returns to the same list with its filter.
 */
export function DevicesPage(props: {
  data: EquipmentData;
  del: ReturnType<typeof useDelete>;
  record: ReturnType<typeof useRecord>;
  /** The refusal of a write, shown here unless a layer covers the page (P-10). */
  outcome: ReactNode;
}) {
  const { data, del, record } = props;
  const back = useDevicesBack();
  const sheet = useSearchParams()[0].get("sheet");
  const [filter, choose] = useFilter();
  const missing = equipmentCosts(data.items).total.missing;
  return (
    <Stack>
      {sheet === null ? props.outcome : null}
      <PriceFilter total={data.items.length} missing={missing} value={filter} onChange={choose} />
      <Records
        data={data}
        del={del}
        filter={filter}
        headed={missing === 0 && filter === "all"}
        onRecord={(event) => record.openLayer(event.currentTarget)}
        onDone={back.onBack}
      />
      <NewLayer data={data} record={record} />
    </Stack>
  );
}
