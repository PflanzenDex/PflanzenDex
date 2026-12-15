import { MATCH_ANSWERS, type EmptyReason, type MatchCard as Card } from "@pflanzendex/core";
import { NetworkSlot } from "@/shared/ui/button.network-gate";
import { Link } from "react-router";
import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import { Banner } from "@/shared/patterns/states/banner/banner";
import {
  EXCHANGE_PATH,
  MATCH_PATH,
  PATHS,
  WISHLIST_MODE_ADDRESS,
} from "@/shared/patterns/navigation/navigation/navigation";
import { Button } from "@/shared/ui/button";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../../../swap.de.json";
import { cardTitle as title } from "../deck-state";
import { decisionRowClass } from "./decision-row";
const t = texts(table);
export type Answer = "no" | "later" | "yes";
const LATER = MATCH_ANSWERS[1];
export const SIGN = (c: Card) =>
  t("match.sign", { title: title(c), name: c.ownerName ?? t("match.someone") });
/** "Ablehnen · Später · Anfragen" as buttons with text; the buttons are the way without a swipe (NFR-13, FR-TAU-08). */
export function Actions(props: { card: Card; onAnswer: (a: Answer) => void; busy: boolean }) {
  const { card: c, busy } = props;
  const who = SIGN(c);
  return (
    <div className={decisionRowClass()}>
      <div className="mx-auto flex w-full max-w-md flex-wrap gap-2">
        <NetworkSlot visible={false}>
          <Button
            variant="plain"
            size="touch"
            className="min-w-24 flex-1"
            disabled={busy}
            needsNetwork
            aria-label={t("match.action.aria", { action: t("match.action.no"), who })}
            onClick={() => props.onAnswer("no")}
          >
            {t("match.action.no")}
          </Button>
          <Button
            variant="tinted"
            size="touch"
            className="min-w-24 flex-1"
            disabled={busy}
            needsNetwork
            aria-label={t("match.action.aria", { action: t("match.action.later"), who })}
            onClick={() => props.onAnswer(LATER)}
          >
            {t("match.action.later")}
          </Button>
          <Button
            size="touch"
            className="min-w-24 flex-1"
            disabled={busy}
            needsNetwork
            aria-label={t("match.action.aria", { action: t("match.action.yes"), who })}
            onClick={() => props.onAnswer("yes")}
          >
            {t("match.action.yes")}
          </Button>
        </NetworkSlot>
      </div>
    </div>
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
    <div className="grid gap-3">
      <EmptyState
        className="gap-3 py-6"
        title={text.title}
        description={text.description}
        action={{ label: text.action, href: text.href }}
      />
      <div className="flex flex-wrap justify-center gap-x-4">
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
      </div>
    </div>
  );
}
export function UndoButton(props: { onClick: () => void }) {
  return (
    <div className="text-center">
      <Button variant="plain" size="touch" onClick={props.onClick}>
        {t("match.undo")}
      </Button>
    </div>
  );
}

/** The question after a swipe to the right: a gesture alone never sends a request (FR-TAU-03). */
export function Confirm(props: {
  c: Card;
  busy: boolean;
  onYes: (counterSpecimenId: string | null) => void;
  onCancel: () => void;
}) {
  const { c } = props;
  const both = c.reasons.find((r) => r.kind === "both_ways");
  const mine = both
    ? (both.speciesGerman ?? both.speciesLatin ?? t("match.confirm.mineFallback"))
    : "";
  return (
    <Banner variant="info">
      <p className="m-0">
        {t("match.confirm.question", {
          name: c.ownerName ?? t("swap.friendFallback"),
          title: title(c),
        })}
      </p>
      {both && <p className="m-0 mt-1">{t("match.confirm.counter", { mine })}</p>}
      <div className="mt-2 flex flex-wrap gap-2">
        <Button
          size="touch"
          disabled={props.busy}
          onClick={() => props.onYes(both ? both.specimenId : null)}
        >
          {both ? t("match.confirm.withMine", { mine }) : t("match.action.yes")}
        </Button>
        {both && (
          <Button
            variant="tinted"
            size="touch"
            disabled={props.busy}
            onClick={() => props.onYes(null)}
          >
            {t("match.confirm.without")}
          </Button>
        )}
        <Button variant="plain" size="touch" onClick={props.onCancel}>
          {t("match.confirm.cancel")}
        </Button>
      </div>
    </Banner>
  );
}
