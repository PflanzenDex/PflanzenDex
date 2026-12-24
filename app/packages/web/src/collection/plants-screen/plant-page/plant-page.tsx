import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import type { SpecimenCard } from "@pflanzendex/core";
import { Tabs } from "@/shared/patterns/display/panels/tabs/tabs";
import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import { useParentBack } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { PageSections } from "@/shared/patterns/layout/page-sections/page-sections";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import {
  labelsAddress,
  PLANT_SUBPAGE_PARAM,
} from "@/shared/patterns/navigation/navigation/navigation";
import { useFeature } from "@/shared/data";
import { refusalText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import { plantNameText } from "@/shared/species-name/species-name";
import { ErrorNotice } from "../../specimens/cards/parts/parts";
import type { LayerProps, PlantNote } from "../plant-layers/layer-ids";
import plantLayers from "../plant-layers/plant-layers.de.json";
import {
  CareProfileLayer,
  RepotSignsPage,
} from "../plant-layers/plant-layer/plant-care-tab/plant-care-tab";
import { careProfileLayerId } from "../plant-layers/plant-layer/plant-care-tab/care-profile-layer-id";
import { NotesPage } from "../plant-layers/plant-layer/plant-notes/plant-notes";
import { QuickActions } from "../plant-layers/plant-layer/plant-overview/quick-actions/quick-actions";
import { Slot } from "../plant-layers/plant-layer/plant-layer.slot";
import { moreItems, plantTabs, type PlantPageProps } from "./plant-tabs/plant-tabs";
import table from "./plant-page.de.json";
import { usePlantRead } from "./use-plant-read";
import { usePlantTab } from "./use-plant-tab";
import { useArchiveAction } from "./use-archive-action";
import { useDropStaleSubPage, useSubpageBack } from "./use-subpage-back";
import { HistoryPage } from "./history-page/history-page";
import { HISTORY_PAGE } from "./history-link/history-link";
import {
  ArchivedPage,
  archivedEntryOf,
  type ArchivePageProps,
} from "./archived-page/archived-page";
import { MissingPlant, UnreadPlant } from "./plant-page.states";
import { MarkUndoRefusal, plantActions } from "./plant-page.mark-undo";

const t = texts(table);
const layers = texts(plantLayers);

/** A layer without a hint host: no note is ever due, every place stays as it is (US-ONB-07). */
const NO_NOTE: PlantNote = () => null;

type Back = { label: string; onBack: () => void };

/** "Etikett drucken" (owner answer Q-133) opens "Etiketten drucken" with this plant picked; none while the pot labels are off (P-12). */
function useLabelPrint(id: string): (() => void) | undefined {
  const on = useFeature("pot_labels");
  const navigate = useNavigate();
  return on ? () => void navigate(labelsAddress(id)) : undefined;
}

/**
 * One plant as a page of the Sammlung (US-QS-23, US-QS-32, SG-NAV-04, FX-41.2): the name as its one heading with the chevron
 * back to the list, the menu "Mehr" in the bar, the quick actions "Messen", "Gießen" and "Foto" at its top and directly under
 * them the tabs "Überblick", "Verlauf", "Pflege" and "Standort" (SG-SHEET-08), so the control has one place on every tab. The
 * tab is in the address. The chips and the calm notes (US-ONB-07) stand inside the tabs that they belong to (issue 3069).
 */
function PlantView(props: PlantPageProps & { note: PlantNote; back: Back }) {
  const { card, note, back } = props;
  const tab = usePlantTab();
  const archive = useArchiveAction(props);
  const [params] = useSearchParams();
  const print = useLabelPrint(card.id);
  const actions = plantActions(card, props.markUndo, moreItems(card, props, archive.run, print));
  const measure = props.onMeasure;
  const water = props.slots?.water;
  // "Zuletzt gegossen" is drawn into "Überblick" (issue 3110). A state, not a ref, so the slot gets the place when the tab mounts.
  const [lastHost, setLastHost] = useState<HTMLElement | null>(null);
  return (
    <FullView
      title={plantNameText(card.name, card.speciesLatinName)}
      back={back}
      {...(actions ? { actions } : {})}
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
            tabs={plantTabs(props, tab, note, setLastHost)}
            value={tab.tab}
            onValueChange={tab.choose}
          />
        </Stack>
      </PageSections>
      {params.get("sheet") === careProfileLayerId(card.id) ? (
        <CareProfileLayer card={card} access={props.photoAccess} />
      ) : null}
    </FullView>
  );
}

/** The sub-pages of a plant by `?page=` (SG-NAV-04). "Verlauf" is one too, but needs the care module: `ReadPlant` shows it. */
const SUB_PAGES = { notes: NotesPage, signs: RepotSignsPage } as const;
type SubPageName = keyof typeof SUB_PAGES;
const isSubPage = (value: string | null): value is SubPageName =>
  value !== null && Object.hasOwn(SUB_PAGES, value);

/** One sub-page of a plant, the notes or the observations: the page and its chevron, named after the plant (SG-HEAD-04). */
function SubPage(props: {
  page: SubPageName;
  card: SpecimenCard;
  access: PlantPageProps["photoAccess"];
}) {
  const back = useSubpageBack(props.card);
  const Page = SUB_PAGES[props.page];
  return <Page card={props.card} access={props.access} back={back} />;
}

/** The page of a plant that is read by its id: the plant, or its sub-page, or the state of a read that is pending or failed. */
function ReadPlant(
  props: Omit<PlantPageProps, "card"> & Pick<LayerProps, "cards"> & { id: string; back: Back },
) {
  const { id, cards, back, ...rest } = props;
  const { card, direct } = usePlantRead({ cards, photoAccess: props.photoAccess }, id);
  const [params] = useSearchParams();
  const sub = params.get(PLANT_SUBPAGE_PARAM);
  // The page "Verlauf" is the care module's part. A name that is no page of this plant (not wired, or unknown) shows the plant
  // and leaves the address (US-QS-32, P-10); a plant that cannot be read keeps its address and says why (SG-NAV-09).
  const course = props.slots?.course;
  const shown = isSubPage(sub) || (sub === HISTORY_PAGE && course !== undefined);
  useDropStaleSubPage(card !== undefined && sub !== null && !shown);
  if (!card) return <UnreadPlant back={back} direct={direct} />;
  if (isSubPage(sub)) return <SubPage page={sub} card={card} access={props.photoAccess} />;
  if (sub === HISTORY_PAGE && course)
    return <HistoryPage card={card} course={course} onMeasure={props.onMeasure} />;
  const page = { ...rest, card };
  const hint = props.slots?.hint;
  const body = (note: PlantNote) => <PlantView {...page} note={note} back={back} />;
  return hint ? hint({ applicable: props.hintOccasions ?? [], children: body }) : body(NO_NOTE);
}

/**
 * The page of the plant `id` (`/collection/plant/<id>`), or one of its sub-pages: the notes and the observations (`?page=`).
 * An empty `id` is an address whose id does not decode (`usePlantPageId`): the page says the plant is not there. An id of the
 * archive shows the read-only page of the archived plant (US-QS-32, F-0128), which asks for no card.
 */
export function PlantPage(
  props: Omit<PlantPageProps, "card"> &
    Pick<LayerProps, "cards"> &
    ArchivePageProps & { id: string },
) {
  const parent = useParentBack("collection", "plant");
  const {
    archived,
    restoredHeld,
    refusals,
    onRestore,
    onArchivedCatchDate,
    onArchiveReason,
    ...plant
  } = props;
  if (props.id === "") return <MissingPlant back={parent} />;
  const entry = archivedEntryOf({ archived, restoredHeld }, props.id);
  if (entry)
    return (
      <ArchivedPage
        entry={entry}
        archived={archived}
        refusals={refusals}
        onRestore={onRestore}
        onArchivedCatchDate={onArchivedCatchDate}
        onArchiveReason={onArchiveReason}
        photoAccess={props.photoAccess}
        slots={props.slots}
      />
    );
  return <ReadPlant {...plant} back={parent} />;
}
