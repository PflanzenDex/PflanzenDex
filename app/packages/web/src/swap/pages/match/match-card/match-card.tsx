import type { MatchCard as Card } from "@pflanzendex/core";
import { useNavigate } from "react-router";
import { CardPicture } from "@/shared/patterns/display/card/card-picture/card-picture";
import { Fact, FactList } from "@/shared/patterns/display/card/card-facts/card-facts";
import { MoreButton } from "@/shared/patterns/display/card/card-more/card-more";
import { matchCardAddress } from "@/shared/patterns/navigation/navigation/friends-address";
import { pushedState } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { PictureSource } from "@/pokedex";
import { cn } from "@/shared/lib/utils";
import { ScientificLine } from "@/shared/species-name/species-name";
import { speciesLines } from "@/shared/species-name/species-name.lines";
import { metaParts } from "@/shared/lists/grouped-list/row-parts/row-parts.meta";
import { texts } from "@/shared/lib/text-rules/texts";
import { LINE_HIT } from "@/shared/feedback/line-hit";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { TIGHT_NAME } from "@/shared/patterns/elements/swipe-card/use-fit-screen";
import { MODE_TEXT, TYPE_TEXT } from "../../../parts/offer-form/health-text";
import table from "../../../swap.de.json";
import { cardTitle } from "../match-deck/deck-state";

const t = texts(table);

/**
 * The one reason on the front (US-TAU-04, US-TAU-05, F-0282): the most specific one, as one meta line
 * under the giver. "Passt in beide Richtungen" wins over "Auf deiner Wunschliste"; the other one is on the page of "Mehr". The
 * wish names no species: it is the species of the card. A card with no reason has no line and no empty box.
 */
function reasonOf(card: Card): string | null {
  if (card.reasons.some((r) => r.kind === "both_ways")) return t("card.reasonBothWays");
  return card.reasons.length > 0 ? t("card.reasonWishlist") : null;
}

/**
 * The catalog picture with its credit directly under it (US-QS-32, SG-PHOTO-01 to SG-PHOTO-03): a link to its Wikipedia
 * page, never a copy (P-05); without a picture the drawn placeholder stands in, never an emoji. The box is the full width of
 * the card (issue 2421) and keeps its 4:3 shape: the card is as high as its content (issue 2777). On a phone where the page
 * would scroll, the deck makes the box smaller (US-TAU-01, issue 3316, `useFitScreen`).
 */
function Picture({ c }: { c: Card }) {
  const shown = c.imageUrl !== null;
  return (
    <CardPicture
      src={c.imageUrl}
      alt={t("card.imageAlt", { species: cardTitle(c) })}
      credit={
        c.imageSourceUrl !== null || shown ? (
          <PictureSource
            label={t("card.pictureCredit")}
            credit={c.imageCredit}
            sourceUrl={c.imageSourceUrl}
            shown={shown}
            className={cn(LINE_HIT, "inline-flex min-h-11 items-center text-muted-foreground")}
          />
        ) : undefined
      }
    />
  );
}

/**
 * The name, the giver and the reason. One column that shrinks to the block, and a word that is wider than it breaks
 * (F-0283): at 200 % text "Kammmarante" stuck out of the card by 27 px, because a line that is not stretched to the column is
 * as wide as its longest word (`break-words` does not count in that width, `anywhere` does). A German name breaks at its
 * syllables, a scientific name never hyphenates (SG-TYPE-08).
 */
function CardName({ c, title }: { c: Card; title: string }) {
  const reason = reasonOf(c);
  return (
    <div className="min-w-0 flex-[1_1_12rem] [overflow-wrap:anywhere]">
      <TextPair align="start">
        <h2
          id="match-title"
          tabIndex={-1}
          className={cn("m-0 hyphens-auto text-base font-semibold focus:outline-none", TIGHT_NAME)}
        >
          {c.speciesLatin ? speciesLines(c.speciesLatin, c.speciesGerman).title : title}
        </h2>
        <ScientificLine
          scientific={c.speciesLatin}
          german={c.speciesGerman}
          className={TIGHT_NAME}
        />
        <p className={cn("m-0 text-sm", TIGHT_NAME)}>
          {t("card.byline", { name: c.ownerName ?? t("card.ownerFallback") })}
        </p>
        {reason !== null && (
          <p className="m-0 break-words text-sm text-muted-foreground">{reason}</p>
        )}
      </TextPair>
    </div>
  );
}

/**
 * One offer of a friend as a two-level card (US-TAU-01, US-QS-32): the front shows the
 * catalog picture with its credit, the name, the giver, the one reason, the offer as one fact ("Steckling · Tauschen") and,
 * while a treatment is open, "Behandlung offen" as the second fact. The health, the note, the wish and the other reason are in
 * the page of "Mehr" (`MatchCardPage`, issue 2931). No score; the gesture and its stamps are the shared `SwipeCard` around it (US-TAU-02). The card never
 * scrolls: it is as high as its content, so the chips are never squeezed under the frame, and the page scrolls as one view
 * (US-QS-32, issue 2777, the rule of the suggestion card).
 */
export function MatchCard(props: { card: Card }) {
  const c = props.card;
  const title = cardTitle(c);
  const navigate = useNavigate();
  return (
    <article
      aria-labelledby="match-title"
      className={cn(
        // One column that shrinks to the card: a credit or a name at 200 % text wraps instead of widening the card (US-QS-32).
        "grid w-full min-w-0 grid-cols-[minmax(0,1fr)] touch-pan-y content-start break-words",
        "rounded-card border border-border bg-card p-3 text-card-foreground",
      )}
    >
      <Stack dense>
        <Picture c={c} />
        {/* "Mehr" stands beside the name and costs no line of its own; at large text it drops below the name. */}
        <ControlRow justify="split" align="top">
          <CardName c={c} title={title} />
          <MoreButton
            name={title}
            onClick={(event) => {
              // A tap does not focus a button in every browser (Safari): the focus is on "Mehr" when the page opens, so Back finds it again (SG-NAV-05).
              event.currentTarget.focus();
              void navigate(matchCardAddress(c.offerId), { state: pushedState() });
            }}
          />
        </ControlRow>
        <FactList>
          {/* The chip is a flex box: the type and the mode stand in a span of their own, so each is a part and no flex item (SG-TYPE-05, issue 2675). */}
          <Fact>
            <span>{metaParts(`${TYPE_TEXT[c.type]} · ${MODE_TEXT[c.mode]}`)}</span>
          </Fact>
          {c.health.treatmentOpen && <Fact>{t("card.treatmentOpen")}</Fact>}
        </FactList>
      </Stack>
    </article>
  );
}
