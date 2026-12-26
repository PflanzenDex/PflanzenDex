// One row of the preview (US-BES-18): the specimen it would get, its state, the reasons as German text by their code
// (FR-QG-11, P-10) and the fixes it offers. A faulty row has its own mark (SG-STATE-03) and says which column and which
// cell is wrong and what to do (SG-COPY-06). A row that is already there offers no fix: it is skipped on import.
import { CircleAlert } from "lucide-react";
import type { PreviewRow as Row, RowState } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import type { RowFix } from "../../../import-api";
import { reasonText } from "../../../import-rows";
import { RowFixControls } from "./row-fix/row-fix";
import table from "../../../import-page.de.json";

const ui = texts(table);
const STATE_TEXT = {
  ready: "stateReady",
  flagged: "stateFlagged",
  already_there: "stateAlready",
  skipped: "stateSkipped",
} as const satisfies Record<RowState, keyof typeof table>;

/**
 * The state of a row in a word. A faulty row also draws its own mark, a red circle-alert like the error of a notice or an empty
 * state (SG-STATE-03), hidden from assistive technology: the word carries the meaning, the colour only supports it.
 */
function State(props: { state: RowState }) {
  if (props.state !== "flagged")
    return <p className="m-0 text-sm font-semibold">{ui(STATE_TEXT[props.state])}</p>;
  return (
    <p className="m-0 text-sm font-semibold">
      <span className="inline-flex items-center gap-1 align-top">
        <CircleAlert aria-hidden="true" className="size-4 shrink-0 text-destructive" />
        <span>{ui(STATE_TEXT.flagged)}</span>
      </span>
    </p>
  );
}

/** The id of a row: the focus goes there when the keeper fixes it (route focus, US-QS-10). */
export const rowId = (line: number): string => `import-row-${line}`;

export function PreviewRow(props: { row: Row; onFix: (line: number, change: RowFix) => void }) {
  const { row } = props;
  const reasons = row.state === "flagged" ? row.reasons : [];
  return (
    <div id={rowId(row.line)} tabIndex={-1} className="min-w-0 border-b border-border py-3">
      <Stack dense>
        <p className="m-0 text-sm text-muted-foreground">{ui("lineLabel", { line: row.line })}</p>
        <p className="m-0 font-semibold break-words">{row.specimenName ?? row.species.name}</p>
        <State state={row.state} />
        {reasons.map((reason, i) => (
          <p key={`${reason.code}-${i}`} className="m-0 text-sm">
            {reasonText(reason)}
          </p>
        ))}
        {row.state === "already_there" ? null : <RowFixControls row={row} onFix={props.onFix} />}
      </Stack>
    </div>
  );
}
