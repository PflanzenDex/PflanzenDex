import { Link, useLocation } from "react-router";
import type { RepotHint } from "@pflanzendex/core";
import { todayLocal } from "@/shared/data";
import { summaryDate } from "@/shared/lib/format";
import { texts } from "@/shared/lib/text-rules/texts";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { EmptySection } from "@/shared/patterns/elements/empty-state/empty-section/empty-section";
import { PLANT_SUBPAGE_PARAM } from "@/shared/patterns/navigation/navigation/navigation";
import { pushedFrom } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { Button } from "@/shared/ui/button";
import { signLabel } from "../observations/observations";
import table from "../../repot.de.json";

const t = texts(table);

/** The hints that stand for a sign the keeper ticked, each with its day. */
type SignHint = Extract<RepotHint, { tickedOn: string }>;

/**
 * The plain action of the group "Beobachtungen": it opens the page "Beobachtungen" of the plant (`?page=signs`, US-BES-19,
 * US-QS-32), a pushed page, Back returns. The page names the plant's page it was opened from, so its chevron goes back to
 * it with one step (SG-NAV-05).
 */
function NoteSigns() {
  const { pathname, search } = useLocation();
  const next = new URLSearchParams(search);
  next.set(PLANT_SUBPAGE_PARAM, "signs");
  return (
    <Button asChild variant="plain" size="sm" className="shrink-0">
      <Link to={`${pathname}?${next}`} state={pushedFrom(pathname)}>
        {t("plan.signsOpen")}
      </Link>
    </Button>
  );
}

/**
 * The group "Beobachtungen" of "Umtopfen" (US-BES-19, issue 1967, F-0196, Q14): the ticked signs once, one row each with the
 * day under its name (relative up to 7 days, SG-FMT-01), in the order of the plan. Without one, a single line. The signs are
 * ticked on their own page, which the plain action of the group opens (SG-LIST-06), so the section stays short on a phone.
 */
export function SignsGroup(props: { hints: readonly RepotHint[] }) {
  const signs = props.hints.filter((hint): hint is SignHint => hint.reason !== "interval");
  const today = todayLocal();
  return (
    <GroupedList
      free={signs.length === 0}
      label={t("plan.signsTitle")}
      level={3}
      action={<NoteSigns />}
    >
      {signs.length === 0 ? (
        <EmptySection text={t("plan.signsNone")} />
      ) : (
        signs.map((hint) => (
          <GroupedRow
            key={hint.reason}
            title={signLabel(hint.reason)}
            meta={summaryDate(hint.tickedOn, today)}
          />
        ))
      )}
    </GroupedList>
  );
}
