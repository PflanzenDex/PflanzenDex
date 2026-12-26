import { useRef, useState } from "react";
import { useAnnounce } from "@/shared/platform/announcer/context";
import { isOnline } from "@/shared/platform/browser/network";
import { useUndo, type Held, type Undo } from "@/shared/feedback/undo-row/use-undo";
import { texts } from "@/shared/lib/text-rules/texts";
import { useInvalidate, useWriteAction, type WriteOptions } from "../../../shared/data";
import { WATERING_KEY } from "../../api/due-count/due-count";
import {
  createdEntries,
  markWatered,
  unwaterPlants,
  type WateringPlanRow,
} from "../../api/reminders-api";
import table from "./watering-list.de.json";
import { waterAppend, waterKey } from "./water-keys";

const ui = texts(table);

/** A plant of one write with the place it stood in (it is shown there until the undo window ends). */
export interface WaterEntry {
  readonly row: WateringPlanRow;
  readonly index: number;
}

const dateOf = (value: unknown): string | null => (value as { date?: string } | null)?.date ?? null;
const removedOf = (value: unknown): number => (value as { removed?: number } | null)?.removed ?? 0;

/** The name of a plant in the texts about it: its own name, else its name (the species, DM-BES-03). */
export const plantName = (row: Pick<WateringPlanRow, "marker" | "name">): string =>
  row.marker ?? row.name;

/** The plant of a group that stood first in the list: the lowest index, whatever the order of the hold (WL-7). */
export function firstHeld<T>(members: readonly Held<T>[]): Held<T> | undefined {
  return members.reduce<Held<T> | undefined>(
    (first, h) => (first === undefined || h.index < first.index ? h : first),
    undefined,
  );
}

/** The plants of a held group, and the one that stood first in the list (WL-7). */
export function membersOf<T>(held: readonly Held<T>[], group: string) {
  const members = held.filter((h) => h.group === group);
  return { specimenIds: members.map((h) => h.key), first: firstHeld(members)?.key };
}

/** What a write made: the day it used and the plants whose entry it made, the ones an undo takes back (US-QS-32). */
interface Made {
  readonly date: string;
  readonly entries: readonly WaterEntry[];
}

/**
 * Holds the rows of the entries a write made (SG-FEED-03, US-QS-32). One plant keeps its row, which shows its result and its
 * undo; several plants keep one result line with the undo at the place of the first of them (WL-6): the others are held
 * without a row of their own, so the page does not show them while the line stands. `book` keeps the day of each group, for
 * its undo, and counts the bulk groups.
 */
function holdWritten(
  hold: Undo<WateringPlanRow>["hold"],
  made: Made,
  book: { dates: Map<string, string>; bulks: { current: number } },
) {
  const { date, entries } = made;
  const bulk = entries.length > 1;
  const group = bulk ? `bulk:${++book.bulks.current}` : `plant:${entries[0]?.row.specimenId}`;
  book.dates.set(group, date);
  const first = Math.min(...entries.map((e) => e.index));
  hold(
    entries.map(({ row, index }) => ({
      key: row.specimenId,
      group,
      item: row,
      index,
      undoable: !bulk || index === first,
    })),
    bulk ? ui("bulkResult", { count: entries.length }) : ui("wateredResult"),
    bulk
      ? ui("bulkSaid", { count: entries.length })
      : ui("said", { name: plantName(entries[0]?.row ?? { marker: null, name: "" }) }),
  );
}

