import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { localToday } from "@pflanzendex/core";
import { useFieldForm } from "@/shared/ui/form";
import { useUnsavedInput } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { currentTimeZone, type ApiError } from "../../../shared/data";
import type { MeasurementRow } from "@pflanzendex/core";
import { refusalText } from "@/shared/lib/error-text";
import { photoProblem } from "../measurement-header/measurement-photo";
import { PhotoInput } from "../../shared/photo-input/photo-input";
import type { MeasurementInput } from "../../shared/api/measurements-api";
import { keepOffer } from "./save-refusal/keep-measurement";
import {
  measurementDefaults,
  measurementSchema,
  toMeasurementInput,
  type MeasurementFields,
} from "../../shared/schemas";

/**
 * The refusal of the last save and its close. A key conflict closes with its one control, and that frees the key of the save
 * (`release`, US-QS-03); other refusals stay until the keeper acts (P-10).
 */
function useSaveRefusal(release?: () => void) {
  const [refusal, setRefusal] = useState<ApiError | null>(null);
  const close = () => {
    setRefusal(null);
    release?.();
  };
  return { refusal, setRefusal, close };
}

export type FormProps = {
  unit: string;
  /** Etiolation signs of the species (US-WAC-02); missing or `null` shows no disclosure. */
  signs?: string | null | undefined;
  onSend: (input: MeasurementInput, photo?: File) => Promise<ApiError | null>;
  /** Receives the value field, so the empty course can move the focus to it. */
  focusRef?: React.MutableRefObject<HTMLInputElement | null>;
  /** The status while the photo is stored (US-WAC-06); `null` shows nothing. */
  photoStatus?: string | null;
  /** The measurement is stored and its photo is on its way: nothing is unsaved while it runs (SG-FORM-06, issue 2838). */
  uploading?: boolean;
  /** The measurement is saved but its photo was refused (US-WAC-06): the alert says so, with the text of the code (P-10). */
  photoFailure?: string | null;
  /** Frees the key of the save when the keeper dismisses a key conflict (US-QS-03). */
  onDismissRefusal?: () => void;
  /** "Änderung sichern" of a key conflict (US-QS-03): corrects the saved measurement with the keeper's input. */
  onKeep?: (
    saved: MeasurementRow,
    input: MeasurementInput,
    photo?: File,
  ) => Promise<ApiError | null>;
  /** The keeper chose "Foto" in the plant layer (US-QS-15, issue 2424): the photo field opens and its picker starts once. */
  startWithPhoto?: boolean;
  /** The picker was started: the caller drops the request, so a later render does not start it again. */
  onPhotoStarted?: () => void;
};

/** The state of the form: its fields, the optional photo with its refusal, the send and the refusal of the server (P-10). */
export function useMeasureForm(props: FormProps) {
  const today = localToday(new Date(), currentTimeZone());
  const form = useFieldForm<MeasurementFields>({
    resolver: zodResolver(measurementSchema),
    defaultValues: measurementDefaults(today),
  });
  const { refusal, setRefusal, close } = useSaveRefusal(props.onDismissRefusal);
  const [photo, setPhoto] = useState<File | null>(null);
  // A field or a picked photo differs from the start: the form tells its address, which arms the guard against Back (SG-FORM-06).
  useUnsavedInput((form.formState.isDirty || photo !== null) && props.uploading !== true);
  const [problem, setProblem] = useState<string | null>(null);
  const [inputKey, setInputKey] = useState(0);
  // The input of the last send: "Änderung sichern" of a key conflict takes it to the saved measurement (US-QS-03).
  const [sent, setSent] = useState<{ input: MeasurementInput; photo: File | undefined } | null>(
    null,
  );
  /** No photo any more: the file field starts over, and the refusal of the old one goes with it. */
  const clearPhoto = () => {
    setPhoto(null);
    setProblem(null);
    setInputKey((k) => k + 1);
  };
  const done = () => {
    form.reset();
    clearPhoto();
  };
  const submit = form.handleSubmit(async (values) => {
    const found = photo ? photoProblem(photo) : null;
    setProblem(found);
    if (found) return;
    const input = toMeasurementInput(values);
    setSent({ input, photo: photo ?? undefined });
    const r = await props.onSend(input, photo ?? undefined);
    setRefusal(r);
    if (!r) done();
  });
  const offer = refusal && sent ? keepOffer(refusal, sent.input) : null;
  /** Corrects the saved measurement; on success the banner closes and the form resets like after a save. */
  const keep = async (): Promise<string | null> => {
    if (offer?.kind !== "keep" || !sent || !props.onKeep) return null;
    const r = await props.onKeep(offer.saved, sent.input, sent.photo);
    if (r) return refusalText(r);
    setRefusal(null);
    done();
    return null;
  };
  const photoField = (
    <PhotoInput
      id="measure-photo"
      onPick={setPhoto}
      problem={problem}
      inputKey={inputKey}
      chosen={photo !== null}
      onRemove={clearPhoto}
      start={props.startWithPhoto === true}
      {...(props.onPhotoStarted ? { onStarted: props.onPhotoStarted } : {})}
    />
  );
  const photoOpen = photo !== null || problem !== null;
  const withPhoto = photo !== null;
  return { form, today, submit, refusal, close, offer, keep, photoField, photoOpen, withPhoto };
}
