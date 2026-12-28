import { cva } from "class-variance-authority";
import {
  localToday,
  QUALITY_HEALTHY,
  type SpecimenCard,
  type MeasurementQuality,
} from "@pflanzendex/core";
import { Quiet } from "../parts/parts";
import { dateText, valueText } from "../../model/text";
import { overdueChip, summaryDate } from "@/shared/lib/format";
import { currentTimeZone } from "../../../../shared/data";
import { DisclosureSummary } from "@/shared/ui/more-help.disclosure-summary";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { cn } from "@/shared/lib/utils";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./specimen-card.de.json";

const ui = texts(table);

// The facts of a specimen card (US-BES-06): the last measurement, the open treatment and the provenance. The plant layer
// (US-QS-23) places them in its tabs; derived data only.

export const STATUS_TEXT = {
  plant: ui("status.plant"),
  cutting: ui("status.cutting"),
  archived: ui("status.archived"),
} as const;
const QUALITY_TEXT: Record<MeasurementQuality, string> = {
  healthy: ui("quality.healthy"),
  etiolated: ui("quality.etiolated"),
  conspicuous: ui("quality.conspicuous"),
};
/** What an etiolated or a conspicuous last measurement means for the growth (US-WAC-04). */
const QUALITY_NOTE = {
  etiolated: ui("etiolatedNote"),
  conspicuous: ui("conspicuousNote"),
} as const;

/** Etiolated growth and a conspicuous measurement are marked by the warning tokens plus the word, never by colour alone (DS-38, P-08). */
const qualityMark = cva("", {
  variants: {
    quality: {
      healthy: "",
      etiolated: "border-b-2 border-warning-border bg-warning px-1",
      conspicuous: "border-b-2 border-warning-border bg-warning px-1",
    },
  },
  defaultVariants: { quality: "healthy" },
});
const dueMark = cva("", {
  variants: {
    kind: {
      overdue: "border-b-2 border-warning-border bg-warning px-1 font-semibold",
      today: "",
      soon: "",
    },
  },
  defaultVariants: { kind: "soon" },
});

export function Measurement({ card }: { card: SpecimenCard }) {
  const m = card.lastMeasurement;
  if (!m) return <Quiet>{ui("noMeasurement")}</Quiet>;
  // Within 7 days the relative word stands alone ("vor 6 Tagen"); beyond, the absolute date keeps its "am" (SG-FMT-01).
  const when = summaryDate(m.date, localToday(new Date(), currentTimeZone()));
  return (
    <>
      {/* Two lines and no " · " between facts (issue 2200): the value, then the quality word with its date. */}
      <TextPair>
        <p>{ui("last", { value: valueText(m.value) })}</p>
        <p>
          <strong data-quality={m.quality} className={qualityMark({ quality: m.quality })}>
            {QUALITY_TEXT[m.quality]}
          </strong>{" "}
          {when === dateText(m.date) ? ui("on", { date: when }) : when}
        </p>
      </TextPair>
      {m.quality !== QUALITY_HEALTHY && (
        <p className="border-l-4 border-warning-border bg-warning px-2 py-2 text-sm text-warning-foreground">
          {QUALITY_NOTE[m.quality]}
        </p>
      )}
      {m.note && (
        <details>
          <DisclosureSummary className="rounded-md">{ui("noteSummary")}</DisclosureSummary>
          <p>{m.note}</p>
        </details>
      )}
    </>
  );
}

/** From whom a received specimen came and when (US-SOZ-13): the value of the row "Erhalten von". */
export const provenanceText = (value: NonNullable<SpecimenCard["provenance"]>): string =>
  ui("received", { from: value.from ?? ui("aFriend"), date: dateText(value.date.slice(0, 10)) });

/** The value of the row "Behandlung": the open treatment with its due state and the count of further ones, or "keine offene". */
export function Treatment({ card }: { card: SpecimenCard }) {
  const b = card.treatment;
  if (!b) return <>{ui("treatmentNone")}</>;
  return (
    // The three parts are text of the value, with no " · " (issue 2200): they wrap between each other and keep the
    // alignment of their row, and the due state stays whole.
    <>
      <span className="inline-block">{b.reason}</span>{" "}
      <span
        data-due={b.dueDate.kind}
        className={cn("inline-block", dueMark({ kind: b.dueDate.kind }))}
      >
        {(b.dueDate.kind === "overdue" ? overdueChip(b.dueDate.text) : null) ?? b.dueDate.text}
      </span>
      {card.moreTreatments > 0 ? (
        <>
          {" "}
          <span className="inline-block text-muted-foreground">
            {ui("moreTreatments", { count: card.moreTreatments })}
          </span>
        </>
      ) : null}
    </>
  );
}
