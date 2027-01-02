// The write of "Mehrere eintragen" (US-BES-20) and its undo in place (SG-FEED-03). The answer of a batch is partial: the
// plants that could not be logged are kept with their names and codes until the next write (P-10).
import { useCallback, useRef, useState, type ReactNode } from "react";
import type { BatchWriteResult } from "@pflanzendex/core";
import { COLLECTION_KEY } from "@/collection";
import { useUndo } from "@/shared/feedback/undo-row/use-undo";
import { plurals, texts } from "@/shared/lib/text-rules/texts";
import { useAnnounce } from "@/shared/platform/announcer/context";
import { accountKey, todayLocal, useInvalidate, useWriteAction } from "../../shared/data";
import { logForPlants, undoForPlants, type BatchEvent } from "../api/batch-api";
import table from "./batch-page.de.json";

const ui = texts(table);
const plural = plurals(table);

/** Everything watering and fertilizing show, so the due list and the counts read again. */
const MONITORING_KEY = ["monitoring"] as const;
const HELD = "batch";

export interface RefusedPlant {
  readonly id: string;
  readonly name: ReactNode;
  readonly code: string;
}

/** The plants of one write, with their names as they stood when it was sent. */
export interface Sent {
  readonly event: BatchEvent;
  readonly plants: readonly { readonly id: string; readonly name: ReactNode }[];
}

/** What a write made: what an undo takes back. */
interface Made {
  readonly event: BatchEvent;
  readonly date: string;
  readonly ids: readonly string[];
}

/** "12 Pflanzen als gegossen eingetragen." and, if so, how many had an entry already. Empty when none was saved. */
function resultText(event: BatchEvent, answer: BatchWriteResult): string {
  const created = answer.createdSpecimenIds.length;
  const existing = answer.specimens.length - created;
  return [
    created > 0 ? plural.counted(`saved.${event}`, created) : null,
    existing > 0 ? plural.counted("already", existing) : null,
  ]
    .filter((part) => part !== null)
    .join(" ");
}

function refusedOf(sent: Sent, answer: BatchWriteResult): RefusedPlant[] {
  return answer.refused.map(({ specimenId, code }) => ({
    id: specimenId,
    name: sent.plants.find((p) => p.id === specimenId)?.name,
    code,
  }));
}

function useReadAgain() {
  const monitoring = useInvalidate(MONITORING_KEY);
  const collection = useInvalidate(COLLECTION_KEY);
  return useCallback(() => {
    void monitoring();
    void collection();
  }, [monitoring, collection]);
}

/** The undo of the held write: exactly the entries it made, of its day (UW-8). */
function useBatchUndo(
  api: string,
  token: () => Promise<string | undefined>,
  undo: ReturnType<typeof useUndo<Made>>,
) {
  const again = useReadAgain();
  const announce = useAnnounce();
  const removed = useRef(0);
  const restore = useWriteAction(token, again, (_message, kind) => {
    if (kind === "error") return;
    undo.release(HELD);
    announce?.announce(removed.current === 0 ? ui("nothingToUndo") : ui("restored"));
  });
  const take = (made: Made) => {
    const { event, date, ids } = made;
    void restore.run(
      async (tok, options) => {
        const r = await undoForPlants(api, tok, { event, specimenIds: ids, date }, options);
        removed.current = r.ok ? (r.value.removed ?? 0) : 0;
        return r;
      },
      "",
      accountKey(`unbatch:${event}:${date}:${ids.join(",")}`),
    );
  };
  return { take, running: restore.running, error: restore.error };
}

/** `keep` gets the plants that were not logged, so they stay ticked for another try. */
export function useBatchWrite(
  api: string,
  token: () => Promise<string | undefined>,
  keep: (ids: readonly string[]) => void,
) {
  const again = useReadAgain();
  const undo = useUndo<Made>();
  const back = useBatchUndo(api, token, undo);
  const [refused, setRefused] = useState<readonly RefusedPlant[]>([]);
  const answer = useRef<{ sent: Sent; value: BatchWriteResult } | null>(null);
  const write = useWriteAction(token, again, (_message, kind) => {
    const done = answer.current;
    if (kind === "error" || done === null) return;
    const { sent, value } = done;
    const result = resultText(sent.event, value);
    const ids = value.createdSpecimenIds;
    const item = { event: sent.event, date: value.date, ids };
    if (result !== "")
      undo.hold([{ key: HELD, group: HELD, item, index: 0, undoable: ids.length > 0 }], result);
    setRefused(refusedOf(sent, value));
    keep(value.refused.map((r) => r.specimenId));
  });
  const save = (sent: Sent) => {
    const specimenIds = sent.plants.map((p) => p.id);
    answer.current = null;
    setRefused([]);
    undo.release(HELD);
    void write.run(
      async (tok, options) => {
        const r = await logForPlants(api, tok, { event: sent.event, specimenIds }, options);
        if (r.ok) answer.current = { sent, value: r.value };
        return r;
      },
      "",
      {
        target: "bulk:batch",
        action: `${sent.event}:${todayLocal()}:${specimenIds.join(",")}`,
        adds: true,
      },
    );
  };
  return {
    save,
    held: undo.held[0],
    takeBack: back.take,
    refused,
    dismissRefused: () => setRefused([]),
    running: write.running || back.running,
    error: write.error ?? back.error,
  };
}

export type BatchWrite = ReturnType<typeof useBatchWrite>;
