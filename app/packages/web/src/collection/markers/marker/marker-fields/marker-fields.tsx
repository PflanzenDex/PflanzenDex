import type { ReactNode } from "react";
import { useWatch, type Control, type FieldValues, type Path } from "react-hook-form";
import { specimenName } from "@pflanzendex/core";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { namedSpecies, nameInText, type NamedSpecies } from "@/shared/species-name/species-name";
import { Field } from "@/shared/ui/field";
import { Input } from "@/shared/ui/input";
import { Quiet } from "../../../specimens/cards/parts/parts";
import type { CreateFields } from "../../../specimens/model/schemas";
import type { Sibling } from "../marker-rule";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./marker-fields.de.json";

const ui = texts(table);

/** One labelled marker field of a form; the message of a refused marker is linked to it (DS-38). */
export function MarkerInput<T extends FieldValues>(props: {
  control: Control<T>;
  name: Path<T>;
  label: ReactNode;
  required?: boolean;
  description?: string;
  example?: string;
  /** The whole placeholder; without it the example stands after "zum Beispiel" (the markers of the other plants). */
  placeholder?: string;
}) {
  return (
    <Field
      control={props.control}
      name={props.name}
      label={props.label}
      description={props.description}
    >
      {(field) => (
        <Input
          {...field}
          value={String(field.value ?? "")}
          required={props.required ?? false}
          maxLength={40}
          autoComplete="off"
          placeholder={props.placeholder ?? ui("example", { example: props.example ?? "rot" })}
        />
      )}
    </Field>
  );
}

/** "Bogenhanf" with the marker the keeper typed, as it will be named (DM-BES-03). */
function Answer(props: {
  control: Control<CreateFields>;
  sibling: Sibling;
  speciesName: string;
  species: NamedSpecies | undefined;
}) {
  const answers = useWatch({ control: props.control, name: "answers" });
  const answer = (answers[props.sibling.id] ?? "").trim();
  if (!answer) return null;
  return (
    <Quiet live>
      {nameInText(
        ui("answered", {
          name: props.sibling.name,
          named: specimenName(props.speciesName, answer),
        }),
        props.species,
      )}
    </Quiet>
  );
}

/**
 * Marker of the new specimen plus the markers still missing at existing ones (US-BES-03). The field starts empty and shows
 * the example "z. B. Klammer oder rot" with one hint, whether the marker is required or not (Q-120, US-QS-32).
 */
export function MarkerFields(props: {
  control: Control<CreateFields>;
  speciesName: string;
  scientific?: string | undefined;
  required: boolean;
  missing: readonly Sibling[];
}) {
  // A name that is the scientific name stands in italics wherever the fields write it (SG-TYPE-06).
  const species = namedSpecies(props.scientific, props.speciesName);
  return (
    <>
      <MarkerInput
        control={props.control}
        name="marker"
        label={props.required ? ui("label") : ui("optional")}
        required={props.required}
        description={ui("hint")}
        placeholder={ui("placeholder")}
      />
      {props.missing.length > 0 && <Quiet>{ui("missingLead")}</Quiet>}
      {props.missing.map((s) => (
        <TextPair key={s.id}>
          <MarkerInput
            control={props.control}
            name={`answers.${s.id}`}
            label={nameInText(ui("missingLabel", { name: s.name }), species)}
            required
            example="blau"
          />
          <Answer
            control={props.control}
            sibling={s}
            speciesName={props.speciesName}
            species={species}
          />
        </TextPair>
      ))}
    </>
  );
}
