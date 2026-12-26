import { entityKey, useRepeatKey } from "@/shared/data";
import { useCallback, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { type Control } from "react-hook-form";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  FormRoot,
  useFieldForm,
} from "@/shared/ui/form";
import { DateField } from "@/shared/ui/input.date-field";
import type { ApiError } from "../../../../shared/data";
import { PlantTask, ErrorNotice } from "../../../specimens/cards/parts/parts";
import { FormBar } from "@/shared/ui/form-bar";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { useUnsavedInput } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { useEdited, useRefusal } from "../../../specimens/model/refusal";
import {
  catchDateSchema,
  type CatchDateFields,
  type CreateFields,
} from "../../../specimens/model/schemas";
import { correctCatchDate } from "../../../specimens/model/specimens-api";
import { UNKNOWN, dateText } from "../../../specimens/model/text";
import { SIGN_IN, type Token } from "../../../specimens/hooks/use-collection";
import { texts } from "@/shared/lib/text-rules/texts";
import type { Say } from "@/shared/platform/announcer/use-say";
import { useToday } from "../use-today";
import table from "./catch-date-field.de.json";

const tx = texts(table);

/** The id of the form; the bar of its sheet submits it through the `form` attribute (SG-SHEET-04). */
const FORM_ID = "catch-date-form";

/** True when the server refused the catch date itself (field `catchDate`). */
export const refusesCatchDate = (error: ApiError | null): boolean =>
  error?.details?.some((d) => d.field === "catchDate") ?? false;

/**
 * The catch date of the new specimen (FR-BES-04): preset to the keeper's local today, never later than today. An
 * earlier date is allowed for a plant the keeper already owned. A refusal marks the field (`aria-invalid`), points
 * at the error text (`aria-describedby`) and takes the focus (see `useRefusal`).
 */
export function CatchDateField(props: { control: Control<CreateFields>; today: string }) {
  return (
    <FormField
      control={props.control}
      name="catchDate"
      render={({ field }) => (
        <FormItem>
          <FormLabel>{tx("label")}</FormLabel>
          <FormControl>
            <DateField {...field} max={props.today} />
          </FormControl>
          <FormDescription>{tx("newHint")}</FormDescription>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}

/** The specimen whose catch date is being corrected (US-BES-11). */
export type CatchDateTarget = {
  id: string;
  name: string;
  caughtAt: string | null;
  speciesLatinName?: string | null;
};

/**
 * State and action for correcting the catch date (US-BES-11). After success the page reloads (`after`) and the message
 * names the specimen and the new date (P-09); a refusal stays in the form (P-10).
 */
export function useCatchDate(api: string, token: Token, after: () => void, say: Say) {
  const [open, setOpen] = useState<CatchDateTarget | null>(null);
  const keys = useRepeatKey();

  const send = useCallback(
    async (catchDate: string): Promise<ApiError | null> => {
      const t = await token();
      if (!t || !open) return SIGN_IN;
      const r = await keys.run(
        (key) => correctCatchDate(api, t, { id: open.id, catchDate }, { key }),
        entityKey("specimen", open.id, `catch-date:${catchDate}`),
      );
      if (!r.ok) return r.error;
      const date = r.value.caughtAt ? dateText(r.value.caughtAt) : UNKNOWN;
      say(tx("corrected", { name: open.name, date }));
      setOpen(null);
      after();
      return null;
    },
    [api, token, open, after, say, keys],
  );

  return { open, send, setOpen };
}

const catchDateFields = (error: ApiError): "catchDate"[] =>
  refusesCatchDate(error) ? ["catchDate"] : [];

/** The date field of the correction (US-BES-11): a calendar date, at most the keeper's local today. */
function CorrectedDateField(props: { control: Control<CatchDateFields>; today: string }) {
  return (
    <FormField
      control={props.control}
      name="catchDate"
      render={({ field }) => (
        <FormItem>
          <FormLabel>{tx("label")}</FormLabel>
          <FormControl>
            <DateField {...field} max={props.today} />
          </FormControl>
          <FormDescription>{tx("correctHint")}</FormDescription>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}

/**
 * Correct the catch date of an existing specimen (US-BES-11): preset to the stored date (or today if it is unknown),
 * never later than the keeper's local today. Only the catch date changes; the species view derives its date from it.
 */
export function CatchDateForm(props: {
  state: Pick<ReturnType<typeof useCatchDate>, "send" | "setOpen"> & { open: CatchDateTarget };
  /** The question "Eingabe verwerfen?" is up (SG-FORM-06). */
  asking?: boolean;
}) {
  const { open, send, setOpen } = props.state;
  const today = useToday();
  const [error, setError] = useState<ApiError | null>(null);
  const form = useFieldForm<CatchDateFields>({
    resolver: zodResolver(catchDateSchema),
    defaultValues: { catchDate: open.caughtAt ?? today },
  });
  useUnsavedInput(form.formState.isDirty);
  const alertText = useRefusal(error, form.setError, catchDateFields);
  useEdited(
    form,
    useCallback(() => setError(null), []),
  );
  const submit = form.handleSubmit(async (values) => setError(await send(values.catchDate)));
  return (
    <PlantTask
      title={tx("title")}
      name={open.name}
      scientific={open.speciesLatinName}
      quiet={tx("quiet", { date: open.caughtAt ? dateText(open.caughtAt) : UNKNOWN })}
      onClose={() => setOpen(null)}
      asking={props.asking}
      editsStored
    >
      <Form {...form}>
        <FormRoot id={FORM_ID} onSubmit={submit} aria-label={tx("form")}>
          <Stack>
            <CorrectedDateField control={form.control} today={today} />
            {alertText !== null && (
              <ErrorNotice>
                <p>{alertText}</p>
              </ErrorNotice>
            )}
            <FormBar
              formId={FORM_ID}
              confirmName={tx("submitName")}
              pending={form.formState.isSubmitting}
              needsNetwork
            >
              {tx("submit")}
            </FormBar>
          </Stack>
        </FormRoot>
      </Form>
    </PlantTask>
  );
}
