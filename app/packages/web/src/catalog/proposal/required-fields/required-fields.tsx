import type { Control } from "react-hook-form";
import { texts } from "@/shared/lib/text-rules/texts";
import { Columns } from "@/shared/patterns/layout/columns/columns";
import { AreaField, ChoiceField, TextField } from "../field-controls/field-controls";
import type { ProposalFields } from "../../shared/schemas";
import { FIELD_LABELS } from "../../shared/proposal-fields";
import { DIFFICULTY, GROWTH } from "../../shared/text";
import table from "./required-fields.de.json";

const t = texts(table);

const LEVELS = [2, 3, 4].map((s): [string, string] => [String(s), t("zone", { level: s })]);

function LightFields({ control }: { control: Control<ProposalFields> }) {
  return (
    <>
      <div className="@md:col-span-2">
        <Columns kind="pair">
          <ChoiceField
            control={control}
            name="difficulty"
            label={FIELD_LABELS.difficulty}
            optional
            emptyLabel={t("unknown")}
            options={Object.entries(DIFFICULTY)}
          />
          <ChoiceField
            control={control}
            name="standardLevel"
            label={FIELD_LABELS.standardLevel}
            optional
            emptyLabel={t("unknown")}
            options={LEVELS}
          />
        </Columns>
      </div>
      <TextField
        control={control}
        name="lightDemandLux"
        label={FIELD_LABELS.lightDemandLux}
        optional
        suffix={t("lux")}
        help={t("lightDemandLux.hint")}
        type="number"
        inputMode="numeric"
        min={1}
        max={200000}
        step={1}
      />
      <ChoiceField
        control={control}
        name="softLeaf"
        label={FIELD_LABELS.softLeaf}
        optional
        emptyLabel={t("unknown")}
        options={[
          ["no", t("no")],
          ["yes", t("yes")],
        ]}
        help={t("softLeaf.hint")}
      />
    </>
  );
}

/** Step 1 of the proposal (US-QS-21): the name and the growth measure, the first required fields (FR-BES-05). */
export function NameStepFields({ control }: { control: Control<ProposalFields> }) {
  return (
    <>
      <TextField
        control={control}
        name="latinName"
        label={FIELD_LABELS.latinName}
        required
        wide
        maxLength={120}
        autoComplete="off"
        placeholder={t("latinName.placeholder")}
        help={t("latinName.hint")}
      />
      <ChoiceField
        control={control}
        name="growthMeasure"
        label={FIELD_LABELS.growthMeasure}
        required
        options={Object.entries(GROWTH)}
      />
    </>
  );
}

/** Step 2 of the proposal (US-QS-21): the two required texts that describe the species (FR-BES-05). */
export function TextStepFields({ control }: { control: Control<ProposalFields> }) {
  return (
    <>
      <AreaField
        control={control}
        name="etiolationSigns"
        label={FIELD_LABELS.etiolationSigns}
        required
        wide
        help={t("etiolationSigns.hint")}
        rows={2}
        maxLength={1000}
      />
      <AreaField
        control={control}
        name="successCriteria"
        label={FIELD_LABELS.successCriteria}
        required
        wide
        help={t("successCriteria.hint")}
        rows={2}
        maxLength={1000}
      />
    </>
  );
}

/** The fields of step 1; a refusal of one of them leads back to that step. */
export const REQUIRED_STEP: readonly (keyof ProposalFields)[] = ["latinName", "growthMeasure"];

/**
 * Step 2 of the proposal, after the two texts: what is known about the light (difficulty, default level and lux need
 * are optional: without a source they stay unknown, P-08, issue 1003); everything else is in "More details".
 */
export function LightStepFields({ control }: { control: Control<ProposalFields> }) {
  return <LightFields control={control} />;
}
