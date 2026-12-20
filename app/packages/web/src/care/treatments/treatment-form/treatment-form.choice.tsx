import type { ControllerRenderProps } from "react-hook-form";
import { Checkbox } from "@/shared/ui/checkbox";
import { FieldLegend, FieldSet } from "@/shared/ui/field.set";
import { FormMessage, useFormField } from "@/shared/ui/form";
import { texts } from "@/shared/lib/text-rules/texts";
import type { TreatmentFields } from "../../shared/schemas";
import type { TreatableSpecimen } from "../../shared/api/treatments-api";
import table from "./treatment-form.de.json";

const ui = texts(table);

export type FocusRef = React.MutableRefObject<HTMLInputElement | null> | undefined;

/** The checkboxes of the specimens as one group: the first takes the focus when none is chosen, the message names the group. */
export function Choice(props: {
  specimens: readonly TreatableSpecimen[];
  field: ControllerRenderProps<TreatmentFields, "specimenIds">;
  focusRef: FocusRef;
}) {
  const { error, messageId } = useFormField();
  const { field } = props;
  const toggle = (id: string) =>
    field.onChange(
      field.value.includes(id) ? field.value.filter((x) => x !== id) : [...field.value, id],
    );
  return (
    <FieldSet
      aria-describedby={error ? messageId : undefined}
      className="gap-0 rounded-lg border-2 border-border px-3 pb-2 pt-1"
    >
      <FieldLegend className="mb-0 px-1 font-semibold">{ui("plantsLegend")}</FieldLegend>
      {props.specimens.map((z, i) => (
        <Checkbox
          key={z.id}
          name={field.name}
          ref={(el) => {
            if (i !== 0) return;
            field.ref(el);
            if (props.focusRef) props.focusRef.current = el;
          }}
          onBlur={field.onBlur}
          invalid={Boolean(error)}
          aria-describedby={error ? messageId : undefined}
          checked={field.value.includes(z.id)}
          onChange={() => toggle(z.id)}
        >
          {z.name}
        </Checkbox>
      ))}
      <FormMessage />
    </FieldSet>
  );
}
