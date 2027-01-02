// What a batch did (US-BES-20). The result and its undo (SG-FEED-03) stand in the place of the hint below the button, at
// one height, so nothing below moves when they come and go (SG-FEED-05, SG-SHAPE-09). The plants that were not logged are
// named below the list, where the alert moves no row (P-10). A write that did not go through keeps its alert by the button.
import { useLayoutEffect, useRef } from "react";
import { UndoButton } from "@/shared/feedback/undo-row/undo-row";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { errorText, refusalText } from "@/shared/lib/error-text";
import { plurals, texts } from "@/shared/lib/text-rules/texts";
import table from "../batch-page.de.json";
import type { BatchWrite } from "../use-batch-write";

const ui = texts(table);
const plural = plurals(table);

/** What the line says: the limit of the choice, else the last result, else why nothing can be sent, else the hint. */
function noteText(write: BatchWrite, blocked: { text: string; limit: boolean } | null): string {
  if (blocked?.limit) return blocked.text;
  if (write.held) return write.held.result;
  if (write.noneSaved) return ui("note.none");
  return blocked?.text ?? ui("ready");
}

/**
 * The undo of the held write. It takes the focus when the write left it nowhere (US-QS-15): the button that sent it is
 * off once no plant is ticked any more.
 */
function NoteUndo(props: { subject: string; onUndo: () => void; busy: boolean }) {
  const button = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const active = document.activeElement;
    const off = active instanceof HTMLButtonElement && active.disabled;
    if (active === null || active === document.body || off)
      button.current?.focus({ preventScroll: true });
  }, []);
  return (
    <UndoButton
      ref={button}
      subject={props.subject}
      onUndo={props.onUndo}
      busy={props.busy}
      needsNetwork
      className="-mr-2 shrink-0 px-2 font-semibold"
    />
  );
}

/** The line below the button: the button names it as its description. */
export function BatchNote(props: {
  write: BatchWrite;
  blocked: { text: string; limit: boolean } | null;
}) {
  const { write } = props;
  const held = write.held;
  const result = held !== undefined && !props.blocked?.limit;
  return (
    <div className="min-h-11">
      <ControlRow nowrap justify="split">
        <p
          id="batch-save-hint"
          className={result ? "text-sm font-semibold" : "text-sm text-muted-foreground"}
        >
          {noteText(write, props.blocked)}
        </p>
        {held?.undoable ? (
          <NoteUndo
            subject={plural.counted(`undoSubject.${held.item.event}`, held.item.ids.length)}
            onUndo={() => write.takeBack(held.item)}
            busy={write.running}
          />
        ) : null}
      </ControlRow>
    </div>
  );
}

/** A write that did not go through at all. */
export function BatchError({ write }: { write: BatchWrite }) {
  if (!write.error) return null;
  return (
    <Banner variant="error" onDismiss={write.error.dismiss}>
      {refusalText(write.error)}
    </Banner>
  );
}

export function BatchRefused({ write }: { write: BatchWrite }) {
  if (write.refused.length === 0) return null;
  return (
    <Banner
      variant="warning"
      title={plural.counted("refused", write.refused.length)}
      onDismiss={write.dismissRefused}
    >
      <Stack dense>
        {write.refused.map((plant) => (
          <TextPair key={plant.id}>
            <span className="font-semibold">{plant.name}</span>
            <span>{errorText(plant.code)}</span>
          </TextPair>
        ))}
        {write.already ? <span>{write.already}</span> : null}
      </Stack>
    </Banner>
  );
}
