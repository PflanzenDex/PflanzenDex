import { localToday, type Feed } from "@pflanzendex/core";
import { Link } from "react-router";
import { PATHS } from "@/shared/patterns/navigation/navigation/navigation";
import { Button } from "@/shared/ui/button";
import { summaryDate } from "@/shared/lib/format";
import { texts } from "@/shared/lib/text-rules/texts";
import { currentTimeZone } from "../../../../shared/data";
import table from "../../../social.de.json";

const t = texts(table);

/**
 * The hint of "Neu bei Freunden": one line of text, the one action that fits its state (P-09), and "Stand" as its own
 * muted line (FR-SOZ-03). The state is `hint.kind` (US-QS-32, F-0258): no friend yet offers "Freund hinzufügen", a friend
 * who shares nothing offers "Selbst etwas teilen"; the first opens the layer of the page "Freunde", the second the page "Was Freunde sehen".
 */
export function FeedHint(props: { feed: Feed }) {
  const { feed } = props;
  const copyDay = localToday(new Date(feed.asOf), currentTimeZone());
  const today = localToday(new Date(), currentTimeZone());
  return (
    <>
      <p className="text-sm">{feed.hint.text}</p>
      {feed.hint.kind === "no_friends" && (
        <Button asChild className="self-start">
          <Link to={`${PATHS.friends}?sheet=add`}>{t("feed.addFriend")}</Link>
        </Button>
      )}
      {feed.hint.kind === "nothing_shared" && (
        <Button asChild className="self-start">
          <Link to={`${PATHS.friends}/sharing`}>{t("feed.shareOwn")}</Link>
        </Button>
      )}
      {/* Only an older copy says so (FR-SOZ-03): a copy of today needs no "Stand". Calendar dates of the keeper's zone. */}
      {copyDay < today && (
        <p className="text-sm text-muted-foreground">
          {t("feed.asOf", { date: summaryDate(copyDay, today) })}
        </p>
      )}
    </>
  );
}
