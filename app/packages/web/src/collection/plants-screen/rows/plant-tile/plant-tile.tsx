import type { ReactNode } from "react";
import {
  QUALITY_CONSPICUOUS,
  QUALITY_ETIOLATED,
  QUALITY_HEALTHY,
  zoneLabel,
  type SpecimenCard,
} from "@pflanzendex/core";
import { Skeleton } from "@/shared/ui/skeleton";
import { ObjectRow } from "@/shared/lists/object-row/object-row";
import { useObjectPhoto } from "@/shared/lists/object-row/use-object-photo";
import type { PhotoAccess } from "@/shared/platform/browser/use-stored-photo";
import { plantAddress } from "@/shared/patterns/navigation/navigation/navigation";
import { pushedState } from "@/shared/patterns/navigation/pushed-page/pushed-page.state";
import { walkRowId, walkState } from "@/shared/patterns/navigation/walk/walk-order";
import { texts } from "@/shared/lib/text-rules/texts";
import { plantNameText } from "@/shared/species-name/species-name";
import { speciesLines } from "@/shared/species-name/species-name.lines";
import { UNKNOWN } from "../../../specimens/model/text";
import { fromListState } from "../../plant-page/use-leave-archived";
import table from "./plant-tile.de.json";

const ui = texts(table);

/** The one state a tile shows (US-QS-19): an open treatment first, then the quality of the last measurement. */
export function tileState(card: SpecimenCard): { text: string; attention: boolean } {
  if (card.treatment) return { text: ui("treatment"), attention: true };
  const quality = card.lastMeasurement?.quality;
  if (quality === QUALITY_ETIOLATED) return { text: ui("etiolated"), attention: true };
  if (quality === QUALITY_CONSPICUOUS) return { text: ui("conspicuous"), attention: true };
  if (quality === QUALITY_HEALTHY) return { text: ui("healthy"), attention: false };
  return { text: UNKNOWN, attention: false };
}

/**
 * The species of a plant by its leading name (SG-TYPE-08): the German one upright, else the scientific one in italics. For a
 * card that carries neither, the name without the marker it ends in (DM-BES-03); a name that does not end in its marker stays
 * whole, so nothing disappears (P-10).
 */
function speciesOf(card: SpecimenCard): ReactNode {
  if (card.speciesLatinName)
    return speciesLines(card.speciesLatinName, card.speciesGermanName ?? null).title;
  if (card.speciesName !== null) return card.speciesName;
  const suffix = card.marker ? ` – ${card.marker}` : null;
  return suffix !== null && card.name.endsWith(suffix)
    ? card.name.slice(0, -suffix.length)
    : card.name;
}

/**
 * The lines of a plant row (US-QS-32, owner answer Q-68, SG-LIST-07). A plant with its own name (its marker) shows that
 * name as the title and its species on the meta line; a plant without one shows its name as the title, which is the species
 * name derived by DM-BES-03, and no species again. The zone ends the meta line; an unknown zone carries its label (owner
 * answer Q08, P-08). A scientific name is italic wherever it stands (SG-TYPE-06).
 */
export function tileLines(card: SpecimenCard): {
  title: ReactNode;
  species: ReactNode;
  zone: string;
} {
  const zone = card.lightZone ? zoneLabel(card.lightZone) : ui("zoneUnknown");
  if (card.marker) return { title: card.marker, species: speciesOf(card), zone };
  return { title: plantNameText(card.name, card.speciesLatinName), species: null, zone };
}

/**
 * The attention word leads the meta line (US-QS-32): a trailing badge would take the width the name needs at a large text
 * size, so the word stands first, in the warning tokens with its word (SG-COLOR-04, DS-38).
 */
const ATTENTION =
  "rounded-sm border-b-2 border-warning-border bg-warning px-1 font-semibold text-warning-foreground";

/** What the row hands the page it opens: the way back to a list that holds an undo, and the order of the list. */
function rowState(
  order: readonly string[] | undefined,
  holdsUndo: boolean,
): { linkState?: Record<string, unknown> } {
  const back = holdsUndo ? fromListState() : undefined;
  if (order) return { linkState: walkState(order, back ?? pushedState()) };
  return back ? { linkState: back } : {};
}

/**
 * A plant in the list "Alle" (US-PHA-01, US-QS-19, US-QS-32): one `ObjectRow` with the photo's thumbnail (the drawn
 * placeholder while there is none), the title of `tileLines`, and the meta line led by the state that needs attention
 * (an open treatment, etiolated growth, a conspicuous measurement). The row is a link to the page of the plant (`/collection/plant/<id>`, SG-NAV-04,
 * FX-41.2), which the trailing chevron says like on every opener (SG-TOUCH-02, issue 2355); the photo is asked once the row is
 * near the viewport (NFR-12).
 */
export function PlantTile({
  card,
  access,
  holdsUndo = false,
  order,
}: {
  card: SpecimenCard;
  access: PhotoAccess;
  /** The list of this row shows the undo of an archive in place: the page it opens returns to the list with one step back. */
  holdsUndo?: boolean;
  /** The ids of the list as it shows them (US-QS-34): the page walks them to its neighbours. Without one it has none. */
  order?: readonly string[] | undefined;
}) {
  const [ref, src] = useObjectPhoto(access, card.photo?.url);
  const { title, species, zone } = tileLines(card);
  const state = tileState(card);
  return (
    <ObjectRow
      id={walkRowId(card.id)}
      rootRef={ref}
      src={src}
      title={title}
      meta={
        <>
          {state.attention && <span className={ATTENTION}>{state.text}</span>}
          {state.attention && " · "}
          {species}
          {species !== null && " · "}
          {zone}
        </>
      }
      to={plantAddress(card.id)}
      {...rowState(order, holdsUndo)}
    />
  );
}

/**
 * A plant row while its page loads (SG-STATE-02, F-0124): the row's box, so a list that loads shows the shape of its rows
 * instead of an empty frame. Never a number in it (P-08).
 */
export function PlantTileSkeleton() {
  return <Skeleton className="h-20 w-full rounded-lg" />;
}
