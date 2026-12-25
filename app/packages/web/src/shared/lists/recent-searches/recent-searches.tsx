import { useLayoutEffect, useRef, type Ref, type RefObject } from "react";
import { X } from "lucide-react";
import { UndoRow } from "@/shared/feedback/undo-row/undo-row";
import { HAIRLINE } from "@/shared/lists/grouped-list/group-classes";
import { ROW_ACTION } from "@/shared/lists/grouped-list/row-classes";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { Button } from "@/shared/ui/button";
import { cn } from "@/shared/lib/utils";
import { texts } from "@/shared/lib/text-rules/texts";
import { ALL, useRecentSearches } from "./use-recent-searches";
import table from "./recent-searches.de.json";

export { useRememberSearch } from "./use-recent-searches";

const ui = texts(table);

const keyboard = () => document.documentElement.dataset.input === "keyboard";
const focusLost = () => document.activeElement === null || document.activeElement === document.body;

/** A saved query: a tap on it searches again, the button beside it removes it (SG-LIST-03). */
function KeptRow(props: {
  query: string;
  onPick: () => void;
  onRemove: () => void;
  removeRef: Ref<HTMLButtonElement>;
}) {
  return (
    <li className={cn(HAIRLINE, "flex items-center")}>
      <div className="min-w-0 flex-1">
        <GroupedRow bare hasAction title={props.query} onClick={props.onPick} />
      </div>
      <div className={cn("flex items-center py-1 pr-3", ROW_ACTION)}>
        <Button
          ref={props.removeRef}
          type="button"
          variant="ghost"
          size="icon"
          aria-label={ui("remove", { query: props.query })}
          onClick={props.onRemove}
        >
          <X aria-hidden="true" className="size-4" />
        </Button>
      </div>
    </li>
  );
}

/** A removed entry in its place for the undo window. When it goes while it holds the focus, the focus moves on. */
function GoneRow(props: {
  result: string;
  subject: string;
  onUndo: () => void;
  field: RefObject<HTMLInputElement | null>;
}) {
  const row = useRef<HTMLLIElement>(null);
  const { field } = props;
  useLayoutEffect(() => {
    const el = row.current;
    const input = field.current;
    return () => {
      if (!el?.contains(document.activeElement)) return;
      const next = (el.nextElementSibling ?? el.previousElementSibling)?.querySelector("button");
      // After the commit, and only if the row left the page: React also runs this clean-up on a row that stays.
      queueMicrotask(() => {
        if (el.isConnected || !focusLost()) return;
        if (next?.isConnected) next.focus();
        // A text field takes the focus from a keyboard user only: after a tap it would open the phone's keyboard.
        else if (keyboard()) input?.focus({ preventScroll: true });
      });
    };
  }, [field]);
  return (
    <li ref={row} className={cn(HAIRLINE, "px-4 py-1")}>
      <UndoRow result={props.result} subject={props.subject} onUndo={props.onUndo} ownsFocus />
    </li>
  );
}

/**
 * The recent catalog searches under the empty search field (US-ENT-13, SG-SEARCH-04): at most 5, newest first, one list
 * for each account on this device. An entry is saved with `useRememberSearch` when a hit of its query is opened. A removed
 * entry leaves "<result> · Rückgängig" in its place for 8 s (SG-FEED-03). Keep it mounted while the field holds text
 * (`shown={false}`), so a running undo stays.
 */
export function RecentSearches(props: {
  shown: boolean;
  /** The heading level under the title of the host. */
  level: 2 | 3;
  /** A tap on an entry: the host puts the query into its field. */
  onPick: (query: string) => void;
  /** The search field, for the focus that this list would otherwise lose. */
  field: RefObject<HTMLInputElement | null>;
}) {
  const { rows, remove, removeAll, undo } = useRecentSearches();
  // The control that gets the focus back after an undo: the key of the entry, or `ALL`.
  const back = useRef<string | null>(null);
  const takeBack = (key: string) => (control: HTMLButtonElement | null) => {
    if (!control || back.current !== key) return;
    back.current = null;
    if (focusLost()) control.focus();
  };
  const undoAt = (key: string) => {
    back.current = key;
    undo(key);
  };
  const pick = (query: string) => {
    props.onPick(query);
    // The tapped row leaves with the list. A keyboard user goes on in the field; after a tap the keyboard stays down.
    if (keyboard()) props.field.current?.focus();
  };
  if (!props.shown || rows.length === 0) return null;
  const clearAll = rows.some((row) => row.kind === "kept") ? (
    <Button ref={takeBack(ALL)} type="button" variant="plain" size="sm" onClick={removeAll}>
      {ui("removeAll")}
    </Button>
  ) : undefined;
  return (
    <GroupedList label={ui("title")} level={props.level} action={clearAll}>
      {rows.map((row) =>
        row.kind === "kept" ? (
          <KeptRow
            key={row.key}
            query={row.query}
            onPick={() => pick(row.query)}
            onRemove={() => remove(row)}
            removeRef={takeBack(row.key)}
          />
        ) : (
          <GoneRow
            key={`gone-${row.key}`}
            result={row.kind === "all" ? ui("allRemoved") : ui("removed", { query: row.query })}
            subject={row.kind === "all" ? ui("undoAll") : ui("undoOne", { query: row.query })}
            onUndo={() => undoAt(row.key)}
            field={props.field}
          />
        ),
      )}
    </GroupedList>
  );
}
