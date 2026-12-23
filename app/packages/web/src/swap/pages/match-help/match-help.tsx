import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import { MATCH_PATH } from "@/shared/patterns/navigation/navigation/navigation";
import { texts } from "@/shared/lib/text-rules/texts";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import table from "../../swap.de.json";

const t = texts(table);

/**
 * What a request tells the friend and what "Ablehnen" and "Später" do, as a pushed read topic below the match deck
 * (`/friends/match/help`, US-QS-15, US-QS-32, issue 2769 item 8, HIG: a read topic is a page, not a sheet). The info link in the
 * row of the counter opens it; the chevron leads back to the deck, named after it (SG-HEAD-04). The page has no card, so it
 * names no friend: it says "Ein Freund" (F-0279, F-0280).
 */
export function MatchHelpPage() {
  return (
    <FullView
      headingId="match-help-title"
      title={t("deck.helpTitle")}
      back={{ label: t("entry.back", { title: t("match.title") }), to: MATCH_PATH }}
    >
      <div className="text-sm">
        <Stack dense>
          <p className="m-0">{t("deck.askLine", { name: t("deck.friendFallback") })}</p>
          <p className="m-0">{t("deck.askMore")}</p>
          <p className="m-0">{t("deck.helpLater")}</p>
          <p className="m-0">{t("deck.helpDeclined")}</p>
        </Stack>
      </div>
    </FullView>
  );
}
