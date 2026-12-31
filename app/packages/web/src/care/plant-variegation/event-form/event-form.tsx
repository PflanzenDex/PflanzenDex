import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import type { VariegationEventRow } from "@pflanzendex/core";
import { ConfirmAlert } from "@/shared/patterns/responsive/confirm-alert/confirm-alert";
import { useUnsavedInput } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { Checkbox } from "@/shared/ui/checkbox";
import { Form, FormRoot, useFieldForm } from "@/shared/ui/form";
import { FormBar } from "@/shared/ui/form-bar";
import { texts } from "@/shared/lib/text-rules/texts";
import type { ApiError } from "../../../shared/data";
import { RefusalAlert } from "../../shared/notices/notices";
import { PhotoInput } from "../../shared/photo-input/photo-input";
import table from "../plant-variegation.de.json";
import type { EventInput } from "../variegation-api";
import { EventFields } from "./event-fields/event-fields";
import {
  eventDefaults,
  eventSchema,
  toEventInput,
  type EventFields as Fields,
} from "./event-schema";
import { usePhotoPick } from "./use-photo-pick";

const t = texts(table);
const FORM_ID = "variegation-form";

export interface Submitted {
  input: EventInput;
  /** A chosen photo, sent after the event is saved. */
  photo: File | null;
  /** A correction takes the event's photo off. */
  removePhoto: boolean;
}

type Props = {
  today: string;
  /** The event to correct; `null` for a new one. */
  row: VariegationEventRow | null;
  busy: boolean;
  onSend: (submitted: Submitted, clear: () => void) => Promise<ApiError | null>;
  onSaved: () => void;
};

/**
 * The state of the form: its fields, the optional photo and the send. A correction asks first (US-VAR-07: an explicit
 * confirmation) and replaces nothing before; a refusal stays in the form with the input kept (P-10).
 */
function useEventForm(props: Props) {
  const form = useFieldForm<Fields>({
    resolver: zodResolver(eventSchema),
    defaultValues: eventDefaults(props.row),
  });
  const picked = usePhotoPick();
  const [refusal, setRefusal] = useState<ApiError | null>(null);
  const [asked, setAsked] = useState<Fields | null>(null);
  useUnsavedInput(form.formState.isDirty || picked.photo !== null);
  const send = async (values: Fields) => {
    const submitted = {
      input: toEventInput(values),
      photo: picked.photo,
      removePhoto: values.removePhoto && picked.photo === null,
    };
    const r = await props.onSend(submitted, () => setRefusal(null));
    setRefusal(r);
    if (r) return;
    // Saved: nothing is unsaved any more while the sheet slides out.
    form.reset(values);
    picked.clear();
    props.onSaved();
  };
  const submit = form.handleSubmit(async (values) => {
    if (!picked.check()) return;
    if (props.row) setAsked(values);
    else await send(values);
  });
  const confirm = () => {
    setAsked(null);
    if (asked) void send(asked);
  };
  return {
    form,
    picked,
    refusal,
    submit,
    asking: asked !== null,
    confirm,
    cancel: () => setAsked(null),
  };
}

/** The photo of the event: a new one replaces the old; the old one can be taken off without a new one. */
function PhotoFields(props: {
  picked: ReturnType<typeof usePhotoPick>;
  hasPhoto: boolean;
  removeField: React.ComponentProps<typeof Checkbox>;
}) {
  const { picked } = props;
  return (
    <>
      <PhotoInput
        id="variegation-photo"
        onPick={picked.pick}
        problem={picked.problem}
        inputKey={picked.inputKey}
        chosen={picked.photo !== null}
        onRemove={picked.clear}
        hint={props.hasPhoto ? t("form.replaceHint") : undefined}
      />
      {props.hasPhoto && picked.photo === null ? (
        <Checkbox {...props.removeField}>{t("form.removePhoto")}</Checkbox>
      ) : null}
    </>
  );
}

/**
 * One event of a variegated plant (US-VAR-07): type, date (today by default, never in the future), an optional leaf note
 * and an optional photo. "Abbrechen" and "Sichern" stand in the top bar of its sheet (SG-SHEET-04).
 */
export function EventForm(props: Props) {
  const state = useEventForm(props);
  const { form, picked } = state;
  const title = props.row ? t("form.editTitle") : t("form.newTitle");
  return (
    <Form {...form}>
      <FormRoot id={FORM_ID} aria-label={title} onSubmit={state.submit}>
        <Stack>
          <EventFields control={form.control} today={props.today} />
          <PhotoFields
            picked={picked}
            hasPhoto={Boolean(props.row?.photo)}
            removeField={form.register("removePhoto")}
          />
          {state.refusal && <RefusalAlert error={state.refusal} />}
          <FormBar
            formId={FORM_ID}
            pending={props.busy}
            needsNetwork
            confirmName={t("form.saveName")}
          >
            {t("form.save")}
          </FormBar>
        </Stack>
      </FormRoot>
      <ConfirmAlert
        open={state.asking}
        title={t("confirm.title")}
        text={t("confirm.text")}
        confirmLabel={t("confirm.label")}
        onConfirm={state.confirm}
        onCancel={state.cancel}
      />
    </Form>
  );
}
