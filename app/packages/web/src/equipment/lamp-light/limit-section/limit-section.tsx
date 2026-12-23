import { HAIRLINE } from "@/shared/lists/grouped-list/group-classes";
import { GroupedList } from "@/shared/lists/grouped-list/grouped-list";
import { texts } from "@/shared/lib/text-rules/texts";
import { DisclosureSummary } from "@/shared/ui/more-help.disclosure-summary";
import table from "../../equipment.de.json";
import { LimitForm } from "../limit-form/limit-form";
import { MetaLine } from "@/shared/patterns/layout/meta-line/meta-line";

const t = texts(table);

/**
 * The section "Prüfung" (US-EQU-03, issue 1939, F-0151): the deviation limit is a setting for all lamps, so it is a row of its
 * own section and not one more row after the lamps. The row names the setting and its value ("nicht festgelegt" while the
 * keeper set none, P-08) and opens the form.
 */
export function LimitSection(props: {
  limit: number | null;
  busy: boolean;
  onLimit: (percent: number | null) => void;
}) {
  return (
    <GroupedList label={t("check.title")} level={2}>
      <li className={HAIRLINE}>
        <details>
          <DisclosureSummary className="rounded-none px-4 py-3 text-base focus-visible:ring-inset">
            {/* The text wraps in its own block, so the chevron keeps the first line at 200 % text (SG-ICON-01). */}
            <span className="min-w-0 flex-1">
              <MetaLine as="span" justify="split" align="baseline">
                <span>{t("check.limit")}</span>
                <span className="text-muted-foreground tabular-nums">
                  {props.limit === null
                    ? t("check.limitNone")
                    : t("check.limitValue", { limit: props.limit })}
                </span>
              </MetaLine>
            </span>
          </DisclosureSummary>
          <div className="px-4 pb-3">
            <LimitForm
              key={String(props.limit)}
              limit={props.limit}
              busy={props.busy}
              onSend={props.onLimit}
            />
          </div>
        </details>
      </li>
    </GroupedList>
  );
}
