import type { LeafLogView, LeafRow as Leaf } from "@pflanzendex/core";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { NetworkSlot } from "@/shared/ui/button.network-gate";
import { placeHeld } from "@/shared/feedback/undo-row/use-undo";
import { EmptySection } from "@/shared/patterns/elements/empty-state/empty-section/empty-section";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { texts } from "@/shared/lib/text-rules/texts";
import { LeafRow } from "../leaf-row/leaf-row";
import table from "../plant-leaves.de.json";
import type { Removal } from "./use-removal";

const t = texts(table);
/**
 * Leaves per page (starting value, assumption): one whole entry. The leaf log sits in the tab "Verlauf" under its switch,
 * count, comparison and buttons, and two entries overflowed a 360 x 640 phone (one-screen gate, issue 1589). `fit` cannot
 * size the list to its free height here: the containers between the layer and this list are sized by their content.
 */
const PAGE_SIZE = 1;

const countText = (n: number): string => (n === 1 ? t("countOne") : t("count", { n }));

export function LeafList(props: {
  view: LeafLogView;
  busy: boolean;
  /** The keeper switch is off: the leaves are shown without the removal (P-12, US-ONB-09). */
  readOnly: boolean;
  onRemove: (row: Leaf, index: number) => void;
  removal: Removal;
}) {
  const { view, removal } = props;
  // A removed leaf keeps its place for the undo window, so the list shows it as its undo row (SG-FEED-03, issue 2436).
  const rows = placeHeld(view.leaves, removal.undo.held, (leaf) => leaf.id);
  // One line only: "Blatt festhalten" and "Mit Details" stand right above, so the line repeats neither (SG-STATE-01, issue 2233).
  if (view.count === 0 && rows.length === 0) return <EmptySection text={t("empty.line")} />;
  const held = new Set(removal.undo.held.map((h) => h.key));
  return (
    <Stack>
      {view.count === 0 ? (
        <p className="text-muted-foreground">{t("empty.line")}</p>
      ) : (
        <p className="font-semibold">{countText(view.count)}</p>
      )}
      {/* "Blatt entfernen" writes at once (US-QS-30). Its reason stands once, under "Blatt festhalten" above
          the list, so the rows name one that is read but not shown a second time. */}
      <NetworkSlot visible={false} reason={props.readOnly ? null : undefined}>
        <ScrollEntries
          items={rows}
          pageSize={PAGE_SIZE}
          label={t("list")}
          getKey={(leaf) => leaf.id}
          renderItem={(leaf, index) => (
            <LeafRow
              row={leaf}
              busy={props.busy}
              readOnly={props.readOnly}
              onRemove={() => props.onRemove(leaf, index)}
              comparison={index === 0 ? view.comparison : null}
              held={
                held.has(leaf.id)
                  ? {
                      busy: removal.busy,
                      error: removal.failure?.id === leaf.id ? removal.failure.error : null,
                      onUndo: () => removal.onUndo(leaf),
                    }
                  : undefined
              }
            />
          )}
        />
      </NetworkSlot>
    </Stack>
  );
}
