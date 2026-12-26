import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import { useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { UndoRow } from "@/shared/feedback/undo-row/undo-row";
import { placeHeld } from "@/shared/feedback/undo-row/use-undo";
import type { LightData, LightLocation } from "../../../shared/light-api/light-api";
import { ErrorMessage } from "../../../shared/ui/message/message";
import { kindText, zoneName } from "../../../shared/texts";
import { locationLayerId } from "../../../zones/location-layer/location-layer";
import { NEW_LOCATION } from "../light-layers/light-layers";
import { ColumnHeader, column } from "../list-column/list-column";
import { LIGHT_ROW_LIST, LightRow } from "../light-row/light-row";
import type { LocationResults } from "../location-results/use-location-results";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../../light.de.json";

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

/** The list of the locations: rows with their zone and kind, paged (US-QS-19). */
export function LocationColumn(props: {
  data: LightData;
  active: boolean;
  size: number;
  results: LocationResults;
}) {
  const { data, results } = props;
  // A deleted location keeps its place until its undo window ends, so the list never shows a gap or an empty state at once.
  const rows = placeHeld(data.locations, results.deleted, (s) => s.id);
  return (
    <section aria-label={t("lists.locations")} className={column(props.active)}>
      <Stack fill>
        <ColumnHeader title={t("lists.locations")} kind="locations" />
        {rows.length === 0 ? (
          <LocationEmpty />
        ) : (
          <ScrollEntries
            items={rows}
            pageSize={props.size}
            label={t("lists.locations")}
            listClassName={LIGHT_ROW_LIST}
            getKey={(s) => s.id}
            renderItem={(s) => <LocationItem s={s} data={data} results={results} />}
          />
        )}
      </Stack>
    </section>
  );
}

function LocationEmpty() {
  const { openLayer } = useLayer(NEW_LOCATION);
  return (
    <EmptyState
      title={t("lists.locationsNone.title")}
      description={t("lists.locationsNone.description")}
      action={{ label: t("lists.locationsNone.action"), onClick: () => openLayer() }}
    />
  );
}
