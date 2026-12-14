import { useCallback, useEffect, useRef, useState } from "react";
import { UNDO_MS, type Held } from "@/shared/feedback/undo-row/use-undo";
import { useSay } from "@/shared/platform/announcer/use-say";
import { texts } from "@/shared/lib/text-rules/texts";
import { entityKey, useWriteAction } from "../../../../shared/data";
import type { EquipmentRow } from "../../../equipment-api";
import table from "../../../equipment.de.json";
import { deleteEquipment } from "./change-api";

const t = texts(table);

type Token = () => Promise<string | undefined>;
/** A deleted record that is still in its undo window and the timer that ends the window. */
type Queued = { item: EquipmentRow; timer: ReturnType<typeof setTimeout> };
type Send = (item: EquipmentRow, leaving: boolean) => void;

/** Sends with `keepalive`, so the request outlives a page that is being left (US-QS-32). */
const keepAlive: typeof fetch = (input, init) => fetch(input, { ...init, keepalive: true });

/** The deletion was announced when it was held ("gelöscht, Rückgängig ist möglich"), so the real delete says nothing more. */
const quiet = () => undefined;

/**
 * The real deletions, one after the other (the write hook takes one request at a time). A record that was sent stays in
 * `sent`, hidden from the lists, until a reload no longer lists it; a refused one comes back and its refusal stays visible
 * (P-10). A record that is gone already (`equipment.not_found`) counts as deleted.
 */
function useSender(api: string, token: Token, onWritten: () => void) {
  const write = useWriteAction(token, onWritten, quiet);
  const [sent, setSent] = useState<readonly string[]>([]);
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const run: Send = (item, leaving) => {
    setSent((list) => [...list, item.id]);
    chain.current = chain.current.then(async () => {
      let deleted = false;
      await write.run(
        async (tok, options) => {
          const fetchFn = leaving ? keepAlive : options.fetchFn;
          const r = await deleteEquipment(api, tok, item.id, { ...options, fetchFn });
          deleted = r.ok || r.error.code === "equipment.not_found";
          return r;
        },
        t("item.deleteSaid", { name: item.name }),
        entityKey("equipment", item.id, "delete"),
      );
      if (!deleted) setSent((list) => list.filter((id) => id !== item.id));
    });
  };
  // The timers and the flush read the latest `run`, so a render in between does not leave them with an old one.
  const latest = useRef(run);
  useEffect(() => {
    latest.current = run;
  });
  const send = useCallback<Send>((item, leaving) => latest.current(item, leaving), []);
  return { write, sent, setSent, send };
}

/**
 * The undo windows (SG-FEED-03): a deleted record waits `UNDO_MS` in its row as "Gelöscht · Rückgängig". The undo needs no
 * request, the end of the window sends the delete, and `flush` ends every window at once.
 */
function useWindows(send: Send) {
  const say = useSay();
  const [held, setHeld] = useState<readonly Held<EquipmentRow>[]>([]);
  const queue = useRef(new Map<string, Queued>());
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
  const remove = (item: EquipmentRow, index: number) => {
    const entry: Held<EquipmentRow> = {
      key: item.id,
      group: item.id,
      item,
      index,
      result: t("item.deleted"),
      undoable: true,
    };
    const timer = setTimeout(() => {
      const gone = drop(item.id);
      if (gone) send(gone, false);
    }, UNDO_MS);
    queue.current.set(item.id, { item, timer });
    setHeld((list) => [...list.filter((h) => h.key !== item.id), entry]);
    say(t("item.deleteSaid", { name: item.name }));
  };
  const undo = (id: string) => {
    const item = drop(id);
    if (item) say(t("item.deleteUndone", { name: item.name }));
  };
  return { held, remove, undo, flush };
}

/**
 * "Gerät löschen" (US-QS-32, SG-FEED-03, Q-102, Q-122): the record leaves every list and count at once and its row says
 * "Gelöscht · Rückgängig" for `UNDO_MS`. The deletion itself is a hard delete without an undo on the server, so the request
 * is sent only when the window ends or the keeper leaves the page. `items` are the records the page has loaded: a sent
 * record stays hidden until the reload no longer lists it.
 */
export function useDelete(
  api: string,
  token: Token,
  onWritten: () => void,
  items: readonly EquipmentRow[],
) {
  const { write, sent, setSent, send } = useSender(api, token, onWritten);
  const { held, remove, undo, flush } = useWindows(send);
  // Leaving the page or closing the tab ends every window at once: what the keeper deleted is deleted.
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
  return { held, hidden, remove, undo, error: write.error, failures: write.failures };
}
