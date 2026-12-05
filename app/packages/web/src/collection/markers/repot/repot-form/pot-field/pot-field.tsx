import type { Control } from "react-hook-form";
import { texts } from "@/shared/lib/text-rules/texts";
import { Field } from "@/shared/ui/field";
import { Select } from "@/shared/ui/select";
import type { RepotFields } from "../../../../specimens/model/schemas";
import { potCurrentItemText, potItemText } from "../../repot-plan/pot-text";
import type { RepotPlanView } from "../../repot-api";
import table from "../../repot.de.json";

const t = texts(table);

/**
 * The pot the select starts on (SG-FORM-04, RC-19): the recorded pot, else the one free pot when there is exactly one, so the
 * single fitting pot is not a choice to make; with several free pots the keeper chooses.
 */
export const defaultPot = (plan: RepotPlanView | null): string =>
  plan?.currentPot?.id ?? (plan?.freePots.length === 1 ? (plan.freePots[0]?.id ?? "") : "");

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
