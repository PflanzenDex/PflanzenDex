import { useRef, useState, type RefObject } from "react";
import { Button } from "@/shared/ui/button";
import { Select } from "@/shared/ui/select";
import { UndoRow } from "@/shared/feedback/undo-row/undo-row";
import { refusalText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import { BUSY_LOOK, cn } from "@/shared/lib/utils";
import { accountKey, SIGN_IN, type ApiError, useRepeatKey } from "../../../../shared/data";
import { saveKeeperStyle, type KeeperStyle, type KeeperStyleSaved } from "../keeper-style-api";
import table from "../keeper-style.de.json";

const ui = texts(table);

type Token = () => Promise<string | undefined>;

const ALERT =
  "rounded-lg border border-destructive p-3 text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** The two answers; no level, rank or title (FR-ONB-08). */
export const KEEPER_STYLE_CHOICES: readonly {
  readonly style: KeeperStyle;
  readonly label: string;
  readonly hint: string;
}[] = [
  {
    style: "few",
    label: "Ich pflege ein paar Pflanzen",
    hint: "Neue Funktionen zeigt die App dir nach und nach.",
  },
  {
    style: "many",
    label: "Ich verwalte viel, zeig mir alles",
    hint: "Alles ist sofort offen, ohne Hinweise.",
  },
];

/** Saves one choice at a time; a refusal stays visible and the stored style stays (P-10). */
export function useSaveStyle(
  props: { api: string; token: Token },
  onSaved: (s: KeeperStyleSaved) => void,
) {
  const [error, setError] = useState<ApiError | null>(null);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const keys = useRepeatKey();
  const save = async (style: KeeperStyle) => {
    if (busy.current) return false;
    busy.current = true;
    setSaving(true);
    const t = await props.token();
    const r = t
      ? await keys.run(
          (key) => saveKeeperStyle(props.api, t, style, { key }),
          accountKey(`style:${style}`),
        )
      : { ok: false as const, error: SIGN_IN };
    busy.current = false;
    setSaving(false);
    setError(r.ok ? null : r.error);
    if (r.ok) onSaved(r.value);
    return r.ok;
  };
  return { save, saving, error };
}

export function Refusal(props: { error: ApiError | null }) {
  if (!props.error) return null;
  return (
    <p role="alert" className={cn(ALERT, "mt-2")}>
      {refusalText(props.error)}
    </p>
  );
}

/** The line under the select (SG-FEED-01): its text, and whether the shared live region said it already (SG-FEED-02). */
export type StyleLine = { readonly text: string; readonly announced: boolean };

/**
 * The result of a change of the style, in place (SG-FEED-01). With `onUndo` it reads "<result> · Rückgängig": the undo never
 * takes the focus from the select (`keepFocus`), it is the next stop of the keyboard after the help (SG-FEED-03). A line that
 * the live region said already (`announced`) is no second live region; any other line is its own (SG-FEED-04).
 */
export function StyleResult(props: {
  line: StyleLine | null;
  onUndo: (() => void) | null;
  busy: boolean;
}) {
  const { line, onUndo } = props;
  if (!line) return null;
  const box = "mt-2 rounded-lg border border-border p-3 text-sm";
  if (onUndo)
    return (
      <div className={box}>
        <UndoRow
          result={line.text}
          subject={ui("undoSubject")}
          onUndo={onUndo}
          busy={props.busy}
          keepFocus
        />
      </div>
    );
  return (
    <p role={line.announced ? undefined : "status"} className={box}>
      {line.text}
    </p>
  );
}

/**
 * The profile choice: a select with the two answers. The hint of the current answer sits behind the parent's "Mehr erfahren".
 * While a pick saves (`busy`) the select stays focusable and says so with `aria-disabled`: a control that becomes disabled
 * loses the focus (US-QS-32, issue 2317). A pick meanwhile is not taken, and React keeps the stored style on the select.
 */
export function StyleSelect(props: {
  value: KeeperStyle;
  busy: boolean;
  onPick: (s: KeeperStyle) => void;
  /** The focus returns here when the undo of a change goes away (`useReturnFocus`). */
  selectRef?: RefObject<HTMLSelectElement | null>;
}) {
  return (
    <Select
      ref={props.selectRef}
      aria-label="Wie nutzt du die App?"
      className={BUSY_LOOK}
      value={props.value}
      aria-disabled={props.busy || undefined}
      onChange={(e) => {
        if (props.busy) return;
        props.onPick(e.target.value === "many" ? "many" : "few");
      }}
    >
      {KEEPER_STYLE_CHOICES.map((c) => (
        <option key={c.style} value={c.style}>
          {c.label}
        </option>
      ))}
    </Select>
  );
}

/** The question after the first plant: one button per answer, equally weighted. */
export function StyleButtons(props: { disabled: boolean; onPick: (s: KeeperStyle) => void }) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row">
      {KEEPER_STYLE_CHOICES.map((c) => (
        <Button
          key={c.style}
          type="button"
          variant="secondary"
          disabled={props.disabled}
          onClick={() => props.onPick(c.style)}
        >
          {c.label}
        </Button>
      ))}
    </div>
  );
}
