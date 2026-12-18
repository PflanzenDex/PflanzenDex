import { useId } from "react";
import type { CollectorCard as Card } from "@pflanzendex/core";
import { CardPicture } from "@/shared/patterns/display/card/card-picture/card-picture";
import { CardFacts } from "@/shared/patterns/display/card/card-facts/card-facts";
import { MoreButton } from "@/shared/patterns/display/card/card-more/card-more";
import { useOpenPage } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { Badge } from "@/shared/ui/badge";
import { SpeciesName } from "@/shared/species-name/species-name";
import { dateText } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import { metaParts } from "@/shared/lists/grouped-list/row-parts/row-parts.meta";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./collector-card.de.json";
import { cardName } from "./card-name";
import { PictureSource } from "./picture-source/picture-source";

const t = texts(table);

/**
 * The picture with its credit directly under it (US-QS-32, F-0133, SG-PHOTO-01 to SG-PHOTO-03): the shared card picture
 * keeps a 4:3 box at the full width of the card at every size and text size, with room reserved before the image comes; the
 * image is a link to its source, not a copy (P-05); without one the drawn placeholder stands in, never an emoji. An uncaught
 * card keeps its picture in grey (owner answer Q-91, the one exception to SG-COLOR-07).
 */
function Picture({ card: c }: { card: Card }) {
  return (
    <div className={cn("min-w-0", c.state === "missing" && "[&_img]:grayscale")}>
      <CardPicture
        src={c.imageUrl}
        alt={t("card.imageAlt", { species: c.species })}
        credit={
          c.imageUrl === null ? undefined : (
            <PictureSource
              label={t("card.pictureCredit")}
              credit={c.imageCredit}
              sourceUrl={c.sourceUrl}
              shown
              className="inline-flex min-h-11 items-center text-muted-foreground"
            />
          )
        }
      />
    </div>
  );
}

/**
 * The number and the catch in one badge: the number, a dot and "gefangen 12.03.2026" or "noch nicht gefangen" (US-POK-01). The date is "TT.MM.JJJJ" by the shared formatter (SG-FMT-01), "gefangen ≈ …" where it is the creation date, and an
 * unknown date says so (US-POK-07, P-08). A caught card says "gefangen" even without a date.
 */
function catchBadge(c: Card): string {
  const number = `#${String(c.number).padStart(3, "0")}`;
  return `${number} · ${stateText(c)}`;
}

/** What the badge says after the number: "gefangen 12.03.2026", "gefangen ≈ …", "gefangen, Datum unbekannt" or "noch nicht gefangen". */
function stateText(c: Card): string {
  if (c.caughtDate === null) return t("badge.missing");
  if (c.caughtDate.date === null) return t("badge.caughtUnknown");
  const date = dateText(c.caughtDate.date);
  return t(c.caughtDate.source === "created_at" ? "badge.caughtApprox" : "badge.caught", { date });
}

/**
 * Collector card of one species as a two-level card (US-POK-01, US-QS-32): the front shows the
 * picture with its credit, the number and the catch in one badge, the name, the two facts (light zone, difficulty) and "Mehr";
 * the text, the genus count, the rarity lines, the number of plants and "Quellen" are on the page that "Mehr" pushes
 * (`/collection/card/<species>`, `CollectorCardPage`), a page in the stack of the Sammlung, no sheet. The step keeps the entry
 * of the layer "Sammlerkarten" below it (`replace: false`), so Back reopens the cards and the focus returns to this "Mehr"
 * (`RouteFocus`). Caught is colored, missing keeps name and facts visible and shows the picture in grey. A caught species of a
 * species-poor genus gets a rarity frame. The card never scrolls; it is one card of a card row (`CardRow`).
 */
export function CollectorCard(props: { card: Card }) {
  const c = props.card;
  const openPage = useOpenPage();
  const titleId = useId();
  const caught = c.state === "caught";
  const rare = caught && c.speciesPoor;
  const name = cardName(c);
  return (
    <article
      aria-labelledby={titleId}
      data-state={c.state}
      data-species={c.species}
      {...(rare ? { "data-rarity": "" } : {})}
      className={cn(
        "grid min-w-0 grid-cols-1 content-start gap-2 break-words rounded-card bg-card p-3 text-card-foreground shadow-elevation-1",
        rare && "border-2 border-warning-border",
      )}
    >
      <Picture card={c} />
      <Badge
        variant={caught ? "default" : "outline"}
        className="w-fit max-w-full whitespace-normal tabular-nums"
      >
        {/* The badge is a flex box: the number and the catch stand in a span of their own, so each is a part (SG-TYPE-05, issue 2675). */}
        <span>{metaParts(catchBadge(c))}</span>
      </Badge>
      <div id={titleId} className="grid">
        <SpeciesName scientific={c.species} german={c.germanName} tooltip={c.germanNameFull} />
      </div>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-2">
        <CardFacts lightZone={c.lightZone} difficulty={c.difficulty} />
        <MoreButton
          name={name}
          onClick={(event) => {
            // A tap focuses no button in Safari: the button takes the focus first, so Back finds it again (WCAG 2.4.3).
            event.currentTarget.focus();
            openPage("collection", "card", c.species, { replace: false });
          }}
        />
      </div>
    </article>
  );
}
