import { useEffect, useRef } from "react";
import { MEDIA_LIMITS } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { Button } from "@/shared/ui/button";
import { FileField } from "@/shared/ui/input.file-field";
import { Label } from "@/shared/ui/label";
import table from "./photo-input.de.json";

const t = texts(table);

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
 * The optional photo of a plant's entry (US-WAC-05, US-WAC-06, US-VAR-07): a file input; it is sent after the entry is
 * saved. A chosen photo can be removed again, so that the entry alone can wait without a network (US-QS-30). With
 * `start` (the keeper chose "Foto" in the plant layer, US-QS-15, issue 2424) the field takes the focus and its picker is
 * started once when the form shows, and `onStarted` says so. A browser may refuse a picker that no tap has asked for (a
 * reload, a phone that wants the tap in the same call); then the field is open and focused, one tap from the picker.
 */
export function PhotoInput(props: {
  /** The id of the field; the label and the hint are tied to it. */
  id: string;
  onPick: (file: File | null) => void;
  problem: string | null;
  inputKey: number;
  /** A photo is chosen: it can be removed. */
  chosen: boolean;
  onRemove: () => void;
  /** What stands under the field instead of the privacy line. */
  hint?: string | undefined;
  start?: boolean;
  onStarted?: () => void;
}) {
  const { id } = props;
  const labelId = `${id}-label`;
  const input = useRef<HTMLInputElement>(null);
  useStartPicker(input, props.start, props.onStarted);
  const remove = useRemoveFocus(input, props.inputKey, props.onRemove);
  return (
    <Stack dense>
      <Label id={labelId} htmlFor={id}>
        {t("label")}
      </Label>
      <FileField
        key={props.inputKey}
        ref={input}
        id={id}
        groupLabelledBy={labelId}
        accept={MEDIA_LIMITS.uploadTypes.join(",")}
        aria-describedby={`${id}-hint`}
        onChange={(e) => props.onPick(e.target.files?.[0] ?? null)}
      />
      {props.chosen && (
        <Button type="button" variant="plain" className="self-start" onClick={remove}>
          {t("remove")}
        </Button>
      )}
      <p id={`${id}-hint`} className="text-sm text-muted-foreground">
        {props.hint ?? t("hint")}
      </p>
      {props.problem && (
        <p role="alert" className="text-sm text-destructive">
          {props.problem}
        </p>
      )}
    </Stack>
  );
}
