import { useSearchParams } from "react-router";
import type { SpecimenCard } from "@pflanzendex/core";
import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import { Menu } from "@/shared/patterns/display/panels/menu/menu";
import { Tabs } from "@/shared/patterns/display/panels/tabs/tabs";
import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import { useParentBack } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import {
  PLANT_LOCATION_TAB,
  PLANT_SUBPAGE_PARAM,
  PLANT_TAB_PARAM,
} from "@/shared/patterns/navigation/navigation/navigation";
import { RequestState } from "@/shared/patterns/states/request-state/request-state";
import { refusalText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import { ErrorNotice } from "../../specimens/cards/parts/parts";
import type { LayerProps, PlantNote } from "../plant-layers/layer-ids";
import plantLayers from "../plant-layers/plant-layers.de.json";
import {
  CareProfileLayer,
  RepotSignsPage,
} from "../plant-layers/plant-layer/plant-care-tab/plant-care-tab";
import { careProfileLayerId } from "../plant-layers/plant-layer/plant-care-tab/care-profile-layer-id";
import { NotesPage } from "../plant-layers/plant-layer/plant-notes/plant-notes";
import { Chips } from "../plant-layers/plant-layer/plant-overview/plant-overview";
import { QuickActions } from "../plant-layers/plant-layer/plant-overview/quick-actions/quick-actions";
import { PlantLayerSkeleton } from "../plant-layers/plant-layer/plant-layer.skeleton";
import { Slot } from "../plant-layers/plant-layer/plant-layer.slot";
import { moreItems, plantTabs, type PlantPageProps } from "./plant-tabs/plant-tabs";
import table from "./plant-page.de.json";
import { usePlantRead } from "./use-plant-read";
import { usePlantTab } from "./use-plant-tab";
import { useArchiveAction } from "./use-archive-action";
import { useDropStaleSubPage, useSubpageBack } from "./use-subpage-back";
import { HistoryPage } from "./history-page/history-page";
import { HISTORY_PAGE } from "./history-link/history-link";

const t = texts(table);
const layers = texts(plantLayers);

/** A layer without a hint host: no note is ever due, every place stays as it is (US-ONB-07). */
const NO_NOTE: PlantNote = () => null;

type Back = { label: string; onBack: () => void };

/** The code of the read that finds no plant of the keeper for an id: unknown, foreign or archived (the API answers 404). */
const PLANT_NOT_FOUND = "specimen.not_found";

/**
 * One plant as a page of the Sammlung (US-QS-23, US-QS-32, SG-NAV-04, FX-41.2): the name as its one heading with the chevron
 * back to the list, the menu "Mehr" in the bar, the quick actions "Messen", "Gießen" and "Foto" at its top (SG-SHEET-08), the
 * chips and the tabs "Überblick", "Verlauf", "Pflege" and "Standort". The tab is in the address. The calm notes (US-ONB-07)
 * stand under the quick actions and first in "Verlauf".
 */
function PlantView(props: PlantPageProps & { note: PlantNote; back: Back }) {
  const { card, note, back } = props;
  const tab = usePlantTab();
  const archive = useArchiveAction(props);
  const [params] = useSearchParams();
  const items = moreItems(card, props, archive.run);
  const measure = props.onMeasure;
  const water = props.slots?.water;
  return (
    <FullView
      title={card.name}
      back={back}
      {...(items.length > 0
        ? { actions: [<Menu key="more" label={layers("menu.label")} items={items} />] as const }
        : {})}
    >
      <QuickActions
        card={card}
        onMeasure={measure ? () => measure(card) : undefined}
        onPhoto={measure ? () => measure(card, { photo: true }) : undefined}
        water={
          water ? (
            <Slot render={water} part="water" card={card} measure={() => measure?.(card)} />
          ) : undefined
        }
        // The calm note of the first plant belongs to the overview; the row of actions stays on every tab.
        note={tab.tab === "ueberblick" ? note("first_plant_saved") : null}
      />
      {archive.refusal ? (
        <ErrorNotice>
          <p>{t("archiveFailed")}</p>
          <p>{refusalText(archive.refusal)}</p>
        </ErrorNotice>
      ) : null}
      {/* The tab Standort states zone and location itself, so its chips leave them out (Q14, issue 1967, F-0196). */}
      <Chips
        card={card}
        omit={tab.tab === PLANT_LOCATION_TAB[PLANT_TAB_PARAM] ? ["zone", "location"] : []}
      />
      <Tabs
        label={layers("tabs.label")}
        wrap
        tabs={plantTabs(props, tab, note)}
        value={tab.tab}
        onValueChange={tab.choose}
      />
      {params.get("sheet") === careProfileLayerId(card.id) ? (
        <CareProfileLayer card={card} access={props.photoAccess} />
      ) : null}
    </FullView>
  );
}

/**
 * The page of an address that names no plant (an id that does not decode, or a well-formed id that no plant of the keeper has):
 * it keeps its address, says why and leads back (SG-NAV-09, P-09, P-10).
 */
function MissingPlant(props: { back: Back }) {
  return (
    <FullView title={t("title")} back={props.back}>
      <EmptyState
        variant="error"
        level={2}
        title={t("notFound")}
        action={{ label: t("notFound.action"), onClick: props.back.onBack }}
      />
    </FullView>
  );
}

/**
 * The page of a plant that is being read, or could not be read: its heading, its way back and the state (P-10, SG-NAV-09).
 * "Not found" is no failure to retry (unknown, foreign or archived, one answer for all, P-05): the plant is not there.
 */
function UnreadPlant(props: { back: Back; direct: ReturnType<typeof usePlantRead>["direct"] }) {
  const { direct } = props;
  if (direct.error?.code === PLANT_NOT_FOUND) return <MissingPlant back={props.back} />;
  return (
    <FullView title={t("title")} back={props.back}>
      <RequestState
        status={direct.status}
        {...(direct.error ? { errorText: refusalText(direct.error) } : {})}
        onRetry={direct.retry}
        skeleton={<PlantLayerSkeleton label={t("loading")} />}
      >
        {null}
      </RequestState>
    </FullView>
  );
}

/**
 * The sub-pages of a plant by their value in `?page=`: each is a page of its own with the chevron back to the plant (SG-NAV-04).
 * The page "Verlauf" (`?page=verlauf`) is one too; it needs the part of the care module and is shown by `ReadPlant`.
 */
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
 * An empty `id` is an address whose id does not decode (`usePlantPageId`): the page says the plant is not there without a
 * request; a well-formed id that names no plant of the keeper ends in the same page after the read.
 */
export function PlantPage(
  props: Omit<PlantPageProps, "card"> & Pick<LayerProps, "cards"> & { id: string },
) {
  const parent = useParentBack("collection", "plant");
  if (props.id === "") return <MissingPlant back={parent} />;
  return <ReadPlant {...props} back={parent} />;
}
