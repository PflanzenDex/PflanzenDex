import type { RefObject } from "react";
import { UndoRow } from "@/shared/feedback/undo-row/undo-row";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../skip-window.de.json";

const ui = texts(table);

/** The line that takes the place of the introduction during the undo window (SG-FEED-03): the result and "Rückgängig". */
export function SkippedLine(props: {
  onUndo: () => void;
  /** "Überspringen": it held the focus before the line came, so the undo takes it from there. */
  from: RefObject<HTMLElement | null>;
}) {
  return (
    <UndoRow
      result={ui("skipped")}
      subject={ui("subject")}
      onUndo={props.onUndo}
      from={props.from}
    />
  );
}