/** The write of the entries; `made` keeps what it made, or `null` when it made no entry (US-QS-32). */
async function sendWater(
  api: string,
  tok: string,
  target: { entries: readonly WaterEntry[]; made: { current: Made | null } },
  options: WriteOptions,
) {
  const { entries, made } = target;
  const [first] = entries;
  // What names the write while it waits for the network (US-QS-30).
  const label =
    entries.length > 1 || first === undefined
      ? ui("bulkSubject", { count: entries.length })
      : ui("undoSubject", { name: plantName(first.row) });
  const r = await markWatered(
    api,
    tok,
    entries.map((e) => e.row.specimenId),
    { ...options, label },
  );
  const ids = r.ok
    ? createdEntries(
        r.value,
        entries.map((e) => e.row.specimenId),
      )
    : [];
  const date = r.ok ? dateOf(r.value) : null;
  made.current =
    date === null || ids.length === 0
      ? null
      : { date, entries: entries.filter((e) => ids.includes(e.row.specimenId)) };
  return r;
}

/** The undo of one day: `removed` keeps how many entries were taken back (0: nothing was left, US-QS-32). */
async function sendUndo(
  api: string,
  tok: string,
  target: { input: { specimenIds: readonly string[]; date: string }; removed: { current: number } },
  options: WriteOptions,
) {
  const { input, removed } = target;
  const r = await unwaterPlants(api, tok, input, options);
  removed.current = r.ok ? removedOf(r.value) : 0;
  return r;
}

/**
 * The writes of the page "Gießen" with their undo in place (SG-FEED-03, US-QS-32, WL-4 to WL-7): a write holds the rows of the
 * entries it made (`held`, see `holdWritten`), also when other plants of it had an entry already; a write that made none is
 * announced and the reloaded list shows its plants under "Später". A tap while a write runs is ignored, so the hold belongs
 * to the write that was started. The undo takes exactly those entries, of the day the write used (its answer), says so when
 * nothing was left to remove, and gives the focus to the first plant that is due again (`focusKey`). A refusal is the alert
 * below the list (P-10).
 */
export function useDueWrite(api: string, token: () => Promise<string | undefined>) {
  const again = useInvalidate(WATERING_KEY);
  const announce = useAnnounce();
  const undo = useUndo<WateringPlanRow>();
  const [focusKey, setFocusKey] = useState<string | null>(null);
  // A write runs that may be held: one that was started online.
  const pending = useRef(false);
  const made = useRef<Made | null>(null);
  const removed = useRef(0);
  const groups = useRef(0);
  const restoring = useRef<{ group: string; first: string | undefined } | null>(null);
  const dates = useRef(new Map<string, string>());
  const write = useWriteAction(token, again, (message, kind) => {
    const mayHold = pending.current;
    pending.current = false;
    if (kind === "error") return;
    if (mayHold && made.current) {
      holdWritten(undo.hold, made.current, { dates: dates.current, bulks: groups });
      return;
    }
    announce?.announce(message);
  });
  const restore = useWriteAction(token, again, (message, kind) => {
    const done = restoring.current;
    restoring.current = null;
    if (kind === "error") return;
    if (done !== null) {
      undo.release(done.group);
      setFocusKey(done.first ?? null);
    }
    announce?.announce(removed.current === 0 ? ui("nothingToUndo") : message);
  });
  const water = (entries: readonly WaterEntry[]) => {
    if (pending.current || restoring.current !== null) return;
    if (isOnline()) pending.current = true;
    const key = waterAppend(entries.map((e) => e.row.specimenId));
    void write.run((tok, opts) => sendWater(api, tok, { entries, made }, opts), ui("done"), key);
  };
  const undoGroup = (group: string) => {
    const date = dates.current.get(group);
    if (date === undefined || pending.current || restoring.current !== null) return;
    const { specimenIds, first } = membersOf(undo.held, group);
    restoring.current = { group, first };
    void restore.run(
      (tok, opts) => sendUndo(api, tok, { input: { specimenIds, date }, removed }, opts),
      ui("restored"),
      waterKey(specimenIds, `unwater:${date}`),
    );
  };
  return {
    held: undo.held,
    water,
    undoGroup,
    focusKey,
    clearFocus: () => setFocusKey(null),
    running: write.running || restore.running,
    failure: write.error ?? restore.error,
  };
}
