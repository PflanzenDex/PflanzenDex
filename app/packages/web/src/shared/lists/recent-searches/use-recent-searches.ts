import { useCallback } from "react";
import { useAccountId } from "@/shared/data";
import { useUndo, type Held } from "@/shared/feedback/undo-row/use-undo";
import { useAnnounce } from "@/shared/platform/announcer/context";
import {
  forgetSearch,
  putBack,
  readRecentSearches,
  rememberSearch,
  restoreAllSearches,
  restoreSearch,
  searchKey,
  writeRecentSearches,
} from "@/shared/platform/browser/recent-searches/recent-searches";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./recent-searches.de.json";

const ui = texts(table);

/**
 * What one undo window holds: one removed query with the keys that stood before it, or all of them ("Alle löschen").
 * `hidden` are the queries removed one by one before that: their rows wait while "all" is held.
 */
type Gone =
  | { kind: "one"; query: string; before: readonly string[] }
  | { kind: "all"; queries: readonly string[]; hidden: readonly string[] };

/** The key of the "Alle löschen" window: no query has it, an empty one is never saved. */
export const ALL = "";

export type RecentRow = { key: string; query: string; kind: "kept" | "gone" | "all" };

/** The stored queries, and each removed one at the place where it stood while its undo window runs (SG-FEED-03). */
function rowsOf(kept: readonly string[], held: readonly Held<Gone>[]): RecentRow[] {
  const items = held.map((h) => h.item);
  const all = items.find((item) => item.kind === "all");
  const keptKeys = new Set(kept.map(searchKey));
  const gone = new Set<string>();
  let queries = kept;
  for (const item of items) {
    // A query that was searched again stands as a kept entry, not as a removed one.
    if (item.kind !== "one" || keptKeys.has(searchKey(item.query))) continue;
    if (all?.hidden.includes(searchKey(item.query))) continue;
    queries = putBack(queries, item.query, item.before);
    gone.add(searchKey(item.query));
  }
  const rows = queries.map((query): RecentRow => {
    const key = searchKey(query);
    return { key, query, kind: gone.has(key) ? "gone" : "kept" };
  });
  return all ? [...rows, { key: ALL, query: "", kind: "all" }] : rows;
}

/** A hit of this query was opened: it becomes the newest recent search of the account (US-ENT-13). */
export function useRememberSearch(): (query: string) => void {
  const account = useAccountId();
  return useCallback(
    (query: string) => {
      if (account !== undefined) rememberSearch(account, query);
    },
    [account],
  );
}

/** The rows of the list and what they do: remove one, remove all, and the undo of each for 8 s. */
export function useRecentSearches() {
  const account = useAccountId();
  const announce = useAnnounce();
  const { held, hold, release } = useUndo<Gone>();
  // Read on each render: a host remembers a query between two renders of this list.
  const kept = account === undefined ? [] : readRecentSearches(account);
  const rows = rowsOf(kept, held);
  const holdAs = (key: string, item: Gone, result: string) =>
    hold([{ key, group: key, item, index: 0, undoable: true }], result);

  const remove = ({ key, query }: RecentRow) => {
    if (account === undefined) return;
    const before = rows.slice(
      0,
      rows.findIndex((row) => row.key === key),
    );
    forgetSearch(account, query);
    holdAs(
      key,
      { kind: "one", query, before: before.map((row) => row.key) },
      ui("removed", { query }),
    );
  };

  const removeAll = () => {
    if (account === undefined) return;
    // A second "Alle löschen" within the window holds the queries of both, the newer ones first.
    const open = held.map((h) => h.item).find((item) => item.kind === "all");
    const queries = [...kept, ...(open?.queries ?? []).filter((q) => !kept.includes(q))];
    const hidden = held.filter((h) => h.key !== ALL).map((h) => h.key);
    writeRecentSearches(account, []);
    holdAs(ALL, { kind: "all", queries, hidden }, ui("allRemoved"));
  };

  const undo = (key: string) => {
    const item = held.find((h) => h.key === key)?.item;
    if (account === undefined || !item) return;
    const refusal =
      item.kind === "one"
        ? restoreSearch(account, item.query, item.before)
        : restoreAllSearches(account, item.queries);
    // Nothing written, nothing called restored: the row waits out its window and the reason is said (P-10).
    if (refusal) return announce?.announce(refusal.text);
    release(key);
    announce?.announce(ui("restored"));
  };

  return { rows, remove, removeAll, undo };
}
