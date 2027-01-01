import { useEffect, useId } from "react";
import type { Candidate, CandidateList } from "@pflanzendex/core";
import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import { useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { useRowPageSize } from "@/shared/patterns/responsive/entry-list/row-page-size";
import { OBJECT_GROUP } from "@/shared/lists/grouped-list/group-classes";
import { GroupedList } from "@/shared/lists/grouped-list/grouped-list";
import { UndoRow } from "@/shared/feedback/undo-row/undo-row";
import { placeHeld, type Held } from "@/shared/feedback/undo-row/use-undo";
import type { PhotoAccess } from "@/shared/platform/browser/use-stored-photo";
import { germanNameOf, namedSpecies, nameInText } from "@/shared/species-name/species-name";
import { plurals, texts } from "@/shared/lib/text-rules/texts";
import table from "../../../wishlist.de.json";
import { WishRow } from "../../rows/wish-row/wish-row";
import { NEW_WISH_LAYER } from "../../layers/wishlist-layers/wishlist-layers";
import { Nachschub } from "../nachschub/nachschub";
import { useAccountId } from "@/shared/data";
import { rememberRestock } from "@/shared/platform/browser/restock-lines/remember-restock-lines";
import { Stack } from "@/shared/patterns/layout/stack/stack";

const t = texts(table);
const plural = plurals(table);

/**
 * The row of a discarded wish stays in its place for the undo window as "Wunsch „Name“ verworfen · Rückgängig" (SG-FEED-01,
 * SG-FEED-03): the wish is gone from the server's list, the row says so and offers the way back. It brings the inset and the
 * 44 px of a list row, as the row of an archived plant does.
 */
function DiscardedRow(props: { c: Candidate; result: string; onUndo: () => void; busy: boolean }) {
  return (
    <div className="flex min-h-11 items-center px-4 py-3">
      <UndoRow
        result={nameInText(props.result, namedSpecies(props.c.name, props.c.german))}
        subject={t("undo.subject", {
          name: germanNameOf(props.c.name, props.c.german) ?? props.c.name,
        })}
        onUndo={props.onUndo}
        busy={props.busy}
      />
    </div>
  );
}

type Rows = {
  held: readonly Held<Candidate>[];
  onUndo: (c: Candidate) => void;
  busy: boolean;
  access: PhotoAccess;
  duplicates: ReadonlySet<string>;
  /** The open wishes in the order the list shows them: the page of one steps through it (US-QS-34). */
  order: readonly string[];
};

function Rows(props: Rows & { items: readonly Candidate[]; label: string; end: number | false }) {
  // The starting value until the layout measures the free height; then the page holds the whole rows that fit (issue 1154).
  const size = useRowPageSize();
  return (
    <ScrollEntries
      items={props.items}
      pageSize={size}
      label={props.label}
      listClassName={OBJECT_GROUP}
      getKey={(c) => c.id}
      end={props.end}
      renderItem={(c) => {
        const hold = props.held.find((h) => h.key === c.id);
        return hold ? (
          <DiscardedRow
            c={c}
            result={hold.result}
            onUndo={() => props.onUndo(c)}
            busy={props.busy}
          />
        ) : (
          <WishRow
            c={c}
            access={props.access}
            duplicate={props.duplicates.has(c.id)}
            order={props.order}
          />
        );
      }}
    />
  );
}

/**
 * The last section: wishes without a target zone (F-0162, Q-110). A wish without a zone does not count towards "Platz", and
 * the section says so in one line above its rows, where the keeper looks for them (P-08, P-09).
 */
function WithoutZone(props: Rows & { items: readonly Candidate[]; end: number }) {
  const heading = useId();
  const { items } = props;
  return (
    <section aria-labelledby={heading} className="min-w-0">
      <Stack dense>
        <h2 id={heading} className="m-0 text-base font-semibold [overflow-wrap:anywhere]">
          {t(items.length === 1 ? "unknown.label.one" : "unknown.label.other", {
            count: String(items.length),
          })}
        </h2>
        <p className="m-0 text-sm text-muted-foreground">{t("unknown.line")}</p>
        <Rows {...props} label={t("unknown.label.other", { count: String(items.length) })} />
      </Stack>
    </section>
  );
}

/**
 * The list of the wishes (F-0161, F-0162, F-0165): without a wish the empty state stands alone; otherwise the Nachschub row
 * (only while a zone is short), the ranked wishes as one group of object rows under their count, and last the wishes without a zone. A wish
 * that was just discarded keeps its place as an undo row for 8 seconds (`held`).
 */
export function Candidates(props: {
  list: CandidateList;
  held: readonly Held<Candidate>[];
  onUndo: (c: Candidate) => void;
  busy: boolean;
  /** How the stored pictures of the wishes are fetched privately (US-WUN-04, P-05). */
  access: PhotoAccess;
}) {
  const { list, held } = props;
  const { openLayer } = useLayer(NEW_WISH_LAYER);
  const all = placeHeld(list.candidates, held, (c) => c.id);
  // Without a wish there is no restock card, so the next loading picture draws none (issue 3139).
  const none = all.length === 0;
  const account = useAccountId();
  useEffect(() => {
    if (none) rememberRestock(account, []);
  }, [account, none]);
  if (none)
    return (
      <EmptyState
        title={t("empty.title")}
        description={t("empty.description")}
        action={{
          label: t("empty.action"),
          onClick: (event) => openLayer(event.currentTarget),
        }}
      />
    );
  const unknown = all.filter((c) => c.priority.kind === "zone_unknown");
  const ranked = all.filter((c) => c.priority.kind !== "zone_unknown");
  const open = list.candidates.filter((c) => c.priority.kind !== "zone_unknown").length;
  const rows: Rows = {
    held,
    onUndo: props.onUndo,
    busy: props.busy,
    access: props.access,
    duplicates: new Set(list.duplicates.map((d) => d.id)),
    // Ranked first, then those without a zone, as below. A discarded wish in its undo row is not in the server's list.
    order: [...ranked, ...unknown]
      .filter((c) => !held.some((h) => h.key === c.id))
      .map((c) => c.id),
  };
  return (
    <>
      <Nachschub replenishment={list.replenishment} />
      {ranked.length > 0 ? (
        // The heading counts the open wishes it lists, so nothing under the title does (US-QS-32, issue 3070).
        <GroupedList free sticky="page" level={2} label={plural.counted("open", open)}>
          <Rows
            {...rows}
            items={ranked}
            label={t("candidates.label")}
            end={unknown.length > 0 ? false : all.length}
          />
        </GroupedList>
      ) : null}
      {unknown.length > 0 ? <WithoutZone {...rows} items={unknown} end={all.length} /> : null}
    </>
  );
}
