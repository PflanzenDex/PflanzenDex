// Sends what waits (US-QS-30): in the order it was logged, each entry once under its own repeat key, under the account that
// made it (US-QS-07, P-04). Two tabs take turns under a Web Lock; without it the repeat key makes a double send harmless.
import { errorText } from "@/shared/lib/error-text";
import { call, isKeyConflict, isUnanswered, type Response } from "@/shared/data/api";
import { list, read, remove, save, type Stored } from "./store";
import { currentSub, settle, state, waiterOf, waitingIds } from "./state";
import { bare, showResult, showWaiting, ui } from "./note";

const LOCK = "pflanzendex-outbox";
/** Older than this an entry is not sent: the server forgets a repeat key after 90 days. */
const MAX_AGE_MS = 60 * 24 * 60 * 60 * 1000;
/** Refusals that pass by themselves: the entry stays and so do the ones behind it. */
const LATER = new Set(["request.rate_limited", "system.database_unavailable"]);
const EXPIRED = "outbox.expired";
const NOT_SENT: Response<unknown> = {
  ok: false,
  error: { code: EXPIRED, text: ui("expired") },
};

/** A hook whose entry another tab handled learns it from the storage. */
export function settleHandled(): number {
  let handled = 0;
  for (const id of waitingIds()) {
    const entry = read(id);
    if (entry && !entry.refused) continue;
    const code = entry?.refused;
    handled += 1;
    settle(
      id,
      code ? { ok: false, error: { code, text: errorText(code) } } : { ok: true, value: undefined },
    );
  }
  return handled;
}

async function send({ request, date }: Stored, token: string) {
  const { method, url, body, key } = request;
  const dated = date ? { ...(body as object), date } : body;
  const reply = await call<unknown>(fetch, url, token, { method, body: dated, key });
  // The first send of this key had no added day (it was made online and its answer was lost): repeat it as it was.
  if (!reply.ok && date && isKeyConflict(reply.error))
    return call<unknown>(fetch, url, token, { method, body, key });
  return reply;
}

/** The answer of one entry, or `undefined` when it has to wait: nothing behind it is sent before it. */
async function deliverOne(sub: string, entry: Stored): Promise<Response<unknown> | undefined> {
  const { id, ...item } = entry;
  const getToken = waiterOf(id)?.token ?? state.sender?.token;
  const token = await getToken?.();
  // The account is read again after the token: a sign-in in between must not send it.
  if (!token || currentSub() !== sub) return undefined;
  save(id, { ...item, attempted: true });
  state.sending = id;
  const reply = await send(entry, token);
  state.sending = undefined;
  if (!reply.ok && (isUnanswered(reply.error) || LATER.has(reply.error.code))) return undefined;
  return reply;
}

/** Keeps a refused entry that has a name until the keeper dismisses it; everything else is done. */
function finish(entry: Stored, reply: Response<unknown>): void {
  const { id, ...item } = entry;
  if (reply.ok || !item.label) remove(id);
  else save(id, { ...item, attempted: true, refused: reply.error.code });
  settle(id, reply);
}

type Tally = { sent: string[]; refused: Set<string>; count: number };

function count(tally: Tally, entry: Stored, reply: Response<unknown>): void {
  tally.count += 1;
  // A refused entry with a name shows as a notice of its own; a silent one is said here (P-10).
  if (!reply.ok) {
    if (!entry.label) tally.refused.add(ui("refused", { error: errorText(reply.error.code) }));
  } else if (entry.label) tally.sent.push(entry.label);
}

async function drain(sub: string, tally: Tally): Promise<void> {
  const seen = new Set<string>();
  for (;;) {
    const entry = list(sub).find((e) => !e.refused && !seen.has(e.id));
    if (!entry) return;
    seen.add(entry.id);
    const old = Date.now() - entry.at > MAX_AGE_MS;
    const reply = old ? NOT_SENT : await deliverOne(sub, entry);
    if (!reply) return;
    finish(entry, reply);
    count(tally, entry, reply);
  }
}

function report(sub: string, { sent, refused, count: handled }: Tally): void {
  if (handled === 0) return showWaiting(sub);
  state.sender?.delivered?.();
  const [only] = sent;
  const done =
    sent.length > 1
      ? ui("many", { n: sent.length })
      : only === undefined
        ? ""
        : ui("one", { text: bare(only) });
  if (done || refused.size > 0) showResult([done, ...refused].filter(Boolean), sub);
  else showWaiting(sub);
}

async function run(): Promise<void> {
  const elsewhere = settleHandled();
  const sub = currentSub();
  if (sub === undefined) return showWaiting(undefined);
  const tally: Tally = { sent: [], refused: new Set(), count: 0 };
  await drain(sub, tally);
  report(sub, tally);
  if (elsewhere > 0 && tally.count === 0) state.sender?.delivered?.();
}

const locked = (): Promise<unknown> =>
  navigator.locks ? navigator.locks.request(LOCK, run) : run();

let running: Promise<void> | undefined;
let again = false;

/** One delivery at a time; a call during one runs once more after it. */
export function deliverBuffered(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    do {
      again = false;
      await locked();
    } while (again);
  })().finally(() => {
    running = undefined;
  });
  return running;
}

export function resetDelivery(): void {
  running = undefined;
  again = false;
}
