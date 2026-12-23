import { accountRefusal } from "@/shared/data/write-action/tab-account/tab-account";
import { readStored, removeStored, writeStored } from "../storage";
import { recentSearchesKey } from "./forget-recent-searches";

/**
 * The catalog searches of one account that led to an opened hit, newest first (US-ENT-13). Kept on this device only and
 * never sent anywhere (P-05).
 */
const MAX_SEARCHES = 5;

/** Two queries are one entry when they differ only in case or in outer spaces. */
export const searchKey = (query: string): string => query.trim().toLocaleLowerCase("de");

const without = (list: readonly string[], query: string): string[] =>
  list.filter((other) => searchKey(other) !== searchKey(query));

const has = (list: readonly string[], query: string): boolean =>
  list.some((other) => searchKey(other) === searchKey(query));

/** A record that is damaged or has another shape is no list; a second spelling of one query is dropped. */
export function readRecentSearches(account: string): string[] {
  let stored: unknown;
  try {
    stored = JSON.parse(readStored(recentSearchesKey(account)) ?? "[]");
  } catch {
    return [];
  }
  if (!Array.isArray(stored)) return [];
  const list: string[] = [];
  for (const query of stored)
    if (typeof query === "string" && query.trim() && !has(list, query)) list.push(query);
  return list.slice(0, MAX_SEARCHES);
}

export function writeRecentSearches(account: string, queries: readonly string[]): void {
  const key = recentSearchesKey(account);
  if (queries.length === 0) removeStored(key);
  else writeStored(key, JSON.stringify(queries.slice(0, MAX_SEARCHES)));
}

/**
 * A tab whose account signed out, or made room for another one, in a second tab adds nothing back (P-04, P-05). The
 * refusal is the answer, so that nothing is reported as done that was not written (P-10).
 */
function add(account: string, queries: readonly string[]) {
  const refusal = accountRefusal();
  if (!refusal) writeRecentSearches(account, queries);
  return refusal;
}

/** The query of an opened hit moves to the top, in the spelling typed last; the oldest entry beyond 5 goes. */
export function rememberSearch(account: string, query: string): void {
  const text = query.trim();
  if (text) add(account, [text, ...without(readRecentSearches(account), text)]);
}

export function forgetSearch(account: string, query: string): void {
  writeRecentSearches(account, without(readRecentSearches(account), query));
}

/** `query` back in `list`: after the last entry that stood before it (`before`, by key), else at the start. */
export function putBack(
  list: readonly string[],
  query: string,
  before: readonly string[],
): string[] {
  const rest = without(list, query);
  const at = rest.reduce((end, other, i) => (before.includes(searchKey(other)) ? i + 1 : end), 0);
  return [...rest.slice(0, at), query, ...rest.slice(at)];
}

/** The undo of one removal: back at its place. A list that filled up meanwhile drops its oldest other entry. */
export function restoreSearch(account: string, query: string, before: readonly string[]) {
  const list = putBack(readRecentSearches(account), query, before);
  if (list.length > MAX_SEARCHES) {
    const oldestOther = list.at(-1) === query ? list.length - 2 : list.length - 1;
    list.splice(oldestOther, 1);
  }
  return add(account, list);
}

/** The undo of "Alle löschen": the removed queries in their order, after anything searched since. */
export function restoreAllSearches(account: string, queries: readonly string[]) {
  const since = readRecentSearches(account);
  return add(account, [...since, ...queries.filter((query) => !has(since, query))]);
}
