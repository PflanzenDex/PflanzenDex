import type { Control } from "react-hook-form";
import { FormMoreFields } from "@/shared/ui/form.more-fields";
import { Columns } from "@/shared/patterns/layout/columns/columns";
import { texts } from "@/shared/lib/text-rules/texts";
import { AreaField, TextField } from "../field-controls/field-controls";
import { LightStepFields } from "../required-fields/required-fields";
import { FIELD_LABELS } from "../../shared/proposal-fields";
import type { ProposalFields } from "../../shared/schemas";
import table from "./more-details.de.json";

const ui = texts(table);

const TEXTS: [name: keyof ProposalFields, help?: string][] = [
  ["germanName"],
  ["englishName"],
  ["familyGerman"],
  ["familyLatin"],
  ["locationHint", ui("locationHint.hint")],
  ["wateringHint", ui("oneSentence.hint")],
  ["substrate", ui("oneSentence.hint")],
  ["pruning", ui("oneSentence.hint")],
  ["growthHacks", ui("oneSentence.hint")],
  ["source", ui("source.hint")],
];

/** Every optional field of step 2: the light demand and the details. A value or a refusal in one opens "Mehr Angaben". */
const OPTIONAL: readonly (keyof ProposalFields)[] = [
  ...TEXTS.map(([name]) => name),
  "difficulty",
  "standardLevel",
  "lightDemandLux",
  "softLeaf",
  "dormancyFrom",
  "dormancyUntil",
  "synonyms",
  "botanicalStory",
];

function DetailFields({ control }: { control: Control<ProposalFields> }) {
  return (
    <>
      {TEXTS.map(([name, help]) => (
        <TextField
          key={name}
          control={control}
          name={name}
          label={FIELD_LABELS[name]}
          optional
          maxLength={200}
          autoComplete="off"
          {...(help ? { help } : {})}
        />
      ))}
      <TextField
        control={control}
        name="dormancyFrom"
        label={FIELD_LABELS.dormancyFrom}
        optional
        inputMode="numeric"
        placeholder="11-15"
        help={ui("dormancyFrom.hint")}
      />
      <TextField
        control={control}
        name="dormancyUntil"
        label={FIELD_LABELS.dormancyUntil}
        optional
        inputMode="numeric"
        placeholder="02-28"
        help={ui("dormancyUntil.hint")}
      />
      <AreaField
        control={control}
        name="synonyms"
        label={FIELD_LABELS.synonyms}
        help={ui("synonyms.hint")}
        optional
        wide
        rows={2}
      />
      <AreaField
        control={control}
        name="botanicalStory"
        label={FIELD_LABELS.botanicalStory}
        optional
        wide
        rows={3}
        maxLength={1000}
      />
    </>
  );
}

/**
 * The optional part of step 2 (US-QS-21, US-QS-24): the light demand and the details behind "Mehr Angaben". What is left
 * out later means "unknown", nothing is invented (P-08); a refused field opens the group, so the focus can reach it (P-10).
 */
export function MoreDetails({ control }: { control: Control<ProposalFields> }) {
  return (
    <FormMoreFields control={control} names={OPTIONAL} className="@md:col-span-2">
      <Columns kind="fields">
        <LightStepFields control={control} />
        <DetailFields control={control} />
      </Columns>
    </FormMoreFields>
  );
}
