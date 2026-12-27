import { dateText, keepTogether } from "@/shared/lib/format";
import { texts } from "@/shared/lib/text-rules/texts";
import type { GrowthMoments } from "../use-growth-moments";
import table from "./growth-moment-note.de.json";

const t = texts(table);

const number = (n: number): string => n.toLocaleString("de-DE", { maximumFractionDigits: 1 });

type Moment = Extract<GrowthMoments["latest"], { kind: "moment" }>;

/** The one wording of a growth moment, "30 cm seit 01.01.2025": the visible line and the announced note share it. */
const sinceOf = (m: Moment): string =>
  t("since", { growth: number(m.growth), date: dateText(m.since) });

/**
 * "N cm seit <Datum>": the growth since the first measurement, as the line of the link of the measure sheet shows it after a
 * save (US-QS-32, SG-FEED-01) and the overview of the plant page under "Letzte Messung" (US-ACH-05, issue 3335). Only a real
 * growth moment has it; unknown and no growth have no such text, so nothing extra shows (P-08). The announced note is built
 * from the same words (`growthNoteText`). The caller decides when it shows, and only from a current answer (issue 1795).
 */
export function growthSinceText(moments: GrowthMoments | null): string | null {
  const m = moments?.latest;
  if (m?.kind !== "moment") return null;
  return keepTogether(sinceOf(m));
}

/**
 * The text of the quiet growth moment of the measurement result (US-ACH-05): "N cm seit <Datum>" and, if the yearly rate
 * beats the specimen's own earlier best, "Neuer persönlicher Rekord". `null` when there is nothing to say. Only right
 * after a measurement was saved (`justSaved`), so it is not repeated at every visit. Unknown stays unknown and says what
 * is needed (P-08, P-09); etiolated or slower growth shows nothing (US-WAC-04). Only the own history is compared, never
 * other specimens or keepers. The caller announces the text through the live region (SG-FEED-04); no card shows it over
 * the form (SG-FEED-05, issue 1877); the line of the link of the sheet and the plant page show the plain growth (`growthSinceText`).
 */
export function growthNoteText(props: {
  moments: GrowthMoments | null;
  justSaved: boolean;
}): string | null {
  const { moments } = props;
  if (!moments || !props.justSaved) return null;
  const m = moments.latest;
  if (m.kind === "none") return null;
  if (m.kind === "unknown") return t("unknown");
  const growth = t("growth", { since: sinceOf(m) });
  return keepTogether(
    m.record ? `${growth} ${t("record", { rate: number(m.record.ratePerYear) })}` : growth,
  );
}
