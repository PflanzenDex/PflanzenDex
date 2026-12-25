import type { RefObject } from "react";
import { Button } from "@/shared/ui/button";
import { FormBar } from "@/shared/ui/form-bar";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { refusalText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import type { ApiError } from "../../../shared/data";
import { namedSpecies, nameInText, writtenName } from "@/shared/species-name/species-name";
import table from "./step-parts.de.json";

const t = texts(table);

/**
 * The visibility line (one neutral line, US-QS-21, F-0246: a plain fact is not a warning) and the step counter.
 */
export function StepNotice({ step }: { step: 1 | 2 }) {
  return (
    <>
      <p className="text-sm text-muted-foreground">{t("visible")}</p>
      <p className="text-sm text-muted-foreground">{t(step === 1 ? "step.one" : "step.two")}</p>
    </>
  );
}

/** The label of the way to the species that exists: German name first, the scientific one in italics (SG-TYPE-08). */
function existingText(species: { latinName: string; germanName: string | null }) {
  const named = namedSpecies(species.latinName, species.germanName);
  const name = named ? writtenName(named) : species.latinName;
  return nameInText(t("existing", { name }), named);
}

/** What a refusal without a field of its own says, and the way to the species that already exists (P-10). */
export function RefusalNotice(props: {
  error: ApiError | null;
  namesField: boolean;
  alertRef: RefObject<HTMLDivElement | null>;
  existing: { id: string; latinName: string; germanName: string | null } | null;
  onExisting: (id: string) => void;
}) {
  const { error, existing } = props;
  return (
    <>
      {error && !props.namesField && (
        <Banner
          variant="error"
          tabIndex={-1}
          ref={props.alertRef}
          className="@md:col-span-2"
          {...(error.dismiss ? { onDismiss: error.dismiss } : {})}
        >
          {refusalText(error)}
        </Banner>
      )}
      {existing && (
        <div className="@md:col-span-2">
          <Button type="button" variant="secondary" onClick={() => props.onExisting(existing.id)}>
            {existingText(existing)}
          </Button>
        </div>
      )}
    </>
  );
}

/**
 * The actions of each step (US-QS-15, US-QS-21, SG-SHEET-04): "Abbrechen" leads, "Weiter" on step 1 and "Vorschlag sichern"
 * on step 2 trail. They stand last in the form, in the bar of a phone sheet or, from md, as a row after the last field. On
 * step 2 "Zurück" goes back to step 1; it is a plain button under the fields, not part of the bar, and nothing is sticky.
 */
export function StepActions(props: {
  step: 1 | 2;
  formId: string;
  pending: boolean;
  onNext: () => void;
  onBack: () => void;
}) {
  // `@md:col-span-2`: the bar is a row of the dialog and spans both columns of the form.
  if (props.step === 1)
    return (
      <FormBar onConfirm={props.onNext} className="@md:col-span-2">
        {t("next")}
      </FormBar>
    );
  return (
    <>
      <div className="@md:col-span-2">
        <Button type="button" variant="plain" onClick={props.onBack}>
          {t("back")}
        </Button>
      </div>
      <FormBar
        formId={props.formId}
        pending={props.pending}
        pendingText={t("sending")}
        confirmName={t("sendName")}
        needsNetwork
        className="@md:col-span-2"
      >
        {t("send")}
      </FormBar>
    </>
  );
}
