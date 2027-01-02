import { useRef } from "react";
import { EmptySection } from "@/shared/patterns/elements/empty-state/empty-section/empty-section";
import { GroupedList } from "@/shared/lists/grouped-list/grouped-list";
import { GROUP, HAIRLINE } from "@/shared/lists/grouped-list/group-classes";
import { UndoRow } from "@/shared/feedback/undo-row/undo-row";
import { placeHeld } from "@/shared/feedback/undo-row/use-undo";
import type { LightData, LightLocation } from "../../../shared/light-api/light-api";
import { ErrorMessage } from "../../../shared/ui/message/message";
import { kindText, zoneName } from "../../../shared/texts";
import { locationLayerId } from "../../../zones/location-layer/location-layer";
import { NEW_LOCATION } from "../light-layers/light-layers";
import { AddRow, LightRow } from "../light-row/light-row";
import type { LocationResults } from "../location-results/use-location-results";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../../light.de.json";
import { useLocationArrival } from "./use-location-arrival";

const t = texts(table);

/**
 * A deleted location stays in its place for the undo window as "Gelöscht · Rückgängig" (SG-FEED-01, SG-FEED-03, US-LIC-05).
 * The item of the list has no padding of its own, so the row brings the inset of a list row and keeps its 44 px. A refused
 * undo says why under the row (P-10).
 */
function DeletedRow({ s, results }: { s: LightLocation; results: LocationResults }) {
  const hold = results.deleted.find((h) => h.key === s.id);
  return (
    <>
      <div className="flex min-h-11 items-center px-4 py-3">
        <UndoRow
          result={hold?.result ?? ""}
          subject={t("locationDelete.subject", { name: s.name })}
          onUndo={() => results.undo(s)}
          busy={results.undoing === s.id}
          needsNetwork
        />
      </div>
      {results.refused?.id === s.id && (
        <div className="px-4 pb-3">
          <ErrorMessage error={results.refused.error} />
        </div>
      )}
    </>
  );
}

/** One location: its row, and under it the plants a zone change moved, for the undo window (Q-139). */
function LocationItem({
  s,
  data,
  results,
}: {
  s: LightLocation;
  data: LightData;
  results: LocationResults;
}) {
  if (results.deleted.some((h) => h.key === s.id)) return <DeletedRow s={s} results={results} />;
  const moved = results.moved.find((h) => h.key === s.id);
  return (
    <>
      <LightRow
        name={s.name}
        meta={`${zoneName(data.zones, s.lightZoneId) ?? t("lists.noZone")} · ${kindText(s.kind)}`}
        layer={locationLayerId(s.id)}
      />
      {moved && <p className="px-4 pb-3 text-sm text-muted-foreground">{moved.result}</p>}
    </>
  );
}

/**
 * The section of the locations (US-QS-19): their rows with zone and kind and, as its last row, the way to a new location
 * (SG-HEAD-05). Without a location one line says what one is for; the create row is its step (SG-STATE-01). The address
 * `list=locations` opens the page here (`useLocationArrival`).
 */
export function LocationColumn(props: { data: LightData; results: LocationResults }) {
  const { data, results } = props;
  const section = useRef<HTMLElement>(null);
  useLocationArrival(section);
  // A deleted location keeps its place until its undo window ends, so the list never shows a gap or an empty state at once.
  const rows = placeHeld(data.locations, results.deleted, (s) => s.id);
  return (
    <GroupedList
      free
      ref={section}
      label={t("lists.locationsCount", { count: data.locations.length })}
      className="md:flex-1"
    >
      <Stack>
        {rows.length === 0 && <EmptySection text={t("lists.locationsNone.description")} />}
        <ul className={GROUP}>
          {rows.map((s) => (
            <li key={s.id} className={HAIRLINE}>
              <LocationItem s={s} data={data} results={results} />
            </li>
          ))}
          <AddRow layer={NEW_LOCATION} title={t("location.createLabel")} />
        </ul>
      </Stack>
    </GroupedList>
  );
}
