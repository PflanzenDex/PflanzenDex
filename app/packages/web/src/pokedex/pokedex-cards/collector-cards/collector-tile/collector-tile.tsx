import type { MouseEvent } from "react";
import { Link } from "react-router";
import type { CollectorCard as Card } from "@pflanzendex/core";
import { CardPicture } from "@/shared/patterns/display/card/card-picture/card-picture";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { GALLERY_TILE } from "@/shared/patterns/layout/columns/gallery-classes";
import { pushedPageLink, useOpenPage } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { FOCUS } from "@/shared/lists/grouped-list/row-classes";
import { speciesLines } from "@/shared/species-name/species-name.lines";
import { metaParts } from "@/shared/lists/grouped-list/row-parts/row-parts.meta";
import { texts } from "@/shared/lib/text-rules/texts";
import { cn } from "@/shared/lib/utils";
import { FamilyMotif } from "../../../family-motif/family-motif";
import { cardTileId } from "../card-place";
import table from "./collector-tile.de.json";

const t = texts(table);

/** An uncaught species looks different at a glance, beside the silhouette and the word: no card under it, a dashed edge. */
const UNCAUGHT = "border-dashed border-border bg-transparent text-muted-foreground";
const CURRENT = "aria-[current=true]:border-solid aria-[current=true]:border-primary";

/** A click that asks the browser for a new tab or window stays a click of the link. */
const opensElsewhere = (e: MouseEvent) =>
  e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey;

/** The number and, for a species not caught yet, the word for it; a caught one says so to a screen reader only. */
function NumberLine({ card }: { card: Card }) {
  const number = `#${String(card.number).padStart(3, "0")}`;
  const caught = card.state === "caught";
  return (
    <span className="text-sm tabular-nums text-muted-foreground">
      {caught ? number : metaParts(t("missing", { number }))}
      {caught ? <span className="sr-only">, {t("caught")}</span> : null}
    </span>
  );
}

/**
 * The small card of one species in the grid of the collector cards (US-POK-01, US-QS-32, issue 1855): the photo of a
 * caught species or the silhouette of its family, the number and the name. It is one link to the page of the card, which
 * shows the whole card, so it has no "Mehr". It shows no credit: the photo is a thumbnail, its credit stands on the card
 * page (SG-PHOTO-03). `current` marks the card open beside the grid (from 1024 px).
 */
export function CollectorTile({ card: c, current }: { card: Card; current: boolean }) {
  const openPage = useOpenPage();
  const caught = c.state === "caught";
  const name = speciesLines(c.species, c.germanName);
  return (
    <Link
      id={cardTileId(c.species)}
      {...pushedPageLink("collection", "card", c.species)}
      aria-current={current ? "true" : undefined}
      data-state={c.state}
      data-species={c.species}
      className={cn(GALLERY_TILE, !caught && UNCAUGHT, CURRENT, "hover:bg-muted", FOCUS)}
      onClick={(event) => {
        if (opensElsewhere(event)) return;
        event.preventDefault();
        // A tap focuses no link in Safari: the tile takes the focus first, so Back finds it again (WCAG 2.4.3).
        event.currentTarget.focus();
        openPage("collection", "card", c.species);
      }}
    >
      <Stack dense>
        <CardPicture
          src={caught ? c.imageUrl : null}
          alt=""
          placeholder={<FamilyMotif family={c.family} className="absolute top-0 left-0" />}
        />
        <TextPair>
          <NumberLine card={c} />
          <span className="hyphens-auto break-words text-sm font-semibold">{name.title}</span>
          {name.meta ? (
            <span className="break-words text-sm text-muted-foreground">{name.meta}</span>
          ) : null}
        </TextPair>
      </Stack>
    </Link>
  );
}
