// The buffer of the writes tapped without a network (US-QS-07, US-QS-10, US-QS-30). An entry is plain data kept on the
// device (`store.ts`); it is sent in order once the network is back (`delivery.ts`) with the repeat key of its action
// (US-QS-03). This chunk loads on first use and with the signed-in frame (DS-08).
import { errorText } from "@/shared/lib/error-text";
import { accountRefusal } from "@/shared/data/write-action/tab-account/tab-account";
import { keptSub } from "@/shared/platform/browser/kept-sign-in";
import { isOnline } from "@/shared/platform/browser/network";
import { newRepeatKey, type QueuedRequest, type Response } from "@/shared/data/api";
import type { Api } from "@/shared/platform/announcer/context";
import { entryId, forgetAll, isKept, list, PREFIX, read, remove, save, changed } from "./store";
import { addWaiter, currentSub, settle, state, waitingIds } from "./state";
import { resetNote, say, showResult, showWaiting, ui } from "./note";
import { deliverBuffered, resetDelivery, settleHandled } from "./delivery";
import { waitingPartner } from "./cancel-pairs";
import { dayOf, repeatOf, twinOf } from "./repeat";

export { deliverBuffered };

/**
 * One write that waits (US-QS-10): the request as plain data (method, URL, body and the repeat-guard key of its action,
 * made when the write was queued), how to get the token, what it says on success and what to do after delivery.
 * `stored` is called once the entry waits, for a caller that does not wait for the delivery. `source` names the form or hook
 * that tapped: the same request from the same source, pressed again while its entry waits, is that one entry (US-QS-10).
 */
export type Write = {
  token: () => Promise<string | undefined>;
  request: QueuedRequest;
  success: string;
  after: () => void;
  stored?: (() => void) | undefined;
  source?: object | undefined;
};

let lastStamp = 0;
let listeners: AbortController | undefined;

/** Delivery starts when the network is back and when the app comes to the foreground; other tabs tell through storage. */
function listen(): void {
  if (listeners) return;
  listeners = new AbortController();
  const { signal } = listeners;
  window.addEventListener("online", () => void deliverBuffered(), { signal });
  document.addEventListener(
    "visibilitychange",
    () => void (document.visibilityState === "visible" && deliverBuffered()),
    { signal },
  );
  window.addEventListener(
    "storage",
    (event) => {
      if (event.key !== null && !event.key.startsWith(PREFIX)) return;
      changed();
      settleHandled();
      showWaiting(currentSub());
    },
    { signal },
  );
}

/**
 * The key a write keeps its entry under: its own key, unless an entry under it already holds another request (a second save
 * of an action whose answer was lost takes the same held key, US-QS-03). A write also gets a key of its own unless the
 * entry under the key is the last waiting one and holds the same request: an earlier entry is never overwritten, and a
 * refused one keeps its notice (US-QS-10, P-10). Neither entry then overwrites the other, and the order of the queue holds.
 */
function keyOf(sub: string, request: QueuedRequest, day: string | undefined): string {
  const id = entryId(sub, request.key);
  const kept = read(id);
  if (kept === undefined) return request.key;
  const last = list(sub).findLast((entry) => !entry.refused);
  const same =
    last?.id === id &&
    kept.request.method === request.method &&
    kept.request.url === request.url &&
    kept.date === day &&
    JSON.stringify(kept.request.body) === JSON.stringify(request.body);
  return same ? request.key : newRepeatKey();
}

/** Keeps the entry and says so. A silent write (no name) says nothing (US-QS-03, P-10). */
function keep(sub: string, write: Write): string {
  const { label } = write.request;
  const { method, url, body } = write.request;
  const day = dayOf(write.request);
  const key = twinOf(sub, write.request, day)?.request.key ?? keyOf(sub, write.request, day);
  const request = { method, url, body, key };
  const id = entryId(sub, key);
  const held = read(id);
  lastStamp = Math.max(Date.now(), lastStamp + 1);
  save(id, {
    v: 1,
    at: held?.at ?? lastStamp,
    request,
    label: label ?? write.success,
    date: held?.date ?? day,
    attempted: held?.attempted,
  });
  return id;
}

/** Takes a waiting write back together with its undo: nothing reaches the server. */
function cancel(partner: string, write: Write, sub: string): Response<unknown> {
  const done: Response<unknown> = { ok: true, value: undefined };
  remove(partner);
  settle(partner, done);
  write.stored?.();
  write.after();
  if (write.success) showResult([write.success], sub);
  return done;
}

/**
 * Holds a write that was tapped without a network and says so as announcement and visible note. The promise settles on
 * delivery with its answer. The tapping hook is freed once the write waits (`stored`), so a save with other input or a
 * form opened again goes on at once (US-QS-10); a repeat of the waiting write adds no entry and never settles (US-QS-03).
 */
export function bufferWrite(to: Api["announce"], write: Write): Promise<Response<unknown>> {
  state.sender = { ...state.sender, announce: to };
  listen();
  // A write of a tab that loaded another account, or without an account to keep it for, is refused (US-QS-07, P-04).
  const sub = keptSub();
  const refused =
    accountRefusal() ??
    (sub === undefined
      ? { code: "access.not_signed_in", text: errorText("access.not_signed_in") }
      : undefined);
  if (refused || sub === undefined) {
    const error = refused ?? { code: "access.not_signed_in", text: "" };
    say(ui("refused", { error: errorText(error.code) }), false);
    return Promise.resolve({ ok: false, error });
  }
  const partner = waitingPartner(sub, write.request);
  if (partner) return Promise.resolve(cancel(partner.id, write, sub));
  if (repeatOf(sub, write)) {
    write.stored?.();
    return new Promise<Response<unknown>>(() => undefined);
  }
  return new Promise<Response<unknown>>((done) => {
    const id = keep(sub, write);
    addWaiter(id, { token: write.token, after: write.after, done, source: write.source });
    write.stored?.();
    if (write.request.label ?? write.success) showWaiting(sub, true);
    else if (!isKept(id)) say(ui("keepOpen"), true);
  });
}

/**
 * The signed-in frame takes the buffer up (US-QS-30): what waits from before is named and, with a network, sent. Returns
 * how to let go.
 */
export function connectOutbox(sender: {
  announce: Api["announce"];
  token: () => Promise<string | undefined>;
  delivered: () => void;
}): () => void {
  state.sender = sender;
  listen();
  if (isOnline()) void deliverBuffered();
  else showWaiting(currentSub(), true);
  return () => {
    if (state.sender === sender) state.sender = undefined;
  };
}

/** For tests: forgets every entry and listener; a hook that still waits is refused. */
export async function resetOutbox(): Promise<void> {
  const refused: Response<unknown> = {
    ok: false,
    error: { code: "access.not_signed_in", text: errorText("access.not_signed_in") },
  };
  for (const id of waitingIds()) if (id !== state.sending) settle(id, refused);
  forgetAll();
  for (let turn = 0; turn < 5; turn++) await new Promise((done) => setTimeout(done, 0));
  for (const id of waitingIds()) settle(id, refused);
  listeners?.abort();
  listeners = undefined;
  state.sender = undefined;
  state.sending = undefined;
  resetDelivery();
  resetNote();
}
