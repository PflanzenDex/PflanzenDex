import { Navigate, useSearchParams } from "react-router";
import type { SpecimenCard } from "@pflanzendex/core";
import { useParentBack } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import {
  CARE_PROFILE_PAGE,
  plantAddress,
  PLANT_SUBPAGE_PARAM,
  PLANT_TAB_PARAM,
} from "@/shared/patterns/navigation/navigation/navigation";
import { useWalk, type Walk } from "@/shared/patterns/navigation/walk/use-walk";
import { WalkArea } from "@/shared/patterns/navigation/walk/walk-area/walk-area";
import type { LayerProps, PlantNote } from "../plant-layers/layer-ids";
import {
  CareProfilePage,
  RepotSignsPage,
} from "../plant-layers/plant-layer/plant-care-tab/plant-care-tab";
import { NotesPage } from "../plant-layers/plant-layer/plant-notes/plant-notes";
import type { PlantPageProps } from "./plant-tabs/plant-tabs";
import { usePlantRead } from "./use-plant-read";
import { useDropStaleSubPage, useOldCareSheet, useSubpageBack } from "./use-subpage-back";
import { HistoryPage } from "./history-page/history-page";
import { HISTORY_PAGE } from "./history-link/history-link";
import {
  ArchivedPage,
  archivedEntryOf,
  type ArchivePageProps,
} from "./archived-page/archived-page";
import { MissingPlant, UnreadPlant } from "./plant-page.states";
import { PlantView, type Back } from "./plant-page.view";

/** A layer without a hint host: no note is ever due, every place stays as it is (US-ONB-07). */
const NO_NOTE: PlantNote = () => null;

/** The sub-pages of a plant by `?page=` (SG-NAV-04). "Verlauf" is one too, but needs the care module: `ReadPlant` shows it. */
const SUB_PAGES = {
  notes: NotesPage,
  signs: RepotSignsPage,
  [CARE_PROFILE_PAGE]: CareProfilePage,
} as const;
type SubPageName = keyof typeof SUB_PAGES;
const isSubPage = (value: string | null): value is SubPageName =>
  value !== null && Object.hasOwn(SUB_PAGES, value);

/** One sub-page of a plant: the page and its chevron, named after the plant (SG-HEAD-04). */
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
  props: Omit<PlantPageProps, "card"> &
    Pick<LayerProps, "cards"> & { id: string; back: Back; walk: Walk },
) {
  const { id, cards, back, walk, ...rest } = props;
  const { card, direct } = usePlantRead({ cards, photoAccess: props.photoAccess }, id);
  const oldSheet = useOldCareSheet(id);
  const sub = useSearchParams()[0].get(PLANT_SUBPAGE_PARAM);
  // The page "Verlauf" is the care module's part. A name that is no page of this plant (not wired, or unknown) shows the plant
  // and leaves the address (US-QS-32, P-10); a plant that cannot be read keeps its address and says why (SG-NAV-09).
  const course = props.slots?.course;
  const shown = isSubPage(sub) || (sub === HISTORY_PAGE && course !== undefined);
  useDropStaleSubPage(card !== undefined && sub !== null && !shown);
  if (oldSheet) return <Navigate {...oldSheet} replace />;
  if (!card) return <UnreadPlant back={back} direct={direct} walk={walk} />;
  if (isSubPage(sub)) return <SubPage page={sub} card={card} access={props.photoAccess} />;
  if (sub === HISTORY_PAGE && course)
    return <HistoryPage card={card} course={course} onMeasure={props.onMeasure} />;
  const page = { ...rest, card, back, walk };
  const hint = props.slots?.hint;
  const body = (note: PlantNote) => <PlantView {...page} note={note} />;
  return hint ? hint({ applicable: props.hintOccasions ?? [], children: body }) : body(NO_NOTE);
}

type PlantRouteProps = Omit<PlantPageProps, "card"> &
  Pick<LayerProps, "cards"> &
  ArchivePageProps & { id: string };

/** What an address shows: nothing, the archived plant, or the plant that is read by its id. */
function PlantContent(props: PlantRouteProps & { back: Back; walk: Walk }) {
  const {
    archived,
    restoredHeld,
    refusals,
    onRestore,
    onArchivedCatchDate,
    onArchiveReason,
    back,
    walk,
    ...plant
  } = props;
  if (props.id === "") return <MissingPlant back={back} />;
  const entry = archivedEntryOf({ archived, restoredHeld }, props.id);
  if (entry)
    return (
      <ArchivedPage
        entry={entry}
        walk={walk}
        archived={archived}
        refusals={refusals}
        onRestore={onRestore}
        onArchivedCatchDate={onArchivedCatchDate}
        onArchiveReason={onArchiveReason}
        photoAccess={props.photoAccess}
        slots={props.slots}
      />
    );
  return <ReadPlant {...plant} back={back} walk={walk} />;
}

/**
 * The page of the plant `id` (`/collection/plant/<id>`), or one of its sub-pages (`?page=`).
 * An empty `id` is an address whose id does not decode (`usePlantPageId`): the page says the plant is not there. An id of the
 * archive shows the read-only page of the archived plant (US-QS-32, F-0128), which asks for no card. A page that a list
 * opened walks to its neighbours (US-QS-34); a sub-page has none.
 */
export function PlantPage(props: PlantRouteProps) {
  const back = useParentBack("collection", "plant");
  const sub = useSearchParams()[0].get(PLANT_SUBPAGE_PARAM);
  const walk = useWalk({
    id: props.id,
    address: plantAddress,
    off: sub !== null,
    // "Rückgängig" has the room of the steps while it stands (US-BES-03).
    held: props.markUndo?.offered(props.id) === true,
    keep: [PLANT_TAB_PARAM],
    below: back.parent,
  });
  return (
    <WalkArea walk={walk}>
      {/* Keyed by the plant: nothing typed or shown for one plant stays on its neighbour. */}
      <PlantContent key={props.id} {...props} back={back} walk={walk} />
    </WalkArea>
  );
}
