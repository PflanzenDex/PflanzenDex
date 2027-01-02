import { useState } from "react";
import { Button } from "@/shared/ui/button.with-write";
import { keepFieldWhilePressed } from "@/shared/ui/form.keep-focus";
import { Textarea } from "@/shared/ui/textarea";
import { useUnsavedInput } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { texts } from "@/shared/lib/text-rules/texts";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import table from "../../../swap.de.json";

const t = texts(table);

/** A small form for a reason (optional) or a proposal (required) of a swap answer (US-SOZ-10). */
export function ReasonForm(props: {
  label: string;
  submit: string;
  required: boolean;
  busy: boolean;
  onSend: (text: string) => void;
  onCancel: () => void;
}) {
  const [text, setText] = useState("");
  const [missing, setMissing] = useState(false);
  // Typed text asks before "Abbrechen" or a way off the page drops it (SG-FORM-06, issue 3511).
  const { leave } = useUnsavedInput(text.trim() !== "");
  return (
    <Stack dense>
      <label className="text-sm font-semibold">
        <Stack dense as="span">
          {props.label}
          <Textarea
            value={text}
            rows={2}
            maxLength={500}
            onChange={(e) => setText(e.target.value)}
          />
        </Stack>
      </label>
      {missing && (
        <p role="alert" className="text-sm text-destructive">
          {t("reason.missing")}
        </p>
      )}
      <ControlRow>
        <Button
          type="button"
          size="touch"
          writing={props.busy}
          onClick={() => {
            const typed = text.trim();
            if (props.required && !typed) return setMissing(true);
            props.onSend(typed);
          }}
        >
          {props.submit}
        </Button>
        <Button
          type="button"
          size="touch"
          variant="plain"
          onMouseDown={keepFieldWhilePressed}
          onClick={() => leave(props.onCancel)}
        >
          {t("reason.cancel")}
        </Button>
      </ControlRow>
    </Stack>
  );
}
