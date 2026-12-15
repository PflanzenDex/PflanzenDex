import type { DecidedEntry, DecidedList } from "@pflanzendex/core";
import { useCallback, type ReactNode } from "react";
import { cn } from "@/shared/lib/utils";
import { GROUP, HAIRLINE } from "@/shared/lists/grouped-list/group-classes";
import { GroupedList } from "@/shared/lists/grouped-list/grouped-list";
import { texts } from "@/shared/lib/text-rules/texts";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { loadDecided } from "../../review-api";
import { decidedMeta } from "../../review-text";
import { CaseSkeleton } from "../case-skeleton/case-skeleton";
import { CaseName } from "../case-sections/case-sections";
import { TakeBackSection } from "../take-back/take-back";
import type { CaseActions } from "../use-case-actions";
import table from "./case-decided.de.json";

const t = texts(table);

/** The key of the decided cases; below the key of the review list, so a decision reloads both (US-BES-10). */
export const DECIDED_KEY = ["catalog", "review", "decided"] as const;

function Row(props: { label: string; children: ReactNode }) {
  return (
    <div className={cn(HAIRLINE, "flex min-w-0 flex-col gap-0.5 px-4 py-3")}>
      <dt className="text-sm text-muted-foreground">{props.label}</dt>
      <dd className="m-0 whitespace-pre-line text-base [overflow-wrap:anywhere]">
        {props.children}
      </dd>
    </div>
  );
}

/**
 * A case that left the open list (US-BES-10, Q-160): the Latin name, the decision with its day and the reason. A rejected
 * or merged case of a keeper shows nothing else, because its content is not the reviewer's to read. An operator takes an
 * approval back here, with a reason (Q-165).
 */
function DecidedView(props: { entry: DecidedEntry; operator: boolean; actions: CaseActions }) {
  const { entry, operator, actions } = props;
  return (
    <>
      <CaseName name={entry.latinName} />
      <GroupedList label={t("section.decision")} free>
        <dl className={GROUP}>
          <Row label={t("label.decision")}>{decidedMeta(entry)}</Row>
          {entry.reason !== null && entry.reason !== "" && (
            <Row label={t("label.reason")}>{entry.reason}</Row>
          )}
        </dl>
      </GroupedList>
      {operator && entry.decision === "approved" && (
        <TakeBackSection caseId={entry.id} actions={actions} />
      )}
    </>
  );
}

/**
 * The page of a case that is no longer open: it looks the case up among the decided ones. A case that is not there either
 * shows `missing` (P-10).
 */
export function DecidedCase(props: {
  caseId: string;
  api: string;
  token: () => Promise<string | undefined>;
  operator: boolean;
  actions: CaseActions;
  missing: ReactNode;
}) {
  const { api, caseId } = props;
  const load = useCallback((token: string) => loadDecided(api, token), [api]);
  return (
    <LoadFrame
      queryKey={DECIDED_KEY}
      token={props.token}
      load={load}
      loadingText={t("loading")}
      loadingFallback={<CaseSkeleton label={t("loading")} />}
    >
      {(list: DecidedList) => {
        const entry = list.entries.find((e) => e.id === caseId);
        return entry === undefined ? (
          props.missing
        ) : (
          <DecidedView entry={entry} operator={props.operator} actions={props.actions} />
        );
      }}
    </LoadFrame>
  );
}
