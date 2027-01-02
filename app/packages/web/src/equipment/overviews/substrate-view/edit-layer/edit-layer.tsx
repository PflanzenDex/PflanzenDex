import { useEffect, useId, useRef } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { EQUIPMENT_LIMITS } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import { FormNotices } from "@/shared/patterns/elements/form-notices/form-notices";
import { PageSections } from "@/shared/patterns/layout/page-sections/page-sections";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import {
  LayerSheet,
  useLayer,
  useUnsavedInput,
} from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { Button } from "@/shared/ui/button";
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

/**
 * The removal closes the layer first and removes the entry after that: then the undo row that takes the place of the card
 * finds the focus free and takes it (SG-FEED-03, US-QS-15). It waits one frame, because closing steps back in the history
 * and the browser then restores the scroll position: the focus on the undo row must scroll it into view after that.
 * It asks nothing, because it can be undone (SG-SHEET-06).
 */
function useRemoveAfterClose(layerId: string, onRemove: () => void) {
  const { open, closeLayer } = useLayer(layerId);
  const wanted = useRef(false);
  useEffect(() => {
    if (open || !wanted.current) return;
    wanted.current = false;
    // A layer opened by its address has no opener: the focus must not stay in the layer that slides out.
    const active = document.activeElement;
    if (active instanceof HTMLElement && active.closest("[role='dialog']")) active.blur();
    requestAnimationFrame(() => onRemove());
  }, [open, onRemove]);
  return () => {
    // A second tap while the layer closes would step back twice.
    if (wanted.current) return;
    wanted.current = true;
    closeLayer();
  };
}

/**
 * "Bearbeiten" of a stock entry (US-SUB-01): the saved change closes the layer, so the page behind it shows it. "Komponente
 * entfernen" stands at the end of the form, apart from its bar (SG-SHEET-06: an object without a page).
 */
export function EditLayer(props: {
  entry: StockEntry;
  saving: boolean;
  error: ApiError | null;
  onSave: (entry: StockEntry, details: StockDetails, tap: SaveTap) => Promise<boolean>;
  onRemove: () => void;
}) {
  const { entry } = props;
  const { closeLayer } = useLayer(stockLayerId(entry.id));
  const remove = useRemoveAfterClose(stockLayerId(entry.id), props.onRemove);
  const send = async (details: StockDetails, tap: SaveTap) => {
    const saved = await props.onSave(entry, details, tap);
    if (saved && tap.stays()) closeLayer();
    return saved;
  };
  return (
    <LayerSheet id={stockLayerId(entry.id)} title={t("edit.title")} editsStored>
      <PageSections>
        <StockForm entry={entry} saving={props.saving} error={props.error} onSend={send} />
        <Button
          type="button"
          variant="destructive-plain"
          aria-label={t("remove.actionFor", { name: entry.name })}
          onClick={remove}
        >
          {t("remove.action")}
        </Button>
      </PageSections>
    </LayerSheet>
  );
}
