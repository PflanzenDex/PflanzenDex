import type { MouseEvent, ReactNode } from "react";
import { Link } from "react-router";
import type { CaughtCultivar, CollectorCard as Card } from "@pflanzendex/core";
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

const written = (number: number) => `#${String(number).padStart(3, "0")}`;

/** A tile is one link to a page of the Sammlung: the page of a collector card, or of a cultivar entry. */
function TileLink(props: {
  id: string;
  page: "card" | "species";
  target: string;
  state: Card["state"];
  species?: string;
  current?: boolean;
  children: ReactNode;
}) {
  const openPage = useOpenPage();
  return (
    <Link
      id={props.id}
      {...pushedPageLink("collection", props.page, props.target)}
      aria-current={props.current ? "true" : undefined}
      data-state={props.state}
      data-species={props.species}
      className={cn(
        GALLERY_TILE,
        props.state !== "caught" && UNCAUGHT,
        CURRENT,
        "hover:bg-muted",
        FOCUS,
      )}
      onClick={(event) => {
        if (opensElsewhere(event)) return;
        event.preventDefault();
        // A tap focuses no link in Safari: the tile takes the focus first, so Back finds it again (WCAG 2.4.3).
        event.currentTarget.focus();
        openPage("collection", props.page, props.target);
      }}
    >
      <Stack dense>{props.children}</Stack>
    </Link>
  );
}

/** The number and, for a species not caught yet, the word for it; a caught one says so to a screen reader only. */
function NumberLine({ card }: { card: Card }) {
  const number = written(card.number);
  const caught = card.state === "caught";
  return (
    <span className="text-sm tabular-nums text-muted-foreground">
      {caught ? number : metaParts(t("missing", { number }))}
      {caught ? <span className="sr-only">, {t("caught")}</span> : null}
    </span>
  );
}

/** The name under the number: the one that leads and, when there is one, the other. */
function TileName({ name }: { name: ReturnType<typeof speciesLines> }) {
  return (
    <>
      <span className="hyphens-auto break-words text-sm font-semibold">{name.title}</span>
      {name.meta ? (
        <span className="break-words text-sm text-muted-foreground">{name.meta}</span>
      ) : null}
    </>
  );
}

/**
 * The small card of one species in the grid of the collector cards (US-POK-01, US-QS-32, issue 1855): the photo of a
 * caught species or the silhouette of its family, the number and the name. It is one link to the page of the card, which
 * shows the whole card, so it has no "Mehr". It shows no credit: the photo is a thumbnail, its credit stands on the card
 * page (SG-PHOTO-03). `current` marks the card open beside the grid (from 1024 px).
 */
export function CollectorTile({ card: c, current }: { card: Card; current: boolean }) {
  const caught = c.state === "caught";
  return (
    <TileLink
      id={cardTileId(c.species)}
      page="card"
      target={c.species}
      state={c.state}
      species={c.species}
      current={current}
    >
      <CardPicture
        src={caught ? c.imageUrl : null}
        alt=""
        placeholder={<FamilyMotif family={c.family} className="absolute top-0 left-0" />}
      />
      <TextPair>
        <NumberLine card={c} />
        <TileName name={speciesLines(c.species, c.germanName)} />
      </TextPair>
    </TileLink>
  );
}

/**
 * The extra card of a caught cultivar, right after the card of its species (US-VAR-02): the same number, marked as a
 * cultivar, the silhouette of the family (no photo is invented, P-08), a link to the page of the cultivar entry. It counts
 * as no species.
 */
export function CultivarTile({ card: c, cultivar }: { card: Card; cultivar: CaughtCultivar }) {
  return (
    <TileLink
      id={cardTileId(cultivar.speciesId)}
      page="species"
      target={cultivar.speciesId}
      state="caught"
    >
      <CardPicture
        src={null}
        alt=""
        placeholder={<FamilyMotif family={c.family} className="absolute top-0 left-0" />}
      />
      <TextPair>
        <span className="text-sm tabular-nums text-muted-foreground">
          {metaParts(t("cultivar", { number: written(c.number) }))}
          <span className="sr-only">, {t("caught")}</span>
        </span>
        <TileName name={speciesLines(cultivar.latinName, cultivar.germanName)} />
      </TextPair>
    </TileLink>
  );
}
