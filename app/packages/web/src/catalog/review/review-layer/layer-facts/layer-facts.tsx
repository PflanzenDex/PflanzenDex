import type { ReviewEntry } from "@pflanzendex/core";
import type { ReactNode } from "react";
import { texts } from "@/shared/lib/text-rules/texts";
import { Badge } from "@/shared/ui/badge";
import { metaParts } from "@/shared/lists/grouped-list/row-parts/row-parts.meta";
import { ageText, issueText } from "../../review-text";
import {
  FIELDS,
  growthText,
  difficultyText,
  dormancyPhase,
  levelText,
  lux,
  orUnknown,
} from "../../../shared/text";
import table from "./layer-facts.de.json";

const t = texts(table);

/** The label of a field in the words of the shared field table (US-QS-32); the key stands in for an unknown one. */
const field = (key: keyof typeof FIELDS): string => FIELDS[key];

/**
 * One label and its value. Beside each other the label takes the room it needs and the value the rest; in a box narrower
 * than 12 rem (a container query in rem, so it follows the text size) the label stands above its value. At 200 % text the
 * label alone was wider than the box and pushed the value out of it (issue 1229, the rule of FactGrid, issue 1180).
 */
function Row(props: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 @min-[12rem]:contents">
      <dt>{props.label}</dt>
      <dd>{props.children}</dd>
    </div>
  );
}

function Facts(props: { entry: ReviewEntry }) {
  const s = props.entry.species;
  if (!s) return <p className="text-sm text-muted-foreground">{t("facts.unavailable")}</p>;
  return (
    <dl className="m-0 grid grid-cols-1 gap-x-4 gap-y-3 [overflow-wrap:anywhere] @min-[12rem]:grid-cols-[auto_minmax(0,1fr)] @min-[12rem]:gap-y-1 [&_dd]:m-0 [&_dt]:text-muted-foreground">
      <Row label={field("difficulty")}>{difficultyText(s.difficulty)}</Row>
      <Row label={field("standardLevel")}>{levelText(s.standardLevel)}</Row>
      <Row label={field("lightDemandLux")}>{lux(s.lightDemandLux)}</Row>
      <Row label={t("label.dormancy")}>{dormancyPhase(s)}</Row>
      <Row label={field("growthMeasure")}>{growthText(s.growthMeasure)}</Row>
      <Row label={t("label.source")}>{orUnknown(s.source)}</Row>
    </dl>
  );
}

/**
 * The two free texts of a case (US-BES-10), each label above its text: they have no length a phone screen could hold
 * beside the short facts, so they get a tab of their own (issue 1283).
 */
export function LayerTexts(props: { entry: ReviewEntry }) {
  const s = props.entry.species;
  if (!s) return <p className="text-sm text-muted-foreground">{t("facts.unavailable")}</p>;
  return (
    <dl className="m-0 flex flex-col gap-3 [overflow-wrap:anywhere] [&_dd]:m-0 [&_dt]:text-muted-foreground">
      <div>
        <dt>{field("etiolationSigns")}</dt>
        <dd>{orUnknown(s.etiolationSigns)}</dd>
      </div>
      <div>
        <dt>{field("successCriteria")}</dt>
        <dd>{orUnknown(s.successCriteria)}</dd>
      </div>
    </dl>
  );
}

/**
 * The facts tab of a case (US-BES-10): the age, the AI marking, the short fields in two columns, and why approval is
 * not possible yet. An operator batch has no missing fields to show.
 */
export function LayerFacts(props: { entry: ReviewEntry; now: number }) {
  const { entry, now } = props;
  const batch = entry.reviewCase.status === "curated";
  const blocked = entry.issues.length > 0;
  return (
    <div className="@container flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">
        {/* The kind and the age break between them and not inside one (`metaParts`, SG-TYPE-05, issue 2675). */}
        {metaParts(
          `${batch ? t("status.batch") : t("status.proposal")} · ${ageText(entry.reviewCase.createdAt, now)}`,
        )}
      </p>
      {entry.aiCreated && (
        <Badge variant="warning" className="self-start whitespace-normal">
          {t("status.aiCreated")}
        </Badge>
      )}
      <Facts entry={entry} />
      {!batch && blocked && (
        <div
          id={`issues-${entry.reviewCase.id}`}
          className="rounded-lg border border-warning-border bg-warning p-3 text-warning-foreground"
        >
          <p>{t("blocked", { issues: entry.issues.map(issueText).join("; ") })}</p>
        </div>
      )}
    </div>
  );
}
