import type { Suggestion } from "@pflanzendex/core";
import { useId, type Ref } from "react";
import { Badge } from "@/shared/ui/badge";
import { CardPicture } from "@/shared/patterns/display/card/card-picture/card-picture";
import { CardFacts } from "@/shared/patterns/display/card/card-facts/card-facts";
import { MoreButton } from "@/shared/patterns/display/card/card-more/card-more";
import { useOpenPage } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { cn } from "@/shared/lib/utils";
import { LINE_HIT } from "@/shared/feedback/line-hit";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TIGHT_CARD, TIGHT_NAME } from "@/shared/patterns/elements/swipe-card/use-fit-screen";
import { PictureSource } from "@/pokedex";
import { speciesLines } from "@/shared/species-name/species-name.lines";
import table from "../discover.de.json";
import { texts } from "@/shared/lib/text-rules/texts";

const t = texts(table);

/**
 * The picture with its credit directly under it (US-QS-32, SG-PHOTO-03): the image is a link to its source, not a copy
 * (P-05); without a picture the drawn placeholder of the family stands in (SG-PHOTO-02), never an emoji, and nothing is
 * credited. The credit of the text is on the page of "Mehr". Where the stack would not fit a phone window, the box gets
 * smaller first (US-ENT-01, `useFitScreen`).
 */
function Picture({ s }: { s: Suggestion }) {
  const shown = s.imageUrl !== null;
  return (
    <CardPicture
      src={s.imageUrl}
      alt={t("card.imageAlt", { species: s.species })}
      overlay={
        s.exploration ? (
          <Badge className="max-w-full whitespace-normal">{t("card.exploration")}</Badge>
        ) : undefined
      }
      credit={
        shown ? (
          <PictureSource
            label={t("card.pictureCredit")}
            credit={s.imageCredit}
            sourceUrl={s.sourceUrl}
            shown
            className={cn(LINE_HIT, "inline-flex min-h-11 items-center text-muted-foreground")}
          />
        ) : undefined
      }
    />
  );
}

/**
 * One suggestion as a two-level card (US-ENT-01, US-QS-32): the front shows the picture
 * with its credit, the name, the two facts that decide the swipe (light zone, difficulty) and "Mehr"; the description, the
 * attributes of DM-ENT-01, the sources and the reasons are on the page that "Mehr" pushes (`/discover/card/<species>`, US-QS-32). The gesture and its stamps are the
 * shared `SwipeCard` around it; the buttons stay the way without a gesture (NFR-13). No percentage and no "match"
 * (FR-ENT-06). Its heading id is made per card (`useId`), so the next card can be rendered underneath without a duplicate id
 * on the page. The card never scrolls (US-QS-15) and takes the height its content needs; in the stack on a phone the fit
 * shrinks the picture and then cuts long names, so the page does not scroll (US-ENT-01).
 */
export function SuggestionCard(props: {
  suggestion: Suggestion;
  /** The name heading, so the view can move the focus to this card (SC 2.4.3). */
  titleRef?: Ref<HTMLHeadingElement>;
  /**
   * The card keeps the least height of its picture and text (`min-h-[15.5rem]`, the default); it never takes a share of a
   * frame: its chips and its text always lie inside it (US-QS-32, SG-TYPE-04).
   */
  fill?: boolean;
  /**
   * The card underneath the front card in the stack (US-ENT-10): hidden from assistive technology and inert. It keeps the room
   * of "Mehr" but opens no page, so nothing on the page is a button that cannot take the focus (DS-40, QG-U5).
   */
  preview?: boolean;
}) {
  const s = props.suggestion;
  const names = speciesLines(s.species, s.germanName);
  const titleId = useId();
  const openPage = useOpenPage();
  const fill = props.fill ?? true;
  return (
    <article
      aria-labelledby={titleId}
      className={cn(
        "mx-auto w-full min-w-0 max-w-md touch-pan-y break-words",
        "rounded-card border border-border bg-card p-3 text-card-foreground",
        // The content sets the height: no size container, so the chips and the text lie inside the card (issue F2, 360 x 640).
        fill ? cn("min-h-[15.5rem] flex-none", TIGHT_CARD) : "flex-none",
      )}
    >
      <Stack dense>
        <Picture s={s} />
        {/* "Mehr" stands beside the name and costs no line of its own; at large text it drops below the name. */}
        <ControlRow justify="split" align="top">
          <div className="min-w-0 flex-[1_1_12rem]">
            <h2
              id={titleId}
              ref={props.titleRef}
              tabIndex={-1}
              className={cn("m-0 scroll-mb-24 text-base font-semibold", TIGHT_NAME)}
            >
              {names.title}
            </h2>
            <p className={cn("m-0 text-base", TIGHT_NAME)}>
              {names.meta ?? t("card.germanNameUnknown")}
            </p>
          </div>
          {props.preview ? (
            <MoreButton name={s.species} />
          ) : (
            <MoreButton
              name={s.species}
              onClick={(event) => {
                // A tap does not focus a button in every browser (Safari): the focus is on this button when the page opens,
                // so Back returns it here (RouteFocus, SG-NAV-08).
                event.currentTarget.focus();
                openPage("discover", "card", s.species);
              }}
            />
          )}
        </ControlRow>
        <CardFacts lightZone={s.lightZone} difficulty={s.difficulty} />
      </Stack>
    </article>
  );
}
