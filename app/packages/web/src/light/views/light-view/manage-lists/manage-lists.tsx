import { useSearchParams } from "react-router";
import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import { LayerOpener } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { useRowPageSize } from "@/shared/patterns/responsive/entry-list/row-page-size";
import { SegmentedControl } from "@/shared/patterns/elements/segmented-control/segmented-control";
import { zoneLabel } from "@pflanzendex/core";
import type { LightData } from "../../../shared/light-api/light-api";
import { lux } from "../../../shared/texts";
import { zoneLayerId } from "../../../zones/zone-layer/zone-layer";
import { HINTS, REFERENCE } from "../light-layers/light-layers";
import type { LightActions } from "../light-view";
import { AddButton, ColumnHeader, column, type ListKind } from "../list-column/list-column";
import { LocationColumn } from "../location-column/location-column";
import { LIGHT_ROW_LIST, LightRow } from "../light-row/light-row";
import type { LocationResults } from "../location-results/use-location-results";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../../light.de.json";

const t = texts(table);

/** The list on a phone: `zones` (default) or `locations`, in the address (US-QS-19). */
export const LIST_PARAM = "list";

/** The list of the zones: rows with their lux ceiling, paged (US-QS-19). */
function ZoneColumn(props: {
  zones: LightData["zones"];
  active: boolean;
  size: number;
  actions: LightActions;
}) {
  return (
    <section aria-label={t("lists.zones")} className={column(props.active)}>
      <ColumnHeader title={t("lists.zones")} kind="zones" />
      {props.zones.length === 0 ? (
        <ZoneEmpty actions={props.actions} />
      ) : (
        <ScrollEntries
          items={props.zones}
          pageSize={props.size}
          label={t("lists.zones")}
          listClassName={LIGHT_ROW_LIST}
          getKey={(z) => z.id}
          renderItem={(z) => (
            <LightRow
              name={zoneLabel(z.name)}
              meta={t("lists.upTo", { lux: lux(z.luxCeiling) })}
              layer={zoneLayerId(z.id)}
            />
          )}
        />
      )}
    </section>
  );
}

/**
 * The zones and the locations (US-QS-19): one list at a time on a phone, chosen by two segments with their counts; from
 * 768 px both side by side, each with its own heading and "+", paged with compact rows.
 */
export function ManageLists(props: {
  data: LightData;
  actions: LightActions;
  results: LocationResults;
}) {
  const { data, actions, results } = props;
  const [params, setParams] = useSearchParams();
  const size = useRowPageSize();
  const list: ListKind = params.get(LIST_PARAM) === "locations" ? "locations" : "zones";
  const choose = (next: ListKind) => {
    const query = new URLSearchParams(params);
    if (next === "zones") query.delete(LIST_PARAM);
    else query.set(LIST_PARAM, "locations");
    setParams(query, { state: { keepFocus: true } });
  };
  return (
    <>
      <div className="flex items-center justify-between gap-2 md:hidden">
        <SegmentedControl
          label={t("lists.both")}
          options={[
            { value: "zones", label: t("lists.zonesCount", { count: data.zones.length }) },
            {
              value: "locations",
              label: t("lists.locationsCount", { count: data.locations.length }),
            },
          ]}
          value={list}
          onChange={choose}
        />
        <AddButton kind={list} />
      </div>
      {/* The lists take the free height of the view, page by page (US-QS-19, issue 1155). The grid keeps the `min-h-24` of its
          lists: at 200 % text it does not collapse under them, the frame scrolls and the notices below stay below (US-QS-15). */}
      <div className="grid min-h-24 min-w-0 flex-1 grid-rows-[minmax(0,1fr)] gap-4 md:grid-cols-2">
        <ZoneColumn zones={data.zones} active={list === "zones"} size={size} actions={actions} />
        <LocationColumn data={data} active={list === "locations"} size={size} results={results} />
      </div>
    </>
  );
}

function ZoneEmpty({ actions }: { actions: LightActions }) {
  return (
    <EmptyState
      title={t("lists.zonesNone.title")}
      description={t("lists.zonesNone.description")}
      action={{ label: t("lists.zonesNone.action"), onClick: () => void actions.defaults() }}
    />
  );
}

/** The notices of the page: the hints as a layer and the reference of the light as a layer (US-QS-19). */
export function Notices({ data }: { data: LightData }) {
  return (
    <div className="flex flex-col gap-2">
      {data.hints.length > 0 && (
        <LayerOpener id={HINTS} className="w-full">
          {t("notices.hints", { count: data.hints.length })}
        </LayerOpener>
      )}
      <LayerOpener id={REFERENCE} className="w-full">
        {t("notices.reference")}
      </LayerOpener>
    </div>
  );
}
