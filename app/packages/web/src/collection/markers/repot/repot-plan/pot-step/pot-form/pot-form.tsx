import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { entityKey, SIGN_IN, useInvalidate, useRepeatKey, type ApiError } from "@/shared/data";
import { refusalText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { Field } from "@/shared/ui/field";
import { FormBar } from "@/shared/ui/form-bar";
import { Form, FormRoot, useFieldForm } from "@/shared/ui/form";
import { Input } from "@/shared/ui/input";
import { useUnsavedInput } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import type { PhotoAccess } from "@/shared/platform/browser/use-stored-photo";
import { ErrorNotice } from "../../../../../specimens/cards/parts/parts";
import { recordPot, REPOT_PLAN_KEY } from "../../../repot-api";
import table from "../../../repot.de.json";

const t = texts(table);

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

/** The form of the pot: "Topf sichern" in the bar of the sheet submits it by this id (SG-SHEET-04). */
const POT_FORM = "pot-form";

/**
 * The write of the pot form: through the operation of "Gerät erfassen" (P-03) with its repeat guard; a saved pot is read by the
 * plan again, so "Freie Töpfe" lists it where the keeper is, and the sheet closes. A refusal, and a missing sign-in, stay in the
 * form as text (P-10): nothing returns without saying why.
 */
function usePotWrite(access: PhotoAccess, specimenId: string, onSaved: () => void) {
  const [error, setError] = useState<ApiError | null>(null);
  const keys = useRepeatKey();
  const reload = useInvalidate(REPOT_PLAN_KEY(specimenId));
  const write = async (values: PotFields) => {
    const token = await access.token();
    if (!token) return setError(SIGN_IN);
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
      onSaved();
    }
  };
  return { error, write };
}

/**
 * The form of a new pot in its sheet (`?sheet=new-pot`, issue 1970, F-0199, US-QS-32): a name and the optional diameter. The
 * bar of the sheet holds "Abbrechen" and the confirming "Topf sichern" (SG-SHEET-04); the sheet decides where the focus
 * starts, the first field (SG-SHEET-07). Typed input asks before it is dropped (SG-FORM-06); a save empties the form.
 */
export function PotForm(props: { access: PhotoAccess; specimenId: string; onSaved: () => void }) {
  const form = useFieldForm<PotFields>({
    resolver: zodResolver(potSchema),
    defaultValues: { name: "", diameterCm: "" },
  });
  useUnsavedInput(form.formState.isDirty);
  const saved = () => {
    form.reset();
    props.onSaved();
  };
  const { error, write } = usePotWrite(props.access, props.specimenId, saved);
  return (
    <Form {...form}>
      <FormRoot
        id={POT_FORM}
        onSubmit={form.handleSubmit(write)}
        aria-label={t("potStep.formLabel")}
      >
        <Stack>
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
            formId={POT_FORM}
            confirmName={t("potStep.saveName")}
            pending={form.formState.isSubmitting}
            needsNetwork
          >
            {t("potStep.save")}
          </FormBar>
        </Stack>
      </FormRoot>
    </Form>
  );
}
