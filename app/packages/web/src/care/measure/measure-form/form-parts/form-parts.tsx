import { texts } from "@/shared/lib/text-rules/texts";
import { FormBar } from "@/shared/ui/form-bar";
import { DisclosureSummary } from "@/shared/ui/more-help.disclosure-summary";
import table from "./form-parts.de.json";

const t = texts(table);

/**
 * "Wie erkennen?" at the quality choice (US-WAC-02): the etiolation signs of the species, collapsed so the form stays
 * short on the phone. Without signs (species not visible, P-08) nothing is shown instead of an invented text.
 */
export function EtiolationSigns({ signs }: { signs: string | null }) {
  if (!signs) return null;
  return (
    <details className="text-sm">
      <DisclosureSummary className="rounded-md">{t("signs.summary")}</DisclosureSummary>
      <p>{t("signs.text", { signs })}</p>
    </details>
  );
}

/**
 * The bar of the measure form (US-QS-32, SG-SHEET-04): "Abbrechen" and "Sichern" in the top bar of its sheet (the word of
 * SG-SHEET-01 and SG-SHEET-04: one line in the pill at 360 px; the button's name stays "Messung sichern"), above the
 * keyboard (SG-FORM-02); "Abbrechen" is the close of the sheet, so unsaved input is asked about. The status while the photo is
 * stored is the bar's status line: it stands right under the bar, always in the DOM so a status that appears is announced, and
 * empty it takes no room (US-WAC-06).
 */
export function MeasureBar(props: {
  formId: string;
  saving: boolean;
  photoStatus: string | null;
  /** A chosen photo cannot wait on the device; the measurement alone can (US-QS-30). */
  withPhoto: boolean;
}) {
  return (
    <FormBar
      formId={props.formId}
      pending={props.saving}
      needsNetwork={props.withPhoto}
      networkReason={t("offlinePhoto")}
      status={props.photoStatus}
      confirmName={t("saveName")}
    >
      {t("save")}
    </FormBar>
  );
}
