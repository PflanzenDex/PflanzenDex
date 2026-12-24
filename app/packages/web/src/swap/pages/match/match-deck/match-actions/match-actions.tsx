import { MATCH_ANSWERS, type EmptyReason, type MatchCard as Card } from "@pflanzendex/core";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import {
  EXCHANGE_PATH,
  MATCH_PATH,
  PATHS,
  WISHLIST_MODE_ADDRESS,
} from "@/shared/patterns/navigation/navigation/navigation";
import { Button } from "@/shared/ui/button";
import { DecisionRow } from "@/shared/patterns/elements/swipe-card/decision-row/decision-row";
import { overCardSurface } from "@/shared/patterns/elements/swipe-card/over-card/over-card";
import { cn } from "@/shared/lib/utils";
import { texts } from "@/shared/lib/text-rules/texts";
import { LINE_HIT } from "@/shared/feedback/line-hit";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import table from "../../../../swap.de.json";
import { cardTitle as title } from "../deck-state";
const t = texts(table);
export type Answer = "no" | "later" | "yes";
const LATER = MATCH_ANSWERS[1];
export const SIGN = (c: Card) =>
  t("match.sign", { title: title(c), name: c.ownerName ?? t("match.someone") });
/**
 * "Anfragen", and below it "Ablehnen · Später", as the decision row of the decks; the buttons are the way without a swipe
 * (NFR-13, FR-TAU-08). Each button names the plant and the friend. `notice` is the error banner of a refused answer or undo:
 * it stands above the row, inside the pinned element, so it is read at once and never covered (P-10, US-TAU-02, issue 3002).
 */
export function Actions(props: {
  card: Card;
  onAnswer: (a: Answer) => void;
  busy: boolean;
  notice?: ReactNode;
}) {
  const who = SIGN(props.card);
  const answer = (label: string, a: Answer) => ({
    label,
    name: t("match.action.aria", { action: label, who }),
    onClick: () => props.onAnswer(a),
    needsNetwork: true,
  });
  return (
    <DecisionRow
      yes={answer(t("match.action.yes"), "yes")}
      no={answer(t("match.action.no"), "no")}
      later={answer(t("match.action.later"), LATER)}
      disabled={props.busy}
      notice={props.notice}
    />
  );
}

/** The text and the one filled action (label and href) of each empty reason (US-TAU-07, P-09); the texts of the two reasons of US-TAU-03 come from the message table. */
type EmptyText = { title: string; description: string; action: string; href: string };
const EMPTY_TEXT: Record<EmptyReason, EmptyText> = {
  // F-0281: the title says the state, the description the reason in one line. The action is the one that names its goal: the
  // sheet "Freund hinzufügen" of the friends page, as in every other view that asks for a friend (issue 2769 item 1).
  no_friends: {
    title: t("match.empty.noFriends.title"),
    description: t("match.empty.noFriends.description"),
    action: t("match.empty.noFriends.action"),
    href: `${PATHS.friends}?sheet=add`,
  },
  no_wishes: {
    title: t("match.empty.noWishes.title"),
    description: t("match.empty.noWishes.description"),
    action: t("match.empty.noWishes.action"),
    href: WISHLIST_MODE_ADDRESS,
  },
  no_offers: {
    title: t("match.empty.noOffers.title"),
    description: t("match.empty.noOffers.description"),
    action: t("match.empty.noOffers.action"),
    href: EXCHANGE_PATH,
  },
  no_match: {
    title: t("match.empty.noMatch.title"),
    description: t("match.empty.noMatch.description"),
    action: t("match.empty.noMatch.action"),
    href: EXCHANGE_PATH,
  },
  // US-TAU-03: every offer that matches a wish has my open request; the next step is Requests (P-09).
  all_requested: {
    title: t("match.empty.allRequested.title"),
    description: t("match.empty.allRequested.description"),
    action: t("match.empty.allRequested.action"),
    href: `${EXCHANGE_PATH}?part=requests`,
  },
  // US-TAU-07: no card is left because my No or Later holds the rest; the next step is the deck with its lists (P-09).
  all_answered: {
    title: t("match.empty.allAnswered.title"),
    description: t("match.empty.allAnswered.description"),
    action: t("match.empty.allAnswered.action"),
    href: MATCH_PATH,
  },
};
/** The empty deck names the reason and the next step (US-TAU-07, P-09); one filled action, the other ways stay as text links. */
export function Empty(props: { reason?: EmptyReason | null }) {
  const reason = props.reason ?? "no_match";
  const text = EMPTY_TEXT[reason];
  const invite = reason === "no_friends";
  return (
    <Stack state>
      <EmptyState
        className="py-6"
        title={text.title}
        description={text.description}
        action={{ label: text.action, href: text.href }}
      />
      <ControlRow justify="center">
        {reason === "no_wishes" && (
          <Button asChild variant="link" size="touch">
            <Link to={PATHS.discover}>{t("match.empty.discover")}</Link>
          </Button>
        )}
        {!invite && reason !== "no_wishes" && (
          <Button asChild variant="link" size="touch">
            <Link to={WISHLIST_MODE_ADDRESS}>{t("match.empty.addWish")}</Link>
          </Button>
        )}
        {!invite && (
          <Button asChild variant="link" size="touch">
            <Link to={PATHS.friends}>{t("match.empty.inviteFriends")}</Link>
          </Button>
        )}
      </ControlRow>
    </Stack>
  );
}
/**
 * "Rückgängig" of the last "Ablehnen" or "Später" (US-TAU-02). While a card is shown it lies over the top of the card (`over`,
 * `OverCard`), where the answered card stood, together with the notice of that answer ("Abgelehnt: …"), so the answer takes no
 * room and moves nothing (issue 3072); after the last card it stands in the flow. The notice is the live region on its own, so
 * the message is announced without the button. The button stands in the line of the text: its 44 px target takes no height of
 * its own.
 */
export function UndoButton(props: {
  onClick: () => void;
  over?: boolean;
  /** The notice of the answer, shown with the button over the card. */
  notice?: string | null;
}) {
  if (props.over !== true) {
    return (
      <div className="text-center">
        <Button variant="plain" size="touch" onClick={props.onClick}>
          {t("match.undo")}
        </Button>
      </div>
    );
  }
  return (
    <div className={cn("py-3 text-center text-sm", overCardSurface)}>
      {props.notice != null && (
        <>
          <p role="status" className="m-0 inline">
            {props.notice}
          </p>{" "}
        </>
      )}
      <Button
        variant="plain"
        size="sm"
        className={cn(LINE_HIT, "px-2 align-middle font-semibold")}
        onClick={props.onClick}
      >
        {t("match.undo")}
      </Button>
    </div>
  );
}
