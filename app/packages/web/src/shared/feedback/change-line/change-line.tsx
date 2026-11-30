import { cn } from "@/shared/lib/utils";
import { UndoRow } from "../undo-row/undo-row";
import type { ChangeResult } from "./use-change-undo";

/**
 * The line of the result of one change, under the row or control that caused it (SG-FEED-01, SG-FEED-03, US-QS-32). It
 * keeps the height of one text line at rest, so a saved change moves nothing (SG-FEED-05); the result is highlighted briefly
 * (SG-MOTION-07) and `n` replays the highlight of a repeated result. The result stays with its undo for the undo window; the
 * undo never takes the focus from the control that caused the change (`keepFocus`, issue 2536), so it is the next stop of
 * the keyboard. `subject` names what the undo is about, for the name of its button.
 */
export function ChangeLine(props: { result: ChangeResult | null; subject: string; busy: boolean }) {
  const { result } = props;
  return (
    <div key={result?.n ?? 0} className={cn("min-h-[1lh] text-sm", result && "animate-changed")}>
      {result && (
        <UndoRow
          result={result.text}
          subject={props.subject}
          onUndo={result.onUndo}
          busy={props.busy}
          keepFocus
          compact
        />
      )}
    </div>
  );
}
