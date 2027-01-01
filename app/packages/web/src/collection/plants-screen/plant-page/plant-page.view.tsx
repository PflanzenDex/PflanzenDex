import { useState } from "react";
import { useNavigate } from "react-router";
import { Tabs } from "@/shared/patterns/display/panels/tabs/tabs";
import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import { PageSections } from "@/shared/patterns/layout/page-sections/page-sections";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { labelsAddress } from "@/shared/patterns/navigation/navigation/navigation";
import type { Walk } from "@/shared/patterns/navigation/walk/use-walk";
import { useFeature } from "@/shared/data";
import { refusalText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import { plantNameText } from "@/shared/species-name/species-name";
import { ErrorNotice } from "../../specimens/cards/parts/parts";
import type { PlantNote } from "../plant-layers/layer-ids";
import plantLayers from "../plant-layers/plant-layers.de.json";
import { QuickActions } from "../plant-layers/plant-layer/plant-overview/quick-actions/quick-actions";
import { Slot } from "../plant-layers/plant-layer/plant-layer.slot";
import { moreItems, plantTabs, type PlantPageProps } from "./plant-tabs/plant-tabs";
import table from "./plant-page.de.json";
import { usePlantTab } from "./use-plant-tab";
import { useArchiveAction } from "./use-archive-action";
import { MarkUndoRefusal, plantActions } from "./plant-page.mark-undo";
import { barActions, markerLine, useShownInWalk } from "./plant-page.walk";

const t = texts(table);
const layers = texts(plantLayers);

export type Back = { label: string; onBack: () => void };

/** "Etikett drucken" (owner answer Q-133) opens "Etiketten drucken" with this plant picked; none while the pot labels are off (P-12). */
function useLabelPrint(id: string): (() => void) | undefined {
  const on = useFeature("pot_labels");
  const navigate = useNavigate();
  return on ? () => void navigate(labelsAddress(id)) : undefined;
}

/**
 * The page's own ways that would discard typed input, each asking first (SG-FORM-06, issue 3467): the chevron, another tab
 * (it unmounts the form of the tab shown; the tab shown stays as it is) and "Archivieren", before its write.
 */
function useGuardedWays(props: PlantPageProps & { back: Back; walk: Walk }) {
  const { walk, back } = props;
  const plantTab = usePlantTab();
  const archive = useArchiveAction(props, walk.keepGuarding);
  const { run } = archive;
  return {
    tab: plantTab.tab,
    choose: (value: string) =>
      value === plantTab.tab
        ? plantTab.choose(value)
        : walk.beforeLeaving(() => plantTab.choose(value)),
    archive,
    archiveRun: run ? () => walk.beforeLeaving(run) : undefined,
    back: { label: back.label, onBack: () => walk.beforeLeaving(back.onBack) },
  };
}

/**
 * One plant as a page of the Sammlung (US-QS-23, US-QS-32, SG-NAV-04, FX-41.2): the name as its one heading with the chevron
 * back to the list, the menu "Mehr" in the bar, the quick actions "Messen", "Gießen" and "Foto" at its top and directly under
 * them the tabs "Überblick", "Verlauf", "Pflege" and "Standort" (SG-SHEET-08), so the control has one place on every tab. The
 * tab is in the address. The chips and the calm notes (US-ONB-07) stand inside the tabs that they belong to (issue 3069).
 */
export function PlantView(props: PlantPageProps & { note: PlantNote; back: Back; walk: Walk }) {
  const { card, note, walk } = props;
  const { tab, choose, archive, archiveRun, back } = useGuardedWays(props);
  const print = useLabelPrint(card.id);
  const own = plantActions(card, props.markUndo, moreItems(card, props, archiveRun, print));
  const actions = barActions(own, walk);
  useShownInWalk(walk, card.name);
  const measure = props.onMeasure;
  const water = props.slots?.water;
  // "Zuletzt gegossen" is drawn into "Überblick" (issue 3110). A state, not a ref, so the slot gets the place when the tab mounts.
  const [lastHost, setLastHost] = useState<HTMLElement | null>(null);
  return (
    <FullView
      title={plantNameText(card.name, card.speciesLatinName)}
      back={back}
      {...(actions ? { actions } : {})}
      metaLine={markerLine(walk, card.marker)}
    >
      <PageSections>
        <QuickActions
          card={card}
          onMeasure={measure ? () => measure(card) : undefined}
          onPhoto={measure ? () => measure(card, { photo: true }) : undefined}
          water={
            water ? (
              <Slot
                render={water}
                part="water"
                card={card}
                measure={() => measure?.(card)}
                lastHost={lastHost}
              />
            ) : undefined
          }
        />
        <Stack>
          {archive.refusal ? (
            <ErrorNotice>
              <p>{t("archiveFailed")}</p>
              <p>{refusalText(archive.refusal)}</p>
            </ErrorNotice>
          ) : null}
          <MarkUndoRefusal error={props.markUndo?.refusal(card.id)} />
          <Tabs
            label={layers("tabs.label")}
            wrap
            tabs={plantTabs(props, { tab, choose }, note, setLastHost)}
            value={tab}
            onValueChange={choose}
          />
        </Stack>
      </PageSections>
    </FullView>
  );
}
