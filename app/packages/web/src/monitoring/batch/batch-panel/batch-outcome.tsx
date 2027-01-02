// What a batch did (US-BES-20): the result line with its undo in place (SG-FEED-03), the plants that were not logged by
// name (P-10) and the alert of a write that did not go through.
import { UndoRow } from "@/shared/feedback/undo-row/undo-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { errorText, refusalText } from "@/shared/lib/error-text";
import { plurals } from "@/shared/lib/text-rules/texts";
import table from "../batch-page.de.json";
import type { BatchWrite } from "../use-batch-write";

const plural = plurals(table);

function Result({ write }: { write: BatchWrite }) {
  const held = write.held;
  if (!held) return null;
  const { event, ids } = held.item;
  return (
    <UndoRow
      result={held.result}
      subject={plural.counted(`undoSubject.${event}`, ids.length)}
      {...(held.undoable ? { onUndo: () => write.takeBack(held.item) } : {})}
      busy={write.running}
      needsNetwork
    />
  );
}

function Refused({ write }: { write: BatchWrite }) {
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
      </Stack>
    </Banner>
  );
}

export function BatchOutcome({ write }: { write: BatchWrite }) {
  return (
    <>
      <Result write={write} />
      <Refused write={write} />
      {write.error ? (
        <Banner variant="error" onDismiss={write.error.dismiss}>
          {refusalText(write.error)}
        </Banner>
      ) : null}
    </>
  );
}
