import { useId, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import type { ZoneStock } from "@pflanzendex/core";
import { FormBar } from "@/shared/ui/form-bar";
import { Form, FormRoot, useFieldForm } from "@/shared/ui/form";
import { useServerRefusal } from "@/shared/ui/form.server-refusal";
import { FormNotices } from "@/shared/patterns/elements/form-notices/form-notices";
import { useUnsavedInput } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { writeStored } from "@/shared/platform/browser/storage";
import { texts } from "@/shared/lib/text-rules/texts";
import { useBufferedInput, type ApiError, type SaveTap } from "../../shared/data";
import { FieldGroups } from "./field-groups/field-groups";
import { ZONE_KEY, startZoneOf } from "./start-zone/start-zone";
import {
  EMPTY_FIELDS,
  fieldsOfRefusal,
  toWishInput,
  wishSchema,
  type WishFields,
} from "../schemas";
import table from "../wishlist.de.json";
import type { WishInput } from "../wishlist-api";
import { Stack } from "@/shared/patterns/layout/stack/stack";

const ui = texts(table);

/** The form to record a wish (FR-WUN-01): only the name is required, the rest stays unknown instead of guessed (P-08). */
export function WishForm(props: {
  access: { api: string; token: () => Promise<string | undefined> };
  zones: readonly ZoneStock[];
  /** The zone of the shortage: the form starts with it (Q-110). */
  startZoneId?: string;
  running: boolean;
  message: string | null;
  error: ApiError | null;
  /** Resolves true when the wish was saved, so the form can be emptied. `tap` goes to the write (US-QS-10). */
  onSend: (input: WishInput, tap: SaveTap) => Promise<boolean>;
}) {
  const formId = useId();
  const [startZone] = useState(() => startZoneOf(props.zones, props.startZoneId));
  // A saved wish empties the form and starts the pick again: the field groups mount anew for each saved wish.
  const [saved, setSaved] = useState(0);
  const start: WishFields = { ...EMPTY_FIELDS, targetZoneId: startZone };
  const form = useFieldForm<WishFields>({
    resolver: zodResolver(wishSchema),
    defaultValues: start,
  });
  const { alertText, alertRef } = useServerRefusal(props.error, form.setError, fieldsOfRefusal);
  // Typed input that is not saved asks before the layer closes (US-QS-32); a save that waits offline is entered.
  const sent = useBufferedInput(JSON.stringify(form.watch()));
  useUnsavedInput(form.formState.isDirty && !sent.buffered);
  const refused = Object.keys(form.formState.errors).length > 0;
  const pending = props.running || form.formState.isSubmitting;
  const submit = form.handleSubmit(async (values) => {
    const tap = sent.tap();
    if (!(await props.onSend(toWishInput(values), tap))) return;
    // The next form starts with the zone of this wish (F-0171).
    writeStored(ZONE_KEY, values.targetZoneId);
    if (!tap.stays()) return;
    form.reset({ ...EMPTY_FIELDS, targetZoneId: values.targetZoneId });
    setSaved((n) => n + 1);
    sent.onBuffered(false);
  });
  return (
    // The layer "Neuer Wunsch" already names the form, so the section has no heading of its own (US-QS-24, issue 1032).
    <section aria-label={ui("form.section")}>
      <Stack>
        <FormNotices
          message={refused ? null : props.message}
          alertText={alertText}
          alertRef={alertRef}
          onDismiss={props.error?.dismiss}
        />
        <Form {...form}>
          <FormRoot id={formId} onSubmit={submit}>
            <Stack>
              <FieldGroups key={saved} form={form} access={props.access} zones={props.zones} />
              {/* The save stands after the last field with "Abbrechen", in the bar of a phone sheet, never in a sticky footer (US-QS-32, SG-SHEET-04). */}
              <FormBar
                formId={formId}
                confirmName={ui("form.saveName")}
                pending={pending}
                pendingText={ui("form.saving")}
              >
                {ui("form.save")}
              </FormBar>
            </Stack>
          </FormRoot>
        </Form>
      </Stack>
    </section>
  );
}
