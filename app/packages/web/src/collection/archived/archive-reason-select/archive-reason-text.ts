import { texts } from "@/shared/lib/text-rules/texts";
import table from "./archive-reason-select.de.json";

const t = texts(table);

/** The reasons the select offers, in this order; the stored reason is the text itself (US-BES-07). The last one names no reason: the keeper only says there was one. */
export const REASON_OPTIONS = [
  t("option.eingegangen"),
  t("option.abgegeben"),
  t("option.getauscht"),
  t("option.verschenkt"),
  t("option.verkauft"),
  t("option.other"),
] as const;

/**
 * What the archive says about the reason (US-BES-07, P-08): the reason the keeper gave, or "Grund unbekannt" while none is
 * set. A reason that is only blank counts as none; nothing is invented.
 */
export function reasonText(reason: string | null | undefined): string {
  const given = reason?.trim() ?? "";
  return given === "" ? t("unknown") : t("known", { reason: given });
}
