import { readSessionStored, removeSessionStored, writeSessionStored } from "./storage";

/**
 * The invitation link of a friend code (US-SOZ-01 IL-1 to IL-9, DS-10: device APIs only here). The link carries the code
 * only in the fragment of the address: a browser sends no fragment to a server and puts none in a referrer (IL-2). The app
 * takes the fragment off the address and the history entry as its first act (`keepFriendLink`, `main.tsx`), before any
 * request, and keeps the code for this browser session only (`sessionStorage`; a copy in memory, for a browser that refuses
 * storage), so a sign-in, an access invitation or the confirmation of the email address finds it again (IL-7). The code goes
 * when the request is sent, refused, or the field is cleared, and with the session (IL-8, `forgetFriendCode`).
 */

/** The page a link opens: "Freunde". */
export const FRIEND_LINK_PATH = "/friends";
const FRAGMENT = "friend-code";
const KEY = "pflanzendex.friend_link";
/** The longest code the request takes (`friend.request`): a longer one is cut, and the server refuses it as unknown. */
const MAX_LENGTH = 200;

/** `open`: the layer "Freund hinzufügen" still has to open for this code (once per link, IL-6). */
type Kept = { code: string; open: boolean };

/** `undefined`: not read from the session storage yet; `null`: nothing kept. */
let memory: Kept | null | undefined;
/** The field "Freundescode" holds text: a link that arrives now must not overwrite it (IL-6). */
let fieldUsed = false;
const listeners = new Set<() => void>();

const parse = (raw: string | undefined): Kept | null => {
  try {
    const kept = JSON.parse(raw ?? "null") as Partial<Kept> | null;
    return typeof kept?.code === "string" && kept.code !== ""
      ? { code: kept.code, open: kept.open === true }
      : null;
  } catch {
    return null;
  }
};

const read = (): Kept | null =>
  memory === undefined ? (memory = parse(readSessionStored(KEY))) : memory;

function write(kept: Kept): void {
  memory = kept;
  writeSessionStored(KEY, JSON.stringify(kept));
}

const notify = () => listeners.forEach((listener) => listener());

/** The code as typed from a screen: groups of four when it has the 24 characters of a friend code, else as it came. */
export function groupedFriendCode(code: string): string {
  const plain = code.replace(/[\s-]/g, "").toUpperCase();
  return /^[0-9A-Z]{24}$/.test(plain) ? (plain.match(/.{4}/g) ?? []).join("-") : code.trim();
}

/** The link of a code on the app address `origin`: the code only in the fragment, none in the path or the query (IL-2). */
export const friendLinkFor = (origin: string, code: string): string =>
  `${origin}${FRIEND_LINK_PATH}#${FRAGMENT}=${encodeURIComponent(code.replace(/[\s-]/g, ""))}`;

/**
 * Takes the code of a link off the address: the fragment leaves the address and the history entry (replaced, not
 * added; the entry keeps its state) and the code is kept. Another fragment of the app is left alone. Nothing is
 * requested, logged or reported here (IL-6, IL-9).
 */
export function keepFriendLink(): void {
  const params = new URLSearchParams(window.location.hash.slice(1));
  if (!params.has(FRAGMENT)) return;
  const { pathname, search } = window.location;
  window.history.replaceState(window.history.state, "", pathname + search);
  const code = (params.get(FRAGMENT) ?? "").trim().slice(0, MAX_LENGTH);
  // A link that arrives while the field holds text is ignored, and its fragment is gone from the address all the same (IL-6).
  if (code === "" || fieldUsed) return;
  write({ code: groupedFriendCode(code), open: true });
  notify();
}

/** Keeps the code of the link this page opened with and of every link opened in it later (`hashchange`); returns the stop. */
export function startFriendLink(): () => void {
  keepFriendLink();
  window.addEventListener("hashchange", keepFriendLink);
  return () => window.removeEventListener("hashchange", keepFriendLink);
}

/** The kept code, or `null`. */
export const keptFriendCode = (): string | null => read()?.code ?? null;

/** Whether a kept code still waits for the layer to open: the start page then leads to "Freunde" (US-SOZ-01 IL-7). */
export const friendLinkPending = (): boolean => read()?.open === true;

/** Whether the layer has to open for the kept code; asked once per link, the answer is yes only the first time (IL-6). */
export function takeOpenRequest(): boolean {
  const kept = read();
  if (!kept?.open) return false;
  write({ ...kept, open: false });
  return true;
}

/** Deletes the kept code: when the request is sent or refused, the field is cleared or the person signs out (IL-8). */
export function forgetFriendCode(): void {
  const had = read() !== null;
  memory = null;
  removeSessionStored(KEY);
  if (had) notify();
}

/**
 * Tells the store whether the field "Freundescode" holds text, so a later link never overwrites what the person typed or
 * pasted (US-SOZ-01 IL-6); the form sets it while it is open.
 */
export function setFriendCodeFieldUsed(used: boolean): void {
  fieldUsed = used;
}

/**
 * Takes the kept code away for a sign-out that may still fail; the returned function puts it back (US-SOZ-01 IL-8): a
 * sign-out that did not start leaves the person signed in, with the link they brought.
 */
export function detachFriendCode(): () => void {
  const saved = read();
  forgetFriendCode();
  return () => {
    if (!saved || read() !== null) return;
    write(saved);
    notify();
  };
}

/** Calls `listener` when a code is kept or forgotten; returns the stop. */
export function subscribeFriendCode(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
