import { useCallback, useEffect, useId, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { TRADE_NAME_MAX } from "@pflanzendex/core";
import { FormBar } from "@/shared/ui/form-bar";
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
import { useServerRefusal } from "@/shared/ui/form.server-refusal";
import { TextField } from "@/shared/ui/input";
import { Textarea } from "@/shared/ui/textarea";
import {
  LayerSheet,
  useLayer,
  useUnsavedInput,
} from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { useSay } from "@/shared/platform/announcer/use-say";
import { texts } from "@/shared/lib/text-rules/texts";
import type { ApiError } from "../../../shared/data";
import type { TradeNameInput } from "./trade-name-api";
import { useProposeTradeName } from "./use-trade-names";
import table from "./trade-name.de.json";

const t = texts(table);

/** The layer with the form of a trade-name proposal (`?sheet=trade-name`, US-VAR-01, US-QS-21). */
export const TRADE_NAME_LAYER = "trade-name";

/** The limit of the reason of a correction (core and the database check use the same). */
const REASON_LIMIT = 500;

const schema = z.object({
  value: z
    .string()
    .trim()
    .min(1, t("name.required"))
    .max(TRADE_NAME_MAX)
    .regex(/[\p{L}\p{N}]/u, t("name.letters")),
  reason: z.string().trim().min(1, t("reason.required")).max(REASON_LIMIT),
});

const FIELDS = ["value", "reason"] as const;
const fieldsOf = (error: ApiError) =>
  FIELDS.filter((field) => error.details?.some((d) => d.field === field));

type Send = (input: TradeNameInput, clear: () => void) => Promise<ApiError | null>;

/** The form and what it does with a refusal of the server: the named field is marked, else the alert says why (P-10). */
function useTradeNameForm(send: Send, onSent: () => void) {
  const [error, setError] = useState<ApiError | null>(null);
  const form = useFieldForm<TradeNameInput>({
    resolver: zodResolver(schema),
    defaultValues: { value: "", reason: "" },
  });
  const refusal = useServerRefusal(error, form.setError, fieldsOf);
  // Editing takes an outdated alert away.
  const { watch } = form;
  useEffect(() => {
    const subscription = watch(() => setError(null));
    return () => subscription.unsubscribe();
  }, [watch]);
  // Typed input that is not saved asks before the layer leaves it (US-QS-32, SG-FORM-06).
  useUnsavedInput(form.formState.isDirty);
  const clear = useCallback(() => setError(null), []);
  const submit = form.handleSubmit(async (values) => {
    clear();
    const refused = await send(values, clear);
    setError(refused);
    if (refused === null) onSent();
  });
  return { form, submit, error, ...refusal };
}

function TradeNameForm(props: { send: Send; onSent: () => void }) {
  const formId = useId();
  const { form, submit, error, alertText, alertRef } = useTradeNameForm(props.send, props.onSent);
  return (
    <Form {...form}>
      <FormRoot id={formId} onSubmit={submit} aria-label={t("form.label")}>
        <Stack>
          <TextField
            control={form.control}
            name="value"
            label={t("name")}
            maxLength={TRADE_NAME_MAX}
          />
          <FormField
            control={form.control}
            name="reason"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("reason")}</FormLabel>
                <FormControl>
                  <Textarea {...field} maxLength={REASON_LIMIT} />
                </FormControl>
                <FormDescription>{t("reason.help")}</FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
          {alertText !== null && (
            <Banner variant="error" ref={alertRef} tabIndex={-1} onDismiss={error?.dismiss}>
              {alertText}
            </Banner>
          )}
          <FormBar
            formId={formId}
            needsNetwork
            pending={form.formState.isSubmitting}
            confirmName={t("submitName")}
          >
            {t("submit")}
          </FormBar>
        </Stack>
      </FormRoot>
    </Form>
  );
}

/**
 * The layer "Neuer Name" of an approved cultivar entry (US-VAR-01), opened by "Handelsnamen vorschlagen". A sent
 * proposal closes it and is said aloud; the entry keeps its names until a reviewer approves.
 */
export function TradeNameLayer(props: {
  api: string;
  token: () => Promise<string | undefined>;
  speciesId: string;
}) {
  const { closeLayer } = useLayer(TRADE_NAME_LAYER);
  const send = useProposeTradeName(props.api, props.token, props.speciesId);
  const say = useSay();
  return (
    <LayerSheet id={TRADE_NAME_LAYER} title={t("layer")}>
      <TradeNameForm
        send={send}
        onSent={() => {
          closeLayer();
          say(t("sent"));
        }}
      />
    </LayerSheet>
  );
}
