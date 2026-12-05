import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { EmptySection } from "@/shared/patterns/elements/empty-state/empty-section/empty-section";
import { entityKey, useInvalidate, useRepeatKey, type ApiError } from "@/shared/data";
import { refusalText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import { Field } from "@/shared/ui/field";
import { FormBar } from "@/shared/ui/form-bar";
import { Form, FormRoot, useFieldForm } from "@/shared/ui/form";
import { Input } from "@/shared/ui/input";
import type { PhotoAccess } from "@/shared/platform/browser/use-stored-photo";
import { ErrorNotice } from "../../../../specimens/cards/parts/parts";
import { recordPot, REPOT_PLAN_KEY } from "../../repot-api";
import table from "../../repot.de.json";

const t = texts(table);
const FORM_ID = "pot-step-form";

/** A size in centimetres from 1 to 300 with at most one decimal, typed with a comma or a point (the limits of the pot, DM-EQU-05). */
const SIZE_CM = /^\d{1,3}([.,]\d)?$/;
const isSizeCm = (v: string): boolean => {
  if (!SIZE_CM.test(v)) return false;
  const n = Number(v.replace(",", "."));
  return n >= 1 && n <= 300;
};

const potSchema = z.object({
  name: z.string().trim().min(1, t("potStep.nameMissing")),
  diameterCm: z
    .string()
    .refine((v) => v.trim() === "" || isSizeCm(v.trim()), t("potStep.sizeInvalid")),
});
type PotFields = z.input<typeof potSchema>;

/**
 * The write of the pot form: through the operation of "Gerät erfassen" (P-03) with its repeat guard; a saved pot is read by the
 * plan again, so "Freie Töpfe" lists it where the keeper is, and the form closes. A refusal is kept for the form (P-10).
 */
function usePotWrite(access: PhotoAccess, specimenId: string, onClose: () => void) {
  const [error, setError] = useState<ApiError | null>(null);
  const keys = useRepeatKey();
  const reload = useInvalidate(REPOT_PLAN_KEY(specimenId));
  const write = async (values: PotFields) => {
    const token = await access.token();
    if (!token) return;
    const name = values.name.trim();
    const diameter = values.diameterCm.trim();
    const input = {
      name,
      ...(diameter === "" ? {} : { diameterCm: Number(diameter.replace(",", ".")) }),
    };
    const r = await keys.run(
      (key) => recordPot(access.api, token, input, { key }),
      entityKey("equipment", "pot", name),
    );
    setError(r.ok ? null : r.error);
    if (r.ok) {
      reload();
      onClose();
    }
  };
  return { error, write };
}

/** The form of a new pot, a step of this plant (issue 1970, F-0199): a name and the optional diameter. */
function PotForm(props: { access: PhotoAccess; specimenId: string; onClose: () => void }) {
  const { access, specimenId, onClose } = props;
  const form = useFieldForm<PotFields>({
    resolver: zodResolver(potSchema),
    defaultValues: { name: "", diameterCm: "" },
  });
  const { error, write } = usePotWrite(access, specimenId, onClose);
  return (
    <Form {...form}>
      <FormRoot id={FORM_ID} onSubmit={form.handleSubmit(write)} className="grid max-w-xl gap-3">
        <Field control={form.control} name="name" label={t("potStep.name")}>
          {(field) => <Input {...field} autoComplete="off" />}
        </Field>
        <Field
          control={form.control}
          name="diameterCm"
          label={t("potStep.diameter")}
          optional
          suffix="cm"
        >
          {(field) => <Input {...field} inputMode="decimal" autoComplete="off" />}
        </Field>
        {error ? (
          <ErrorNotice>
            <p>{refusalText(error)}</p>
          </ErrorNotice>
        ) : null}
        <FormBar
          formId={FORM_ID}
          pending={form.formState.isSubmitting}
          needsNetwork
          onCancel={onClose}
        >
          {t("potStep.save")}
        </FormBar>
      </FormRoot>
    </Form>
  );
}

/**
 * The empty place of "Freie Töpfe" (issue 1970, F-0199, SG-STATE-01): one line and the tinted action "Topf erfassen", which opens
 * the pot form right here, so the keeper never leaves the plant and "Umtopfen" shows the saved pot (P-09).
 */
export function NoFreePot(props: { access: PhotoAccess; specimenId: string }) {
  const [open, setOpen] = useState(false);
  if (open)
    return (
      <PotForm access={props.access} specimenId={props.specimenId} onClose={() => setOpen(false)} />
    );
  return (
    <EmptySection
      text={t("free.none")}
      action={{ label: t("free.add"), onClick: () => setOpen(true) }}
    />
  );
}
