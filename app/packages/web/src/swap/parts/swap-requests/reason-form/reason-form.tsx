import { useState } from "react";
import { Button } from "@/shared/ui/button";
import { Textarea } from "@/shared/ui/textarea";
import { texts } from "@/shared/lib/text-rules/texts";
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
  return (
    <div className="grid gap-2">
      <label className="grid gap-1 text-sm font-semibold">
        {props.label}
        <Textarea value={text} rows={2} maxLength={500} onChange={(e) => setText(e.target.value)} />
      </label>
      {missing && (
        <p role="alert" className="text-sm text-destructive">
          {t("reason.missing")}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="touch"
          disabled={props.busy}
          onClick={() => {
            const typed = text.trim();
            if (props.required && !typed) return setMissing(true);
            props.onSend(typed);
          }}
        >
          {props.submit}
        </Button>
        <Button type="button" size="touch" variant="plain" onClick={props.onCancel}>
          {t("reason.cancel")}
        </Button>
      </div>
    </div>
  );
}
