import { Suspense, type ReactNode, type Ref } from "react";
import type { SpecimenCard } from "@pflanzendex/core";
import type { MenuItem } from "@/shared/patterns/display/panels/menu/menu";
import type { PhotoAccess } from "@/shared/platform/browser/use-stored-photo";
import { texts } from "@/shared/lib/text-rules/texts";
import { Measurement } from "../../../specimens/cards/specimen-card/specimen-card";
import type {
  Handlers,
  LayerProps,
  PlantNote,
  SlotFallback,
  SlotRender,
} from "../../plant-layers/layer-ids";
import table from "../../plant-layers/plant-layers.de.json";
import { PlantCareTab } from "../../plant-layers/plant-layer/plant-care-tab/plant-care-tab";
import { PlantLocation } from "../../plant-layers/plant-layer/plant-location/plant-location";
import { RepotFacts } from "../../../markers/repot/repot-plan/repot-facts/repot-facts";
import { PlantOverview } from "../../plant-layers/plant-layer/plant-overview/plant-overview";
import {
  PlantSlotSkeleton,
  type SlotPart,
} from "../../plant-layers/plant-layer/plant-layer.skeleton";
import { HistoryTab, Slot } from "../../plant-layers/plant-layer/plant-layer.slot";
import { TABS, type usePlantTab } from "../use-plant-tab";
import { GrowthLink, HistoryRow } from "../history-link/history-link";

const t = texts(table);
/** The status names of a plant and a cutting, compared as values (FR-QG-12); a cutting gets no repot plan (US-BES-04). */
const PLANT_STATUS = "plant" as const;
const CUTTING_STATUS = "cutting" as const;

/** What the page of a plant needs from the screen: the card, the access, the slots and the handlers of its actions. */
export type PlantPageProps = Handlers &
  Pick<LayerProps, "slots" | "hintOccasions" | "locations" | "onLocate" | "onManage"> & {
    card: SpecimenCard;
    photoAccess: PhotoAccess;
  };

/**
 * The rarer actions behind "Mehr": each opens its existing flow. A form is a sheet over the page (US-QS-32, SG-SHEET-03).
 * Archiving opens nothing and asks nothing: it archives at once, returns to the list and leaves its undo in the place of
 * the plant there (US-BES-07, SG-FEED-03, issue 1977).
 */
export function moreItems(
  card: SpecimenCard,
  h: Handlers,
  archive: (() => void) | undefined,
  printLabel?: () => void,
): MenuItem[] {
  const run = (act: ((e: SpecimenCard) => void) | undefined, label: string): MenuItem[] =>
    act ? [{ label, onSelect: () => act(card) }] : [];
  return [
    ...run(h.onRepot, card.status === CUTTING_STATUS ? t("menu.repot") : t("menu.repotPlant")),
    ...run(h.onMark, t("menu.mark")),
    ...run(h.onCatchDate, t("menu.catchDate")),
    ...(printLabel ? [{ label: t("menu.printLabel"), onSelect: printLabel }] : []),
    // Archiving writes at once, so offline its item is inactive and says why (US-QS-30).
    ...(archive ? [{ label: t("menu.archive"), onSelect: archive, needsNetwork: true }] : []),
  ];
}

/** A part that holds no room while its chunk loads: its line shows only with a figure (US-ACH-05, SG-SHAPE-09). */
const noShape: SlotFallback = () => null;

/** The tab "Standort": the location of the plant, with each action only when the screen gave its handler. */
function locationTab(p: PlantPageProps): ReactNode {
  const { card } = p;
  const lightZone = p.onLightZone;
  return (
    <PlantLocation
      card={card}
      locations={p.locations}
      onLocate={
        p.onLocate
          ? async (locationId, success) =>
              (await p.onLocate?.(card.id, locationId, success)) ?? null
          : undefined
      }
      onLightZone={lightZone ? () => lightZone(card) : undefined}
      onManage={p.onManage}
    />
  );
}

/**
 * A tab under the warnings of a variegated plant (US-VAR-08); only such a plant asks for them. While the part that reads them
 * loads, the tab keeps the shape of the history.
 */
function warned(p: PlantPageProps, content: ReactNode): ReactNode {
  const render = p.slots?.warning;
  if (!render || p.card.variegated !== true) return content;
  return (
    <Suspense fallback={<PlantSlotSkeleton part="history" label={t("slot.loading")} />}>
      {render(p.card, content)}
    </Suspense>
  );
}

/**
 * The tabs with their content (US-QS-23): the overview, the history, the care and the location of the plant. `lastHost` receives
 * the place in the overview for "Zuletzt gegossen" (`SlotContext.lastHost`).
 */
export function plantTabs(
  p: PlantPageProps,
  tab: ReturnType<typeof usePlantTab>,
  note: PlantNote,
  lastHost: Ref<HTMLDivElement>,
) {
  const { card } = p;
  const measure = () => p.onMeasure?.(card);
  const slot = (
    render: SlotRender | undefined,
    part: SlotPart,
    fallback?: SlotFallback | undefined,
  ) => <Slot render={render} part={part} fallback={fallback} card={card} measure={measure} />;
  const history = p.slots?.history ? slot(p.slots.history, "history") : <Measurement card={card} />;
  // The page "Verlauf" is for a plant with a reading: the tab's row and the growth line of "Überblick" open it (US-QS-32).
  const opensPage = p.slots?.course !== undefined && card.lastMeasurement !== null;
  const growthLine = p.slots?.growth
    ? slot(p.slots.growth, "growth", p.slots.growthFallback)
    : undefined;
  const content: Record<(typeof TABS)[number]["value"], ReactNode> = {
    ueberblick: warned(
      p,
      <PlantOverview
        card={card}
        access={p.photoAccess}
        note={note("first_plant_saved")}
        growth={opensPage && growthLine ? <GrowthLink>{growthLine}</GrowthLink> : growthLine}
        since={slot(p.slots?.growthSince, "growth", noShape)}
        facts={(show) => (
          <RepotFacts card={card} access={p.photoAccess}>
            {show}
          </RepotFacts>
        )}
        lastHost={lastHost}
        onTreat={() => tab.choose("pflege")}
      />,
    ),
    verlauf: warned(
      p,
      <HistoryTab note={note("first_measurement")} link={opensPage ? <HistoryRow /> : null}>
        {history}
      </HistoryTab>,
    ),
    pflege: (
      <PlantCareTab
        card={card}
        access={p.photoAccess}
        care={slot(p.slots?.care, "care", p.slots?.careFallback)}
        repot={
          card.status === PLANT_STATUS && p.onRepot
            ? { access: p.photoAccess, onRepot: () => p.onRepot?.(card) }
            : undefined
        }
      />
    ),
    standort: locationTab(p),
  };
  return TABS.map((entry) => ({ ...entry, content: content[entry.value] }));
}
