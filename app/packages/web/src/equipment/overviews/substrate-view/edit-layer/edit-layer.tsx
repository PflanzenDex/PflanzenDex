import { useId } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { EQUIPMENT_LIMITS } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import { FormNotices } from "@/shared/patterns/elements/form-notices/form-notices";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import {
  LayerSheet,
  useLayer,
  useUnsavedInput,
} from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { Form, FormRoot, useFieldForm } from "@/shared/ui/form";
import { FormBar } from "@/shared/ui/form-bar";
import { FormMoreFields } from "@/shared/ui/form.more-fields";
import { useServerRefusal } from "@/shared/ui/form.server-refusal";
import { useBufferedInput, type ApiError, type SaveTap } from "../../../../shared/data";
import { OPTIONAL_FIELDS, OptionalFields, TextField } from "../../../equipment-form/fields/fields";
import { equipmentSchema, type EquipmentFields } from "../../../schemas";
import type { StockDetails, StockEntry } from "../substrate-api";
import table from "../substrate-view.de.json";
import { fieldsOfEntry, fieldsOfStockRefusal, toStockDetails } from "./stock-fields";

const t = texts(table);

/** The sheet of "Bearbeiten" of a stock entry (`?sheet=component-<id>`). */
export const stockLayerId = (id: string): string => `component-${id}`;

interface FormProps {
  entry: StockEntry;
  saving: boolean;
  error: ApiError | null;
  /** Resolves true when the details were saved. `tap` goes to the write (US-QS-10). */
  onSend: (details: StockDetails, tap: SaveTap) => Promise<boolean>;
}

/** Saving the form; typed input that is not saved asks before the layer closes (US-QS-32). */
function useStockForm(props: FormProps) {
  const form = useFieldForm<EquipmentFields>({
    resolver: zodResolver(equipmentSchema),
    defaultValues: fieldsOfEntry(props.entry),
  });
  const refusal = useServerRefusal(props.error, form.setError, fieldsOfStockRefusal);
  const sent = useBufferedInput(JSON.stringify(form.watch()));
  useUnsavedInput(form.formState.isDirty && !sent.buffered);
  const submit = form.handleSubmit(async (values) => {
    const tap = sent.tap();
    const details = toStockDetails(values, props.entry.componentName);
    if (!(await props.onSend(details, tap)) || !tap.stays()) return;
    form.reset(values);
    sent.onBuffered(false);
  });
  const pending = props.saving || form.formState.isSubmitting;
  return { form, refusal, submit, pending };
}

/** The keeper's name and the details of the entry: the fields and limits of a piece of equipment (DM-EQU-01, P-08). */
function StockForm(props: FormProps) {
  const formId = useId();
  const { form, refusal, submit, pending } = useStockForm(props);
  return (
    <Stack>
      <FormNotices
        message={null}
        alertText={refusal.alertText}
        alertRef={refusal.alertRef}
        onDismiss={props.error?.dismiss}
      />
      <Form {...form}>
        <FormRoot id={formId} onSubmit={submit}>
          <Stack>
            <TextField
              control={form.control}
              name="name"
              label={t("edit.name")}
              max={EQUIPMENT_LIMITS.name.max}
              hint={t("edit.nameHint")}
            />
            <FormMoreFields control={form.control} names={OPTIONAL_FIELDS}>
              <OptionalFields control={form.control} />
            </FormMoreFields>
            <FormBar
              formId={formId}
              confirmName={t("edit.saveName")}
              pending={pending}
              pendingText={t("edit.saving")}
            >
              {t("edit.save")}
            </FormBar>
          </Stack>
        </FormRoot>
      </Form>
    </Stack>
  );
}

/** "Bearbeiten" of a stock entry (US-SUB-01): the saved change closes the layer, so the page behind it shows it. */
export function EditLayer(props: {
  entry: StockEntry;
  saving: boolean;
  error: ApiError | null;
  onSave: (entry: StockEntry, details: StockDetails, tap: SaveTap) => Promise<boolean>;
}) {
  const { entry } = props;
  const { closeLayer } = useLayer(stockLayerId(entry.id));
  const send = async (details: StockDetails, tap: SaveTap) => {
    const saved = await props.onSave(entry, details, tap);
    if (saved && tap.stays()) closeLayer();
    return saved;
  };
  return (
    <LayerSheet id={stockLayerId(entry.id)} title={t("edit.title")} editsStored>
      <StockForm entry={entry} saving={props.saving} error={props.error} onSend={send} />
    </LayerSheet>
  );
}
