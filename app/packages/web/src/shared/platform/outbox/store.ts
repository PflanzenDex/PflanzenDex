// The entries that wait on the device (US-QS-30): one storage item per entry, under the account that made it, so two tabs
// never rewrite each other's list. Plain data only: no token, no function, no body with a secret. Where the storage cannot
// keep an entry, it waits in memory and nothing is dropped (P-10).
import type { BufferedRequest } from "@/shared/data/api";

export type Entry = {
  /** The shape of the item. A newer shape is still read: request and label are what a delivery needs. */
  v: number;
  /** When it was logged (milliseconds), the order of delivery. */
  at: number;
  request: BufferedRequest;
  /** What the keeper reads about it; empty for a silent write. */
  label: string;
  /** The day it was logged, sent with it where the operation records a day. */
  date?: string | undefined;
  /** The server refused it, with this code: shown until the keeper dismisses it. */
  refused?: string | undefined;
  /** A send was tried: the server may have it already. */
  attempted?: boolean | undefined;
};

export type Stored = Entry & { id: string };

export const PREFIX = "pflanzendex.outbox:";
/** Fields of a body that are never written to the device (invitation codes, tokens, a push endpoint). */
const SECRET_FIELDS = ["code", "token", "secret", "endpoint"];

const memory = new Map<string, Entry>();
const listeners = new Set<() => void>();
let version = 0;

/** Tells the views that the entries changed, here or in another tab. */
export function changed(): void {
  version += 1;
  for (const listener of listeners) listener();
}
export function onChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export const storeVersion = () => version;

const prefixOf = (sub: string) => `${PREFIX}${encodeURIComponent(sub)}:`;
export const entryId = (sub: string, key: string) => `${prefixOf(sub)}${key}`;

const hasSecret = (body: unknown): boolean =>
  typeof body === "object" && body !== null && SECRET_FIELDS.some((field) => field in body);

/** Keeps the entry. `false`: it is only in memory, so it is lost when the app closes. */
export function save(id: string, entry: Entry): boolean {
  let kept = false;
  if (!hasSecret(entry.request.body)) {
    try {
      window.localStorage.setItem(id, JSON.stringify(entry));
      kept = true;
    } catch {
      // Full or blocked storage: the entry waits in memory, and the note says to keep the app open.
    }
  }
  if (kept) memory.delete(id);
  else memory.set(id, entry);
  changed();
  return kept;
}

export const isKept = (id: string): boolean => !memory.has(id);

/**
 * The refusal of a friend code creation that an earlier version kept: its code shows only once, in the view that asked for it,
 * so it is never sent; the keeper reads that the link was not created until the notice is dismissed (P-10).
 */
export const FRIEND_LINK = "outbox.friend_link";
const makesFriendCode = (request: BufferedRequest) =>
  request.method === "POST" && request.url.endsWith("/friends/invitations");

/** The item as far as it can be read; anything without a request and its key is not an entry. */
function parse(raw: string | null): Entry | undefined {
  try {
    const item = JSON.parse(raw ?? "null") as Partial<Entry> | null;
    const request = item?.request;
    if (typeof request?.url !== "string" || typeof request.method !== "string") return undefined;
    if (typeof request.key !== "string") return undefined;
    const entry = {
      ...item,
      v: item?.v ?? 1,
      at: item?.at ?? 0,
      label: item?.label ?? "",
      request,
    };
    return makesFriendCode(request) ? { ...entry, refused: FRIEND_LINK } : entry;
  } catch {
    return undefined;
  }
}

export function read(id: string): Stored | undefined {
  let entry = memory.get(id);
  if (!entry) {
    try {
      entry = parse(window.localStorage.getItem(id));
    } catch {
      // Blocked storage holds no entries.
    }
  }
  return entry && { ...entry, id };
}

function storedIds(prefix: string): string[] {
  try {
    return Object.keys(window.localStorage).filter((key) => key.startsWith(prefix));
  } catch {
    return [];
  }
}

const idsOf = (prefix: string): string[] => [
  ...new Set([...storedIds(prefix), ...[...memory.keys()].filter((id) => id.startsWith(prefix))]),
];

/** The entries of one account in the order they were logged. */
export const list = (sub: string): Stored[] =>
  idsOf(prefixOf(sub))
    .map(read)
    .filter((entry) => entry !== undefined)
    .sort((a, b) => a.at - b.at);

function erase(id: string): void {
  memory.delete(id);
  try {
    window.localStorage.removeItem(id);
  } catch {
    // Blocked storage holds no entries.
  }
}

export function remove(id: string): void {
  erase(id);
  changed();
}

function dropPrefix(prefix: string): void {
  for (const id of idsOf(prefix)) erase(id);
  changed();
}

/** The keeper signed out, or the demo ended: the account's entries go (US-QS-30). */
export const dropAll = (sub: string): void => dropPrefix(prefixOf(sub));

/** Every entry of every account, for tests. */
export const forgetAll = (): void => dropPrefix(PREFIX);
