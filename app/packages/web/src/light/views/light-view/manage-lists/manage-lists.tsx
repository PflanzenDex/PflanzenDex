import { useSearchParams } from "react-router";
import { LayerOpener } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { useRowPageSize } from "@/shared/patterns/responsive/entry-list/row-page-size";
import { SegmentedControl } from "@/shared/patterns/elements/segmented-control/segmented-control";
import type { LightData } from "../../../shared/light-api/light-api";
import { HINTS, REFERENCE } from "../light-layers/light-layers";
import type { LightActions } from "../light-view";
import { AddButton, type ListKind } from "../list-column/list-column";
import { LocationColumn } from "../location-column/location-column";
import type { LocationResults } from "../location-results/use-location-results";
import { ZoneColumn } from "../zone-column/zone-column";
import type { ZoneResults } from "../zone-results/use-zone-results";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { PageSections } from "@/shared/patterns/layout/page-sections/page-sections";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../../light.de.json";

const t = texts(table);

/** The list on a phone: `zones` (default) or `locations`, in the address (US-QS-19). */
export const LIST_PARAM = "list";

/**
 * The zones and the locations (US-QS-19): one list at a time on a phone, chosen by two segments with their counts; from
 * 768 px both side by side, each with its own heading and "+", paged with compact rows.
 */
export function ManageLists(props: {
  data: LightData;
  actions: LightActions;
  results: LocationResults;
  zoneResults: ZoneResults;
}) {
  const { data, actions, results, zoneResults } = props;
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
      <div className="md:hidden">
        <ControlRow nowrap justify="split">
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
        </ControlRow>
      </div>
      {/* The lists take the free height of the view, page by page (US-QS-19, issue 1155). The box keeps the `min-h-24` of its
          lists: at 200 % text it does not collapse under them, the frame scrolls and the notices below stay below (US-QS-15). */}
      <div className="flex min-h-24 min-w-0 flex-1">
        <PageSections side fill>
          <ZoneColumn
            data={data}
            active={list === "zones"}
            size={size}
            actions={actions}
            results={zoneResults}
          />
          <LocationColumn data={data} active={list === "locations"} size={size} results={results} />
        </PageSections>
      </div>
    </>
  );
}

/** The notices of the page: the hints as a layer and the reference of the light as a layer (US-QS-19). */
export function Notices({ data }: { data: LightData }) {
  return (
    <Stack dense>
      {data.hints.length > 0 && (
        <LayerOpener id={HINTS} className="w-full">
          {t("notices.hints", { count: data.hints.length })}
        </LayerOpener>
      )}
      <LayerOpener id={REFERENCE} className="w-full">
        {t("notices.reference")}
      </LayerOpener>
    </Stack>
  );
}
