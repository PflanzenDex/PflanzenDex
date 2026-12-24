import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { MoreHelp } from "@/shared/ui/more-help";
import { useEffect, useRef, useState } from "react";
import { SegmentedControl } from "@/shared/patterns/elements/segmented-control/segmented-control";
import { LayerSheet, useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { LightOverviewView } from "../../light-overview-view/light-overview-view";
import { RulesView } from "../../rules-view";
import { DerivationForm } from "../../../zones/derivation-view/derivation-view";
import { locationLayerId } from "../../../zones/location-layer/location-layer";
import { LocationForm } from "../../../zones/locations-view/locations-view";
import { ZoneForm } from "../../../zones/zones-view/zones-view";
import type { Hint, LightData, LightOverview, Response } from "../../../shared/light-api/light-api";
import { refusalText } from "@/shared/lib/error-text";
import type { LightActions } from "../light-view";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../../light.de.json";

const t = texts(table);

/** The layers of the management of locations and light zones (US-QS-19); each opens from the page by its id. */
export const NEW_ZONE = "new-zone";
export const NEW_LOCATION = "new-location";
export const HINTS = "hints";
export const REFERENCE = "reference";

/** The create form of a zone or a location; a saved entry closes the layer, so the list shows it (US-QS-19). */
export function CreateLayers(props: { data: LightData; actions: LightActions }) {
  const { data, actions } = props;
  const zone = useLayer(NEW_ZONE);
  const location = useLayer(NEW_LOCATION);
  return (
    <>
      <LayerSheet id={NEW_ZONE} title={t("lists.newZone")}>
        <ZoneForm
          onSave={async (e, clearNote) => {
            const f = await actions.zoneCreate(e, clearNote);
            if (!f) zone.closeLayer();
            return f;
          }}
          onCancel={zone.closeLayer}
        />
      </LayerSheet>
      <LayerSheet id={NEW_LOCATION} title={t("lists.newLocation")}>
        <LocationForm
          zones={data.zones}
          onSave={async (e, clearNote) => {
            const f = await actions.locationCreate(e, clearNote);
            if (!f) location.closeLayer();
            return f;
          }}
          onCancel={location.closeLayer}
        />
      </LayerSheet>
    </>
  );
}

/** One hint: the location and what is missing, as one row; it opens the form of that location, where the zone is chosen. */
function HintRow({ hint, name }: { hint: Hint; name: string | undefined }) {
  const { openLayer } = useLayer(locationLayerId(hint.locationId));
  // A hint of a location that the list does not hold (it was just deleted) stays readable, as the API worded it (P-10).
  if (name === undefined) return <GroupedRow title={hint.text} meta={hint.nextAction} />;
  return (
    <GroupedRow
      haspopup="dialog"
      title={t("hints.row", { name })}
      onClick={(event) => openLayer(event.currentTarget)}
    />
  );
}

/**
 * Without a hint there is no hints layer, never a sheet with its title alone (US-QS-32, SG-STATE-01, issue 1963): its address
 * leads to the page. The `sheet` leaves the address, else the frame answers that this view does not exist, also to a keeper
 * who goes back after solving the last hint.
 */
function NoHints() {
  const { open, closeLayer } = useLayer(HINTS);
  const left = useRef(false);
  useEffect(() => {
    // Once for each visit of the address: a second run of the effect (StrictMode) must not go back a second step.
    if (!open) left.current = false;
    else if (!left.current) {
      left.current = true;
      closeLayer();
    }
  }, [open, closeLayer]);
  return null;
}

/**
 * Hints (US-BES-08): one neutral row per hint, "Gästezimmer: Lichtzone fehlt", with a chevron that opens the form of that
 * location, so every hint says what to do next (P-09, P-10, issue 1954). No second text and no amber box.
 */
export function HintsLayer({ data }: { data: LightData }) {
  if (data.hints.length === 0) return <NoHints />;
  return (
    <LayerSheet id={HINTS} title={t("layers.hints")}>
      <GroupedList>
        {data.hints.map((h) => (
          <HintRow
            key={h.locationId}
            hint={h}
            name={data.locations.find((l) => l.id === h.locationId)?.name}
          />
        ))}
      </GroupedList>
    </LayerSheet>
  );
}

function OverviewSection(props: { overview: Response<LightOverview>; onRetry: () => void }) {
  const o = props.overview;
  if (o.ok) return <LightOverviewView data={o.value} />;
  return (
    <section aria-labelledby="overview-error" className="min-w-0">
      <Stack>
        <h2 id="overview-error" className="text-base font-semibold">
          {t("overview.title")}
        </h2>
        <EmptyState
          variant="error"
          title={t("reference.loadFailed")}
          description={refusalText(o.error)}
          action={{ label: t("reference.retry"), onClick: props.onRetry }}
        />
      </Stack>
    </section>
  );
}

type Topic = "overview" | "rules" | "derive";
const TOPICS: readonly Topic[] = ["overview", "rules", "derive"];

/**
 * The reference of the light (US-LIC-03, US-LIC-04, US-LIC-01) as three segments, one part at a time, so each fits a
 * layer at 360 x 640 (US-QS-19): the lux overview, the classification rules, the zone of a species. Loaded only while
 * the layer is open.
 */
export function ReferenceLayer(props: {
  data: LightData;
  actions: LightActions;
  overview: Response<LightOverview>;
  onRetry: () => void;
}) {
  const [topic, setTopic] = useState<Topic>("overview");
  return (
    <LayerSheet id={REFERENCE} title={t("layers.reference")}>
      {/* The species of "Übersicht" page by the free height of the layer (issue 1155). */}
      <Stack fill>
        <SegmentedControl
          label={t("reference.parts")}
          options={TOPICS.map((value) => ({ value, label: t(`reference.${value}`) }))}
          value={topic}
          onChange={setTopic}
        />
        {topic === "overview" && (
          <OverviewSection overview={props.overview} onRetry={props.onRetry} />
        )}
        {topic === "rules" && <RulesView zones={props.data.zones} />}
        {topic === "derive" && (
          <section aria-labelledby="assignment" className="min-w-0">
            <Stack>
              <h2 id="assignment" className="text-base font-semibold">
                {t("derive.title")}
              </h2>
              <MoreHelp className="text-sm text-muted-foreground" more={t("derive.more")}>
                {t("derive.text")}
              </MoreHelp>
              <DerivationForm onDerive={props.actions.zoneDerive} />
            </Stack>
          </section>
        )}
      </Stack>
    </LayerSheet>
  );
}
