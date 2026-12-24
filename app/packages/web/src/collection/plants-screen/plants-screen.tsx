import type { SpecimenCard, SpecimenSummary } from "@pflanzendex/core";
import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import type { CardPages } from "../specimens/cards/use-card-pages";
import { PlantTile } from "./rows/plant-tile/plant-tile";
import { OBJECT_GROUP } from "@/shared/lists/grouped-list/group-classes";
import { plurals, texts } from "@/shared/lib/text-rules/texts";
import { GroupedList } from "@/shared/lists/grouped-list/grouped-list";
import { placeHeld } from "@/shared/feedback/undo-row/use-undo";
import { ArchivedRow } from "./rows/archived-row/archived-row";
import { PlantLayers } from "./plant-layers/plant-layers";
import { PlantPage } from "./plant-page/plant-page";
import { useHintPrefetch } from "./plant-layers/plant-layers.hint";
import table from "./plants-screen.de.json";
import { plantHintOccasionsOf, type LayerProps } from "./plant-layers/layer-ids";
import { LocationSections } from "./location-sections/location-sections";
import { pagingOf, usePageSize } from "./plants-parts/plants-paging/plants-paging";
import { ZoneInsightRow } from "./rows/zone-insight/zone-insight";
import { PageHeader } from "@/shared/patterns/navigation/page-header/page-header";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { usePlantsAddAction } from "./plants-parts/plants-bar/plants-bar";
import type { ReportActions } from "@/shared/patterns/navigation/page-header/add-action/add-action";

const t = texts(table);
const plural = plurals(table);

type Props = LayerProps & {
  /** Adds a plant: the app opens the quick flow (US-ONB-01), otherwise the species catalog. */
  onSpeciesChoose: () => void;
  /** Shown below the title of a destination: the heading is then a screen reader section name. */
  embedded?: boolean;
  /** The bar of the destination takes the action "+" (SG-HEAD-05); without it the screen's own header carries it. */
  onBarActions?: ReportActions;
  /** Groups the plants by location and zone: one section per location (SG-LIST-06). */
  groupBy?: "location";
  /** The plants as the server pages them (FR-BES-23): `cards` of the layer props are the loaded ones of this list. */
  plants: CardPages;
  /** The counts over all plants (US-BES-06): the empty state, the total and the groups come from them. */
  summary: SpecimenSummary;
  /** A form of a plant is open above the list (US-QS-32): no layer of the plants is, so one sheet shows at a time (SG-SHEET-03). */
  formOpen?: boolean;
  /** The plant whose page the address names (`/collection/plant/<id>`, FX-41.2): it shows in place of the list. */
  plantId?: string;
};

// The plants are one flat group in one column at every width (US-QS-32, FX-35): no group inside a group.
const TILES = OBJECT_GROUP;

function Tiles(props: Props & { items: readonly SpecimenCard[]; resetKey: string }) {
  const size = usePageSize();
  const held = props.held ?? [];
  const items = placeHeld(props.items, held, (card) => card.id);
  return (
    <ScrollEntries
      items={items}
      pageSize={size}
      label={t("list.label")}
      resetKey={props.resetKey}
      getKey={(card) => card.id}
      listClassName={TILES}
      paging={pagingOf(props.plants, props.summary.total)}
      renderItem={(card) => {
        const hold = held.find((h) => h.key === card.id);
        return hold ? (
          <ArchivedRow
            card={card}
            result={hold.result}
            onUndo={() => props.onUndoArchive?.(card)}
            refusal={props.refusals?.[card.id]}
          />
        ) : (
          <PlantTile card={card} access={props.photoAccess} holdsUndo />
        );
      }}
    />
  );
}

/**
 * The plants of the Sammlung on one screen (US-QS-19): one insight row about the light zones and a page of compact
 * tiles. The grouping is chosen in the menu "Ansicht" of the bar, which also opens the archive; the layers hold the zones, the archive
 * and the plant with its card and actions. Every view says what to do next (P-09).
 */
function PlantsList(props: Props) {
  const ownActions = usePlantsAddAction({
    report: props.onBarActions,
    count: props.summary.total + (props.held?.length ?? 0),
    onAdd: props.onSpeciesChoose,
  });
  // The row of an archived plant keeps the list on screen for the undo window, also when it was the last plant (P-10).
  const body =
    props.summary.total === 0 && (props.held ?? []).length === 0 ? (
      <EmptyState
        title={t("empty.title")}
        description={t("empty.description")}
        action={{ label: t("empty.action"), onClick: props.onSpeciesChoose }}
      />
    ) : props.groupBy === "location" ? (
      <LocationSections
        summary={props.summary}
        photoAccess={props.photoAccess}
        level={props.embedded ? 3 : 2}
      />
    ) : (
      // The heading of the list counts the plants, so nothing under the title does (US-QS-32, issue 3070).
      <GroupedList
        free
        sticky="page"
        level={props.embedded ? 3 : 2}
        label={plural.counted("all", props.summary.total)}
      >
        <Tiles {...props} items={props.cards} resetKey="all" />
      </GroupedList>
    );
  return (
    <section aria-labelledby="collection-title" className="flex min-h-0 flex-1 flex-col">
      {/* min-h-0: the list below the title takes the free height and scrolls in its box; at a larger text size the list keeps its minimum and the frame scrolls (issue 1113). */}
      <Stack fill>
        {props.embedded ? (
          <h2 id="collection-title" className="sr-only">
            {t("list.label")}
          </h2>
        ) : (
          <PageHeader
            headingId="collection-title"
            title={t("title")}
            {...(ownActions ? { actions: ownActions } : {})}
          />
        )}
        {/* The light-zone row stands above the list (F-0114, US-QS-32); the add action and the archive are in the bar (SG-HEAD-05). */}
        <ZoneInsightRow distribution={props.distribution} />
        {body}
      </Stack>
      {props.formOpen ? null : (
        <PlantLayers {...props} hintOccasions={plantHintOccasionsOf(props.summary)} />
      )}
    </section>
  );
}

/**
 * The plants of the Sammlung: their list, or, when the address names a plant (`/collection/plant/<id>`), the page of that plant
 * in its place (US-QS-32, SG-NAV-04, FX-41.2). The rows that were loaded stay with the area, so Back shows the list as it was.
 */
export function PlantsScreen(props: Props) {
  const { plantId, ...list } = props;
  // The request of the calm hint starts once while the plants show, the list or a page of a plant (US-ONB-07, US-QS-23, issue 2384).
  useHintPrefetch(props.slots?.hintPrefetch, plantHintOccasionsOf(props.summary));
  if (plantId === undefined) return <PlantsList {...list} />;
  return (
    <PlantPage
      id={plantId}
      cards={props.cards}
      photoAccess={props.photoAccess}
      slots={props.slots}
      hintOccasions={plantHintOccasionsOf(props.summary)}
      locations={props.locations}
      onLocate={props.onLocate}
      onManage={props.onManage}
      onMeasure={props.onMeasure}
      onArchive={props.onArchive}
      onRepot={props.onRepot}
      onMark={props.onMark}
      markUndo={props.markUndo}
      onCatchDate={props.onCatchDate}
      onLightZone={props.onLightZone}
      archived={props.archived}
      restoredHeld={props.restoredHeld}
      refusals={props.refusals}
      onRestore={props.onRestore}
      onArchivedCatchDate={props.onArchivedCatchDate}
      onArchiveReason={props.onArchiveReason}
    />
  );
}
