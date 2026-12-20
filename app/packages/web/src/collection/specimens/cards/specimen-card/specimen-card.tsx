import { cva } from "class-variance-authority";
import {
  localToday,
  QUALITY_ETIOLATED,
  type SpecimenCard,
  type MeasurementQuality,
} from "@pflanzendex/core";
import { Quiet } from "../parts/parts";
import { dateText, valueText } from "../../model/text";
import { NO_OPEN_TREATMENT, overdueChip, summaryDate } from "@/shared/lib/format";
import { currentTimeZone } from "../../../../shared/data";
import { DisclosureSummary } from "@/shared/ui/more-help.disclosure-summary";
import { metaParts } from "@/shared/lists/grouped-list/row-parts/row-parts.meta";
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
};

/** Etiolated growth is marked by the warning tokens plus the word, never by colour alone (DS-38, P-08). */
const qualityMark = cva("", {
  variants: {
    quality: { healthy: "", etiolated: "border-b-2 border-warning-border bg-warning px-1" },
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
      {/* The line breaks between its " · " parts and not inside one (`metaParts`, SG-TYPE-05, issue 2675). */}
      <p>
        {metaParts(
          <>
            {ui("last", { value: valueText(m.value) })}
            {" · "}
            <strong data-quality={m.quality} className={qualityMark({ quality: m.quality })}>
              {QUALITY_TEXT[m.quality]}
            </strong>{" "}
            {when === dateText(m.date) ? ui("on", { date: when }) : when}
          </>,
        )}
      </p>
      {m.quality === QUALITY_ETIOLATED && (
        <p className="border-l-4 border-warning-border bg-warning px-2 py-1.5 text-sm text-warning-foreground">
          {ui("etiolatedNote")}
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

/** From whom a received specimen came and when (US-SOZ-13); an own specimen has no such line. */
export function Provenance({ value }: { value: SpecimenCard["provenance"] }) {
  if (!value) return null;
  return (
    <Quiet>
      {ui("received", {
        from: value.from ?? ui("aFriend"),
        date: dateText(value.date.slice(0, 10)),
      })}
    </Quiet>
  );
}

export function Treatment({ card }: { card: SpecimenCard }) {
  const b = card.treatment;
  if (!b) return <Quiet>{NO_OPEN_TREATMENT}</Quiet>;
  return (
    <p>
      {metaParts(
        <>
          {ui("treatment", { reason: b.reason })}
          {" · "}
          <span data-due={b.dueDate.kind} className={dueMark({ kind: b.dueDate.kind })}>
            {(b.dueDate.kind === "overdue" ? overdueChip(b.dueDate.text) : null) ?? b.dueDate.text}
          </span>
          {card.moreTreatments > 0 && " · "}
          {card.moreTreatments > 0 && (
            <span className="text-muted-foreground">
              {ui("moreTreatments", { count: card.moreTreatments })}
            </span>
          )}
        </>,
      )}
    </p>
  );
}
