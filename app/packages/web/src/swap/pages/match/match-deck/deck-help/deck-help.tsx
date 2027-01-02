import { History, Info } from "lucide-react";
import { Link } from "react-router";
import { texts } from "@/shared/lib/text-rules/texts";
import {
  MATCH_ANSWERS_PATH,
  MATCH_HELP_PATH,
} from "@/shared/patterns/navigation/navigation/friends-address";
import { Button } from "@/shared/ui/button";
import table from "../../../../swap.de.json";

const t = texts(table);

/**
 * The way to the lists "Später ansehen" and "Abgelehnt" (US-TAU-06): a page below the deck, so the deck itself does not scroll
 * (issue 3316, SG-NAV-04). It stands at the other end of the counter row from the help, as large as it (SG-TOUCH-01).
 */
export function AnswersLink() {
  return (
    <Button
      asChild
      variant="plain"
      size="icon"
      aria-label={t("match.answers.title")}
      className="shrink-0"
    >
      <Link to={MATCH_ANSWERS_PATH}>
        <History aria-hidden="true" className="size-5" />
      </Link>
    </Button>
  );
}

/**
 * The help of the match deck behind an info link in the row of the counter (US-QS-15, US-QS-32, F-0279, issue 2769 item 8): what a
 * request tells the friend, and what "Ablehnen" and "Später" do and where the cards are found again (F-0280: the explanations
 * left the empty lists). It is a read topic, so it opens as a page (`MatchHelpPage`, HIG), no longer as a sheet. The link is a
 * 44 px target (SG-TOUCH-01) and makes the row of the counter 44 px high: a negative margin that kept the row to one line put the
 * top of the target under the edge of the frame and its foot under the card, and cut the focus ring (issue 2611).
 */
export function DeckHelp() {
  return (
    <Button
      asChild
      variant="plain"
      size="icon"
      aria-label={t("deck.helpButton")}
      className="shrink-0"
    >
      <Link to={MATCH_HELP_PATH}>
        <Info aria-hidden="true" className="size-5" />
      </Link>
    </Button>
  );
}
