import type { ReactNode } from "react";
import { friendPhotoPath, type FriendCard as Card } from "@pflanzendex/core";
import { ObjectRow } from "@/shared/lists/object-row/object-row";
import { useObjectPhoto } from "@/shared/lists/object-row/use-object-photo";
import { germanNameOf, SCIENTIFIC } from "@/shared/species-name/species-name";
import { pushedPageLink } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { walkRowId, walkState } from "@/shared/patterns/navigation/walk/walk-order";
import type { PhotoAccess } from "@/shared/platform/browser/use-stored-photo";
import { texts } from "@/shared/lib/text-rules/texts";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button.with-write";
import { dateText } from "../../../../../parts/invite-card/invite-card";
import table from "../../../../../social.de.json";

const tx = texts(table);

/**
 * "1 Pflanze, 1 Steckling": the plants that are no cuttings, then the cuttings, each part only where there is one (P-08: a
 * count, never a guess). `specimens` holds the cuttings too, so the two parts never count one plant twice.
 */
export function countText(card: Card): string {
  const plants = card.specimens - card.cuttings;
  const parts = [
    plants <= 0
      ? null
      : plants === 1
        ? tx("friendRow.onePlant")
        : tx("friendRow.plants", { count: plants }),
    card.cuttings === 0
      ? null
      : card.cuttings === 1
        ? tx("friendRow.oneCutting")
        : tx("friendRow.cuttings", { count: card.cuttings }),
  ];
  return parts.filter((part) => part !== null).join(", ");
}

/**
 * The title and the meta line of a species of the friend (SG-TYPE-08, Q-76): the German name upright where the catalog has
 * one, with the scientific name in italics leading the meta line; else the scientific name in italics as the title. The
 * meta line goes on with the counts and "seit <Datum>"; an unknown date says so (P-08). No name is invented.
 */
function linesOf(card: Card): { title: ReactNode; meta: ReactNode } {
  const facts = [
    countText(card),
    card.firstCaught === null
      ? tx("friendCard.dateUnknown")
      : tx("friendRow.since", { date: dateText(`${card.firstCaught}T12:00:00`) }),
  ].join(" · ");
  const latin = card.speciesLatin;
  if (latin === null)
    return { title: card.speciesGerman ?? tx("friendCard.unknownSpecies"), meta: facts };
  const german = germanNameOf(latin, card.speciesGerman);
  if (german === null) return { title: <i className={SCIENTIFIC}>{latin}</i>, meta: facts };
  return {
    title: german,
    meta: (
      <>
        <i className={SCIENTIFIC}>{latin}</i>
        {` · ${facts}`}
      </>
    ),
  };
}

/** The photo the friend shares as the address of its thumbnail; an answer kept offline before the field existed has none. */
function photoPathOf(card: Card, friendId: string): string | undefined {
  const photo = card.photo;
  return typeof photo?.version === "string"
    ? friendPhotoPath({
        friendshipId: friendId,
        specimenId: photo.specimenId,
        photo: photo.version,
      })
    : undefined;
}

/**
 * The walk of the species page over the shown rows (US-QS-34): each species with a page once, in their order. Several cards
 * can name one species: the first shown one alone carries the id of its row, so no id is twice on the page.
 */
export function speciesWalk(shown: readonly Card[]) {
  const first = new Map<string, Card>();
  for (const card of shown)
    if (typeof card.speciesId === "string" && !first.has(card.speciesId))
      first.set(card.speciesId, card);
  return {
    order: [...first.keys()],
    rowIds: new Map([...first].map(([id, card]) => [card, walkRowId(id)])),
  };
}

/**
 * One species of a friend's collection as a flat object row (US-SOZ-07, US-QS-32, SG-LIST-03). The thumbnail is the photo the
 * friend shares, else the catalog picture, else the drawn placeholder (SG-PHOTO-03). The whole row opens the species page of
 * the Sammlung (SG-TOUCH-02); a species the friends do not know has no page, so its row is no link (P-08). The one trailing
 * element: a neutral "Hast du" for a species I have, "Wunsch erfassen" beside the row for a species I lack (a button cannot
 * sit in the row's link), or "Vergleich unbekannt" where no comparison is possible (P-08).
 */
export function FriendSpeciesRow(props: {
  card: Card;
  friendId: string;
  access: PhotoAccess;
  busy: boolean;
  onWish: (card: Card) => void;
  /** The species ids of the shown rows that have a page: its neighbours on the species page (US-QS-34). */
  order: readonly string[];
  /** The id by which a Back from that walk finds the row; see `speciesWalk`. */
  rowId: string | undefined;
}) {
  const { card } = props;
  const path = photoPathOf(card, props.friendId);
  const [ref, photo] = useObjectPhoto(path === undefined ? undefined : props.access, path);
  const page =
    typeof card.speciesId === "string"
      ? pushedPageLink("collection", "species", card.speciesId)
      : undefined;
  const { title, meta } = linesOf(card);
  return (
    <ObjectRow
      rootRef={ref}
      id={props.rowId}
      src={photo ?? card.imageUrl ?? undefined}
      to={page?.to}
      linkState={page && walkState(props.order, page.state)}
      title={title}
      meta={meta}
      trailing={
        card.iHave === true ? (
          <Badge>{tx("friendRow.have")}</Badge>
        ) : card.iHave === null ? (
          <Badge variant="outline">{tx("friendRow.unknown")}</Badge>
        ) : undefined
      }
      action={
        card.iHave === false && card.speciesLatin !== null ? (
          <Button
            type="button"
            size="sm"
            variant="tinted"
            writing={props.busy}
            aria-label={tx("friendRow.wishLabel", { name: card.speciesLatin })}
            onClick={() => props.onWish(card)}
          >
            {tx("friendRow.wish")}
          </Button>
        ) : undefined
      }
    />
  );
}
