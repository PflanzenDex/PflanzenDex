// What the buffer says (US-QS-10, US-QS-30): one note in the shell's banner, also read to screen readers. A state that still
// waits stays; a result goes after a while.
import { isOnline } from "@/shared/platform/browser/network";
import { texts } from "@/shared/lib/text-rules/texts";
import { isKept, list } from "./store";
import { state } from "./state";
import table from "./outbox.de.json";

export const ui = texts(table);

/** How long the result of a delivery stays on screen. */
const RESULT_MS = 30_000;
/** How many waiting entries the note names before it counts the rest. */
const NAMED = 3;

/** A label without its closing full stop, for a sentence that goes on or brings its own. */
export const bare = (label: string): string => label.replace(/\.+$/, "");

/** The names of several entries: the first ones spelled out, the rest counted. */
export function listNames(labels: readonly string[]): string {
  const named = labels.slice(0, NAMED).map(bare).join(", ");
  const rest = labels.length - NAMED;
  return rest > 0 ? ui("names.more", { names: named, n: rest }) : named;
}

let hide: ReturnType<typeof setTimeout> | undefined;
let waitingSaid = "";

export function say(text: string, stays: boolean): void {
  clearTimeout(hide);
  const announce = state.sender?.announce;
  announce?.(text, text);
  if (!stays) hide = setTimeout(() => announce?.("", null), RESULT_MS);
}

/**
 * The text of the entries of an account that still wait, empty when none is named. `retries`: the app sends them again by
 * itself while the server does not answer; a view without delivery says instead when they go out.
 */
export function waitingText(sub: string | undefined, retries = true): string {
  const waiting = sub === undefined ? [] : list(sub).filter((e) => !e.refused && e.label);
  const [first] = waiting;
  if (!first) return "";
  const names = listNames(waiting.map((e) => e.label));
  const values = { n: waiting.length, text: bare(first.label), names };
  const key = waiting.length > 1 ? "Many" : "";
  const unsent = retries ? "waiting" : "held";
  const main = ui(isOnline() ? `${unsent}${key}` : `offline${key}`, values);
  return waiting.every((e) => isKept(e.id)) ? main : `${main} ${ui("keepOpen")}`;
}

/** Shows the waiting entries, or takes a waiting note away once nothing of this account waits. Says nothing twice. */
export function showWaiting(sub: string | undefined, again = false): void {
  const text = waitingText(sub);
  if (text === waitingSaid && !again) return;
  if (text) say(text, true);
  else if (waitingSaid) {
    clearTimeout(hide);
    state.sender?.announce("", null);
  }
  waitingSaid = text;
}

/** The result of a delivery: what was sent or refused, and what still waits. */
export function showResult(parts: readonly string[], sub: string | undefined): void {
  const waiting = waitingText(sub);
  say([...parts, waiting].filter(Boolean).join(" "), waiting !== "");
  waitingSaid = waiting;
}

export function resetNote(): void {
  clearTimeout(hide);
  waitingSaid = "";
}
