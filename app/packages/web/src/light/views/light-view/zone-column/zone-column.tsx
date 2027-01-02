import { EmptySection } from "@/shared/patterns/elements/empty-state/empty-section/empty-section";
import { GroupedList } from "@/shared/lists/grouped-list/grouped-list";
import { GROUP, HAIRLINE } from "@/shared/lists/grouped-list/group-classes";
import { UndoRow } from "@/shared/feedback/undo-row/undo-row";
import { placeHeld } from "@/shared/feedback/undo-row/use-undo";
import { zoneLabel } from "@pflanzendex/core";
import type { LightData, LightZone } from "../../../shared/light-api/light-api";
import { ErrorMessage } from "../../../shared/ui/message/message";
import { lux } from "../../../shared/texts";
import { zoneLayerId } from "../../../zones/zone-layer/zone-layer";
import type { LightActions } from "../light-view";
import { NEW_ZONE } from "../light-layers/light-layers";
import { AddRow, LightRow } from "../light-row/light-row";
import type { ZoneResults } from "../zone-results/use-zone-results";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../../light.de.json";

const t = texts(table);

/**
 * A deleted zone stays in its place for the undo window as "Gelöscht · Rückgängig" (SG-FEED-01, SG-FEED-03, US-LIC-05).
 * The item of the list has no padding of its own, so the row brings the inset of a list row and keeps its 44 px. A refused
 * undo says why under the row (P-10).
 */
function DeletedRow({ z, results }: { z: LightZone; results: ZoneResults }) {
  const hold = results.deleted.find((h) => h.key === z.id);
  return (
    <>
      <div className="flex min-h-11 items-center px-4 py-3">
        <UndoRow
          result={hold?.result ?? ""}
          subject={t("zoneDelete.subject", { name: z.name })}
          onUndo={() => results.undo(z)}
          busy={results.undoing === z.id}
          needsNetwork
        />
      </div>
      {results.refused?.id === z.id && (
        <div className="px-4 pb-3">
          <ErrorMessage error={results.refused.error} />
        </div>
      )}
    </>
  );
}

/**
 * The section of the zones (US-QS-19): their rows with the lux ceiling and, as its last row, the way to a new zone
 * (SG-HEAD-05). Without a zone one line offers the four standard zones (US-LIC-05, SG-STATE-01).
 */
export function ZoneColumn(props: {
  data: LightData;
  actions: LightActions;
  results: ZoneResults;
}) {
  const { actions, results } = props;
  // A deleted zone keeps its place until its undo window ends, so the list never shows a gap or an empty state at once.
  const rows = placeHeld(props.data.zones, results.deleted, (z) => z.id);
  return (
    <GroupedList
      free
      label={t("lists.zonesCount", { count: props.data.zones.length })}
      className="md:flex-1"
    >
      <Stack>
        {rows.length === 0 && (
          <EmptySection
            text={t("lists.zonesNone.description")}
            action={{
              label: t("lists.zonesNone.action"),
              onClick: () => void actions.defaults(),
              needsNetwork: true,
            }}
          />
        )}
        <ul className={GROUP}>
          {rows.map((z) => (
            <li key={z.id} className={HAIRLINE}>
              {results.deleted.some((h) => h.key === z.id) ? (
                <DeletedRow z={z} results={results} />
              ) : (
                <LightRow
                  name={zoneLabel(z.name)}
                  meta={t("lists.upTo", { lux: lux(z.luxCeiling) })}
                  layer={zoneLayerId(z.id)}
                />
              )}
            </li>
          ))}
          <AddRow layer={NEW_ZONE} title={t("zone.createLabel")} />
        </ul>
      </Stack>
    </GroupedList>
  );
}
