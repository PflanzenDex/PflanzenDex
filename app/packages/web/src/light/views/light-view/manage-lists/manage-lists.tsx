import { useLocation, useSearchParams } from "react-router";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { useIsMd } from "@/shared/platform/browser/use-breakpoint";
import { modeChangeState } from "@/shared/platform/routing/tab-stack/tab-stack";
import { SectionSwipe } from "@/shared/patterns/elements/side-swipe/section-swipe/section-swipe";
import { READ_PAGE_PATHS } from "@/shared/patterns/navigation/navigation/navigation";
import {
  BELOW,
  pushedFrom,
  pushedState,
} from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { useRowPageSize } from "@/shared/patterns/responsive/entry-list/row-page-size";
import { SegmentedControl } from "@/shared/patterns/elements/segmented-control/segmented-control";
import type { LightData } from "../../../shared/light-api/light-api";
import type { LightActions } from "../light-view";
import { AddButton, type ListKind } from "../list-column/list-column";
import { LocationColumn } from "../location-column/location-column";
import type { LocationResults } from "../location-results/use-location-results";
import { ZoneColumn } from "../zone-column/zone-column";
import type { ZoneResults } from "../zone-results/use-zone-results";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { PageSections } from "@/shared/patterns/layout/page-sections/page-sections";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../../light.de.json";

const t = texts(table);

/** The list on a phone: `zones` (default) or `locations`, in the address (US-QS-19). */
export const LIST_PARAM = "list";

/** The list a phone shows, and the choice of the other one, which takes its place in the history (SG-NAV-05). */
function useShownList(): [ListKind, (next: ListKind) => void] {
  const [params, setParams] = useSearchParams();
  const { state } = useLocation();
  const list: ListKind = params.get(LIST_PARAM) === "locations" ? "locations" : "zones";
  const choose = (next: ListKind) => {
    const query = new URLSearchParams(params);
    if (next === "zones") query.delete(LIST_PARAM);
    else query.set(LIST_PARAM, "locations");
    // The replace leaves the page below the entry as it is: a way back to it stays (issue 3477).
    const below = (state as Record<string, unknown> | null)?.[BELOW];
    const kept = typeof below === "string" ? pushedFrom(below) : {};
    setParams(query, { replace: true, state: { ...modeChangeState(state), ...kept } });
  };
  return [list, choose];
}

/**
 * The zones and the locations (US-QS-19): one list at a time on a phone, chosen by two segments with their counts or by a
 * sideways swipe (US-QS-34); from 768 px both side by side, each with its own heading and "+", paged with compact rows.
 */
export function ManageLists(props: {
  data: LightData;
  actions: LightActions;
  results: LocationResults;
  zoneResults: ZoneResults;
}) {
  const { data, actions, results, zoneResults } = props;
  const [list, choose] = useShownList();
  const size = useRowPageSize();
  const wide = useIsMd();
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
      <SectionSwipe off={wide}>
        <div className="flex min-h-24 min-w-0 flex-1">
          <PageSections side fill>
            <ZoneColumn
              data={data}
              active={list === "zones"}
              size={size}
              actions={actions}
              results={zoneResults}
            />
            <LocationColumn
              data={data}
              active={list === "locations"}
              size={size}
              results={results}
            />
          </PageSections>
        </div>
      </SectionSwipe>
    </>
  );
}

/** The way to "Lichtbedarf und Einstufung", which is only read and therefore a page of its own (US-QS-32, SG-NAV-04). */
export function ReferenceRow() {
  return (
    <GroupedList>
      <GroupedRow
        id="row-light-reference"
        to={READ_PAGE_PATHS.lightReference}
        linkState={pushedState()}
        title={t("notices.reference")}
      />
    </GroupedList>
  );
}
