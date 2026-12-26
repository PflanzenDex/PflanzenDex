import { useEffect } from "react";
import type { Control, UseFormReturn } from "react-hook-form";
import { texts } from "@/shared/lib/text-rules/texts";
import { Field } from "@/shared/ui/field";
import { Select } from "@/shared/ui/select";
import type { RepotFields } from "../../../../specimens/model/schemas";
import { potCurrentItemText, potItemText } from "../../repot-plan/pot-text";
import type { RepotPlanView } from "../../repot-api";
import table from "../../repot.de.json";

const t = texts(table);

/**
 * Whether the form offers the pot choice: a plant, the equipment on and the repot planner on, and a pot to choose (the
 * recorded one or a free one). Otherwise no pot is named and the plant leaves its pot (US-BES-19, DM-EQU-06).
 */
export const potChoiceOf = (planted: boolean, plan: RepotPlanView | null): boolean =>
  planted &&
  plan !== null &&
  !plan.hidden &&
  !plan.equipmentOff &&
  (plan.freePots.length > 0 || plan.currentPot !== null);

/**
 * The pot the select starts on (SG-FORM-04): the recorded pot, whose choice changes nothing. A plant with no recorded pot starts
 * on "Kein erfasster Topf" even when exactly one pot is free: the free pots are the account's, nothing in the plan says that one
 * fits this plant, and the choice places the plant in it (DM-EQU-06), so it is never made silently (RC-19).
 */
export const defaultPot = (plan: RepotPlanView | null): string => plan?.currentPot?.id ?? "";

/**
 * The plan is read again (a refused pot, a late answer): an untouched select follows the pot the plan now says; a choice of the
 * keeper stays (US-QS-32, no stale default).
 */
export function useFollowPlanPot(
  form: UseFormReturn<RepotFields>,
  plan: RepotPlanView | null,
): void {
  const start = defaultPot(plan);
  useEffect(() => {
    if (!form.getFieldState("potId").isDirty) form.resetField("potId", { defaultValue: start });
  }, [form, start]);
}

/** "In welchen Topf?": the recorded pot first (preselected, placing into it changes nothing), then the free pots, then none. */
export function PotField(props: { control: Control<RepotFields>; plan: RepotPlanView }) {
  const { currentPot, freePots } = props.plan;
  return (
    <Field control={props.control} name="potId" label={t("pot.label")} description={t("pot.hint")}>
      {(field) => (
        <Select {...field}>
          {currentPot ? (
            <option value={currentPot.id}>{potCurrentItemText(currentPot)}</option>
          ) : null}
          {freePots.map((pot) => (
            <option key={pot.id} value={pot.id}>
              {potItemText(pot)}
            </option>
          ))}
          <option value="">{t("pot.none")}</option>
        </Select>
      )}
    </Field>
  );
}
