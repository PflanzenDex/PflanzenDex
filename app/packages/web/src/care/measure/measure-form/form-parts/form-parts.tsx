import { useEffect, useRef } from "react";
import { MEDIA_LIMITS } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { Button } from "@/shared/ui/button";
import { FormBar } from "@/shared/ui/form-bar";
import { FileField } from "@/shared/ui/input.file-field";
import { Label } from "@/shared/ui/label";
import { DisclosureSummary } from "@/shared/ui/more-help.disclosure-summary";
import table from "./form-parts.de.json";

const t = texts(table);

/**
 * "Wie erkennen?" at the quality choice (US-WAC-02): the etiolation signs of the species, collapsed so the form stays
 * short on the phone. Without signs (species not visible, P-08) nothing is shown instead of an invented text.
 */
export function EtiolationSigns({ signs }: { signs: string | null }) {
  if (!signs) return null;
  return (
    <details className="text-sm">
      <DisclosureSummary className="rounded-md">{t("signs.summary")}</DisclosureSummary>
      <p>{t("signs.text", { signs })}</p>
    </details>
  );
}

/** The keeper chose "Foto" in the plant layer: the field takes the focus and its picker is started once. */
function useStartPicker(
  input: React.RefObject<HTMLInputElement | null>,
  start: boolean | undefined,
  onStarted: (() => void) | undefined,
) {
  const started = useRef(false);
  useEffect(() => {
    if (!start || started.current) return;
    // The form may mount before its sheet is on the page (the sheet's code loads on demand): the field is started once it is
    // connected, as the keeper's tap would have started it (US-QS-15, issue 2424).
    const run = () => {
      const field = input.current;
      if (!field?.isConnected) return false;
      started.current = true;
      field.focus();
      field.click();
      onStarted?.();
      return true;
    };
    if (run()) return;
    const observer = new MutationObserver(() => {
      if (run()) observer.disconnect();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [input, start, onStarted]);
}

/** After the chosen photo was removed the focus goes to the picker: its button has gone with the photo (WCAG 2.4.3). */
function useRemoveFocus(
  input: React.RefObject<HTMLInputElement | null>,
  inputKey: number,
  onRemove: () => void,
) {
  const removed = useRef(false);
  useEffect(() => {
    if (!removed.current) return;
    removed.current = false;
    input.current?.focus();
  }, [input, inputKey]);
  return () => {
    removed.current = true;
    onRemove();
  };
}

/**
 * The optional photo of the measurement (US-WAC-05, US-WAC-06): a file input; it is sent after the measurement is saved. A
 * chosen photo can be removed again, so that the measurement alone can wait without a network (US-QS-30). With
 * `start` (the keeper chose "Foto" in the plant layer, US-QS-15, issue 2424) the field takes the focus and its picker is started once
 * when the form shows, and `onStarted` says so. A browser may refuse a picker that no tap has asked for (a reload, a phone
 * that wants the tap in the same call); then the field is open and focused, one tap from the picker.
 */
export function PhotoInput(props: {
  onPick: (file: File | null) => void;
  problem: string | null;
  inputKey: number;
  /** A photo is chosen: it can be removed. */
  chosen: boolean;
  onRemove: () => void;
  start?: boolean;
  onStarted?: () => void;
}) {
  const id = "measure-photo";
  const labelId = `${id}-label`;
  const input = useRef<HTMLInputElement>(null);
  useStartPicker(input, props.start, props.onStarted);
  const remove = useRemoveFocus(input, props.inputKey, props.onRemove);
  return (
    <Stack dense>
      <Label id={labelId} htmlFor={id}>
        {t("photo.label")}
      </Label>
      <FileField
        key={props.inputKey}
        ref={input}
        id={id}
        groupLabelledBy={labelId}
        accept={MEDIA_LIMITS.uploadTypes.join(",")}
        aria-describedby="measure-photo-hint"
        onChange={(e) => props.onPick(e.target.files?.[0] ?? null)}
      />
      {props.chosen && (
        <Button type="button" variant="plain" className="self-start" onClick={remove}>
          {t("photo.remove")}
        </Button>
      )}
      <p id="measure-photo-hint" className="text-sm text-muted-foreground">
        {t("photo.hint")}
      </p>
      {props.problem && (
        <p role="alert" className="text-sm text-destructive">
          {props.problem}
        </p>
      )}
    </Stack>
  );
}

/**
 * The bar of the measure form (US-QS-32, SG-SHEET-04): "Abbrechen" and "Sichern" in the top bar of its sheet (the word of
 * SG-SHEET-01 and SG-SHEET-04: one line in the pill at 360 px; the button's name stays "Messung sichern"), above the
 * keyboard (SG-FORM-02); "Abbrechen" is the close of the sheet, so unsaved input is asked about. The status while the photo is
 * stored is the bar's status line: it stands right under the bar, always in the DOM so a status that appears is announced, and
 * empty it takes no room (US-WAC-06).
 */
export function MeasureBar(props: {
  formId: string;
  saving: boolean;
  photoStatus: string | null;
  /** A chosen photo cannot wait on the device; the measurement alone can (US-QS-30). */
  withPhoto: boolean;
}) {
  return (
    <FormBar
      formId={props.formId}
      pending={props.saving}
      needsNetwork={props.withPhoto}
      networkReason={t("offlinePhoto")}
      status={props.photoStatus}
      confirmName={t("saveName")}
    >
      {t("save")}
    </FormBar>
  );
}
