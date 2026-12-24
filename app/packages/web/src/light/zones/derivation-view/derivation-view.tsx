import { useState } from "react";
import type { Control } from "react-hook-form";
import { Button } from "@/shared/ui/button";
import { Checkbox } from "@/shared/ui/checkbox";
import { texts } from "@/shared/lib/text-rules/texts";
import { Form, FormControl, FormField, FormItem, FormRoot } from "@/shared/ui/form";
import { FormNotices } from "@/shared/patterns/elements/form-notices/form-notices";
import { Columns } from "@/shared/patterns/layout/columns/columns";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import type { DerivationRequest, Derivation, Response } from "../../shared/light-api/light-api";
import { SelectField, useSaveForm } from "../../shared/ui/form/form";
import { TextField } from "@/shared/ui/input";
import {
  DERIVATION_REFUSABLE,
  LUX_LIMITS,
  derivationSchema,
  toDerivationRequest,
  type DerivationFields,
} from "../../shared/schemas";
import { derivationText } from "../../shared/texts";
import table from "../../light.de.json";

const ui = texts(table);

function SoftLeaf({ control }: { control: Control<DerivationFields> }) {
  return (
    <FormField
      control={control}
      name="softLeaf"
      render={({ field }) => (
        <FormItem>
          <FormControl>
            <Checkbox
              name={field.name}
              ref={field.ref}
              onBlur={field.onBlur}
              checked={field.value}
              onChange={(e) => field.onChange(e.target.checked)}
            >
              {ui("derive.softLeaf")}
            </Checkbox>
          </FormControl>
        </FormItem>
      )}
    />
  );
}

/** The lux need and the standard level, side by side where the box is wide enough. */
function DerivationInputs({ control }: { control: Control<DerivationFields> }) {
  return (
    <Columns kind="fields">
      <TextField
        control={control}
        name="lightDemandLux"
        label={ui("derive.lux")}
        suffix={ui("zone.luxUnit")}
        type="number"
        inputMode="numeric"
        min={LUX_LIMITS[0]}
        max={LUX_LIMITS[1]}
        step={1}
      />
      <SelectField control={control} name="standardLevel" label={ui("derive.level")}>
        <option value="2">{ui("derive.zone", { level: 2 })}</option>
        <option value="3">{ui("derive.zone", { level: 3 })}</option>
        <option value="4">{ui("derive.zone", { level: 4 })}</option>
      </SelectField>
    </Columns>
  );
}

export type Derive = (a: DerivationRequest) => Promise<Response<Derivation>>;

/** US-LIC-01: shows which zone of your account a species is assigned to according to its lux need. */
export function DerivationForm({ onDerive }: { onDerive: Derive }) {
  const [response, setResponse] = useState<Response<Derivation> | null>(null);
  const sent = useSaveForm<DerivationFields>({
    schema: derivationSchema,
    defaults: { lightDemandLux: "", standardLevel: "2", softLeaf: false },
    save: async (f) => {
      const r = await onDerive(toDerivationRequest(f));
      setResponse(r);
      return r.ok ? null : r.error;
    },
    refusable: DERIVATION_REFUSABLE,
    clear: false,
  });
  const { control } = sent.form;
  const text = response?.ok ? derivationText(response.value) : null;
  return (
    <Form {...sent.form}>
      <FormRoot className="min-w-0" onSubmit={sent.send} aria-label={ui("derive.form")}>
        <Stack>
          <DerivationInputs control={control} />
          <SoftLeaf control={control} />
          <FormNotices
            message={null}
            alertText={sent.alertText}
            alertRef={sent.alertRef}
            onDismiss={sent.dismiss}
          />
          {text && (
            <div role="status" className="break-words rounded-lg border border-border p-3">
              <TextPair>
                <p>
                  <strong>{text.title}</strong>
                </p>
                <p>{text.reason}</p>
              </TextPair>
            </div>
          )}
          <div>
            <Button type="submit" disabled={sent.running}>
              {ui("derive.form")}
            </Button>
          </div>
        </Stack>
      </FormRoot>
    </Form>
  );
}
