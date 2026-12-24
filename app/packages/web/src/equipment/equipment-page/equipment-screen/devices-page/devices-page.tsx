import type { MouseEvent, ReactNode } from "react";
import { useLocation, useSearchParams } from "react-router";
import { equipmentCosts } from "@pflanzendex/core";
import { placeHeld } from "@/shared/feedback/undo-row/use-undo";
import { texts } from "@/shared/lib/text-rules/texts";
import { EmptySection } from "@/shared/patterns/elements/empty-state/empty-section/empty-section";
import { SegmentedControl } from "@/shared/patterns/elements/segmented-control/segmented-control";
import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import { UNPRICED_TAB } from "@/shared/patterns/navigation/navigation/navigation";
import { useDevicesBack } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import type { EquipmentData } from "../../../equipment-api";
import table from "../../../equipment.de.json";
import { NewLayer } from "../layers/equipment-layers/equipment-layers";
import type { useDelete } from "../use-change/use-delete";
import type { useRecord } from "../use-record/use-record";
import { DeviceList } from "./device-list/device-list";

const t = texts(table);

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
 * The records the filter lets through, as rows. Without a record the list says so in one line and offers the next step: to
 * record one, or, filtered, to leave the page once the last price is entered (SG-STATE-01, US-QS-32, US-EQU-09).
 */
function Records(props: {
  data: EquipmentData;
  del: ReturnType<typeof useDelete>;
  filter: Filter;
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
  return (
    <DeviceList
      rows={rows}
      zones={data.zones.zones}
      del={del}
      label={t(unpriced ? "unpriced.label" : "items.label")}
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
  return (
    <FullView title={t("page.title")} back={back}>
      {sheet === null ? props.outcome : null}
      <PriceFilter
        total={data.items.length}
        missing={equipmentCosts(data.items).total.missing}
        value={filter}
        onChange={choose}
      />
      <Records
        data={data}
        del={del}
        filter={filter}
        onRecord={(event) => record.openLayer(event.currentTarget)}
        onDone={back.onBack}
      />
      <NewLayer data={data} record={record} />
    </FullView>
  );
}
