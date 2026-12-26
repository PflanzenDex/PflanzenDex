import { useId } from "react";
import type { CollectorCard as Card } from "@pflanzendex/core";
import { CardFacts } from "@/shared/patterns/display/card/card-facts/card-facts";
import { Badge } from "@/shared/ui/badge";
import { SpeciesName } from "@/shared/species-name/species-name";
import { dateText } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import { metaParts } from "@/shared/lists/grouped-list/row-parts/row-parts.meta";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./collector-card.de.json";
import { CollectorPicture } from "./collector-picture/collector-picture";
import { Stack } from "@/shared/patterns/layout/stack/stack";

const t = texts(table);

/**
 * The number and the catch in one badge: the number, a dot and "gefangen 12.03.2026" or "noch nicht gefangen" (US-POK-01). The date is "TT.MM.JJJJ" by the shared formatter (SG-FMT-01), "gefangen ≈ …" where it is the creation date, and an
 * unknown date says so (US-POK-07, P-08). A caught card says "gefangen" even without a date. The badge is neutral for both
 * states, the words carry the state (SG-COLOR-01).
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
 * The collector card of one species (US-POK-01, US-QS-32): the picture of a caught species with its credit, or the
 * silhouette of the family for an uncaught one, the number and the catch in one badge, the name and the two facts (light
 * zone, difficulty). It stands at the head of the card page (`/collection/card/<species>`, `CollectorCardPage`), above the
 * text, the rows of facts (genus, rarity, number of plants) and "Quellen", so it has no "Mehr". An uncaught card keeps
 * name and facts visible and shows no photo here; that is below on the page. A caught species of a species-poor genus gets
 * a rarity frame.
 */
export function CollectorCard(props: { card: Card }) {
  const c = props.card;
  const titleId = useId();
  const caught = c.state === "caught";
  const rare = caught && c.speciesPoor;
  return (
    <article
      aria-labelledby={titleId}
      data-state={c.state}
      data-species={c.species}
      {...(rare ? { "data-rarity": "" } : {})}
      className={cn(
        "grid min-w-0 grid-cols-1 content-start break-words rounded-card bg-card p-3 text-card-foreground",
        rare && "border-2 border-muted-foreground",
      )}
    >
      <Stack dense>
        <CollectorPicture
          card={c}
          src={caught ? c.imageUrl : null}
          credit={caught ? (c.imageCredit ?? null) : null}
        />
        <Badge variant="outline" className="w-fit max-w-full whitespace-normal tabular-nums">
          {/* The badge is a flex box: the number and the catch stand in a span of their own, so each is a part (SG-TYPE-05, issue 2675). */}
          <span>{metaParts(catchBadge(c))}</span>
        </Badge>
        <div id={titleId} className="grid">
          <SpeciesName scientific={c.species} german={c.germanName} tooltip={c.germanNameFull} />
        </div>
        <CardFacts lightZone={c.lightZone} difficulty={c.difficulty} />
      </Stack>
    </article>
  );
}
