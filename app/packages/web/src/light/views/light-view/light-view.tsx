import type { ApiError, LightData, Response, ZoneUser } from "../../shared/light-api/light-api";
import { zoneName } from "../../shared/texts";
import { ErrorMessage } from "../../shared/ui/message/message";
import { ZoneLayer } from "../../zones/zone-layer/zone-layer";
import { LocationLayer } from "../../zones/location-layer/location-layer";
import { CreateLayers } from "./light-layers/light-layers";
import { LocationColumn } from "./location-column/location-column";
import { useLocationResults } from "./location-results/use-location-results";
import { ZoneColumn } from "./zone-column/zone-column";
import { useZoneResults } from "./zone-results/use-zone-results";
import type { ZoneInput } from "../../zones/zones-view/zones-view";
import type { LocationInput } from "../../zones/locations-view/locations-view";
import type { Derive } from "../../zones/derivation-view/derivation-view";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { PageHeader } from "@/shared/patterns/navigation/page-header/page-header";
import { PageSections } from "@/shared/patterns/layout/page-sections/page-sections";
import { READ_PAGE_PATHS } from "@/shared/patterns/navigation/navigation/navigation";
import { pushedState } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { useIsMd } from "@/shared/platform/browser/use-breakpoint";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../light.de.json";

const t = texts(table);

type AppError = Promise<ApiError | null>;

/**
 * What the undo of a location delete needs (US-LIC-05): `plants` are the archived plants that lost the location, `made` is
 * the new location when an earlier try set it up already (a retry then skips that step), `setUp` hears of the new ID, and
 * `released` ends the hold of the row once the undo is complete.
 */
export interface LocationBack {
  readonly plants: readonly string[];
  readonly made: string | null;
  readonly setUp: (id: string) => void;
  readonly released: () => void;
}

export interface LightActions {
  zoneCreate: (e: ZoneInput, clearNote: () => void) => AppError;
  zoneUpdate: (id: string, e: ZoneInput) => AppError;
  /**
   * `held` runs once the delete worked: the view keeps the row in its place for the undo (SG-FEED-03). A zone that anything
   * uses is refused, with the users in the error, and `held` does not run.
   */
  zoneDelete: (id: string, held: () => void) => AppError;
  /** The undo of a delete: sets the zone up again with its values (a new id); `released` ends the hold of the row. */
  zoneRestore: (id: string, e: ZoneInput, released: () => void) => AppError;
  defaults: () => AppError;
  locationCreate: (e: LocationInput, clearNote: () => void) => AppError;
  /** With `held`, the view says the result itself (a zone change that moved plants, Q-139): the write then says nothing. */
  locationUpdate: (id: string, e: LocationInput, held?: () => void) => AppError;
  /**
   * `held` runs once the delete worked, with the IDs of the archived plants that lost the location (they do not refuse a
   * delete, US-LIC-05): the view keeps the row in its place for the undo (SG-FEED-03).
   */
  locationDelete: (id: string, held: (plants: readonly string[]) => void) => AppError;
  /** The undo of a delete: sets the location up again (a new id), then gives it to the archived plants that lost it. */
  locationRestore: (id: string, e: LocationInput, back: LocationBack) => AppError;
  /** What stands at the location: its plants, sensors and care profiles (Q-139). */
  locationUsers: (id: string) => Promise<Response<readonly ZoneUser[]>>;
  /** What uses the zone: its locations, plants and other entries; the sheet reads it when it opens (issue 1917). */
  zoneUsers: (id: string) => Promise<Response<readonly ZoneUser[]>>;
  zoneDerive: Derive;
}

/** A location without a zone says so in its row, so such rows come first (owner Q-110, US-BES-08, P-09). */
function zonelessFirst(data: LightData): LightData {
  const lacks = (s: LightData["locations"][number]) =>
    Number(zoneName(data.zones, s.lightZoneId) === null);
  return { ...data, locations: [...data.locations].sort((a, b) => lacks(b) - lacks(a)) };
}

/** The way to "Lichtbedarf und Einstufung", which is only read and therefore a page of its own (US-QS-32, SG-NAV-04). */
function ReferenceRow() {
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

/**
 * The management of the locations and light zones (US-QS-19, US-LIC-05) as one page: the heading, the section of the light
 * zones and the section of the locations (side by side from 768 px), each with its create row at the end, and the way to
 * "Lichtbedarf und Einstufung". The page scrolls as a whole. Every change opens a layer.
 */
export function LightView(props: {
  data: LightData;
  actions: LightActions;
  error?: ApiError;
  /** Inside the Sammlung the page header above is the one h1 (issue 1031). */
  hosted?: boolean;
}) {
  const { actions } = props;
  const data = zonelessFirst(props.data);
  const results = useLocationResults(data, actions);
  const zoneResults = useZoneResults(data, actions);
  const wide = useIsMd();
  return (
    <PageSections>
      {props.hosted ? null : <PageHeader title={t("view.title")} />}
      {props.error && <ErrorMessage error={props.error} />}
      <PageSections side={wide}>
        <ZoneColumn data={data} actions={actions} results={zoneResults} />
        <LocationColumn data={data} results={results} />
      </PageSections>
      <ReferenceRow />
      {data.zones.map((z) => (
        <ZoneLayer
          key={z.id}
          zone={z}
          onUpdate={(e) => actions.zoneUpdate(z.id, e)}
          onDelete={() => zoneResults.remove(z)}
          loadUsers={() => actions.zoneUsers(z.id)}
        />
      ))}
      {data.locations.map((s) => (
        <LocationLayer
          key={s.id}
          location={s}
          zones={data.zones}
          onUpdate={(e, plants) => results.update(s, e, plants)}
          onDelete={() => results.remove(s)}
          loadUsers={() => actions.locationUsers(s.id)}
        />
      ))}
      <CreateLayers data={data} actions={actions} />
    </PageSections>
  );
}
