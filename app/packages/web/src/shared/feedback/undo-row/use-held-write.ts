import { useCallback, useEffect, useRef, useState } from "react";
import { useSay } from "@/shared/platform/announcer/use-say";
import { useWriteAction, type KeyScope, type Response, type WriteOptions } from "@/shared/data";
import { UNDO_MS, type Held } from "./use-undo";

type Token = () => Promise<string | undefined>;
type Item = { readonly id: string };

/** The write that waits for the end of the undo window: what it sends, and how it is said. */
export interface HeldWrite<T extends Item> {
  /** The request that ends the window; the options carry the repeat key and, when the keeper leaves, `keepalive`. */
  send: (token: string, item: T, options: WriteOptions) => Promise<Response<unknown>>;
  /** The key of the action (US-QS-03). */
  scope: (item: T) => KeyScope;
  /** A refusal code that means the write is done already. */
  done?: string;
  /** The word of the row, and what the live region hears on holding and on undoing. */
  result: string;
  said: (item: T) => string;
  undone: (item: T) => string;
}

/** A record in its undo window and the timer that ends the window. */
type Queued<T> = { item: T; timer: ReturnType<typeof setTimeout> };
type Send<T> = (item: T, leaving: boolean) => void;

/** Sends with `keepalive`, so the request outlives a page that is being left (US-QS-32). */
const keepAlive: typeof fetch = (input, init) => fetch(input, { ...init, keepalive: true });

/** The write was announced when it was held, so the real request says nothing more. */
const quiet = () => undefined;

/**
 * The real requests, one after the other (the write hook takes one request at a time). A record that was sent stays in
 * `sent`, hidden from the lists, until a reload no longer lists it; a refused one comes back and its refusal stays visible
 * (P-10).
 */
function useSender<T extends Item>(token: Token, onWritten: () => void, held: HeldWrite<T>) {
  const write = useWriteAction(token, onWritten, quiet);
  const [sent, setSent] = useState<readonly string[]>([]);
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const run: Send<T> = (item, leaving) => {
    setSent((list) => [...list, item.id]);
    chain.current = chain.current.then(async () => {
      let ok = false;
      await write.run(
        async (tok, options) => {
          const fetchFn = leaving ? keepAlive : options.fetchFn;
          const r = await held.send(tok, item, { ...options, fetchFn });
          ok = r.ok || r.error.code === held.done;
          return r;
        },
        held.said(item),
        held.scope(item),
      );
      if (!ok) setSent((list) => list.filter((id) => id !== item.id));
    });
  };
  // The timers and the flush read the latest `run`, so a render in between does not leave them with an old one.
  const latest = useRef(run);
  useEffect(() => {
    latest.current = run;
  });
  const send = useCallback<Send<T>>((item, leaving) => latest.current(item, leaving), []);
  return { write, sent, setSent, send };
}

/**
 * The undo windows (SG-FEED-03): a held record waits `UNDO_MS` in its row as "<result> · Rückgängig". The undo needs no
 * request, the end of the window sends the write, and `flush` ends every window at once.
 */
function useWindows<T extends Item>(send: Send<T>, words: HeldWrite<T>) {
  const say = useSay();
  const [held, setHeld] = useState<readonly Held<T>[]>([]);
  const queue = useRef(new Map<string, Queued<T>>());
  const drop = useCallback((id: string) => {
    const queued = queue.current.get(id);
    if (!queued) return null;
    clearTimeout(queued.timer);
    queue.current.delete(id);
    setHeld((list) => list.filter((h) => h.key !== id));
    return queued.item;
  }, []);
  const flush = useCallback(
    (leaving: boolean) => {
      for (const id of [...queue.current.keys()]) {
        const item = drop(id);
        if (item) send(item, leaving);
      }
    },
    [drop, send],
  );
  const remove = (item: T, index: number) => {
    const entry: Held<T> = {
      key: item.id,
      group: item.id,
      item,
      index,
      result: words.result,
      undoable: true,
    };
    const timer = setTimeout(() => {
      const gone = drop(item.id);
      if (gone) send(gone, false);
    }, UNDO_MS);
    queue.current.set(item.id, { item, timer });
    setHeld((list) => [...list.filter((h) => h.key !== item.id), entry]);
    say(words.said(item));
  };
  const undo = (id: string) => {
    const item = drop(id);
    if (item) say(words.undone(item));
  };
  return { held, remove, undo, flush };
}

/**
 * A write that waits for the end of its undo window (US-QS-32, SG-FEED-03, Q-102, Q-122), for an operation that has no undo
 * on the server. The record leaves the lists and counts at once, and its row says "<result> · Rückgängig" for `UNDO_MS`; the
 * request is sent only when the window ends or the keeper leaves the page. `items` are the records the page has loaded: a
 * sent record stays `hidden` until the reload no longer lists it.
 */
export function useHeldWrite<T extends Item>(
  token: Token,
  onWritten: () => void,
  write: HeldWrite<T>,
  items: readonly T[],
) {
  const { write: action, sent, setSent, send } = useSender(token, onWritten, write);
  const { held, remove, undo, flush } = useWindows(send, write);
  // Leaving the page or closing the tab ends every window at once: what the keeper chose is sent.
  useEffect(() => {
    const onHide = () => flush(true);
    window.addEventListener("pagehide", onHide);
    return () => {
      window.removeEventListener("pagehide", onHide);
      flush(true);
    };
  }, [flush]);
  const listed = items.map((i) => i.id).join(",");
  useEffect(() => {
    setSent((list) => {
      const still = list.filter((id) => listed.split(",").includes(id));
      return still.length === list.length ? list : still;
    });
  }, [listed, setSent]);
  const hidden = new Set([...held.map((h) => h.key), ...sent]);
  return { held, hidden, remove, undo, error: action.error, failures: action.failures };
}
