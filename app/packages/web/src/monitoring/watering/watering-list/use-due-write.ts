import { useRef, useState } from "react";
import { useAnnounce } from "@/shared/platform/announcer/context";
import { isOnline } from "@/shared/platform/browser/network";
import { useUndo, type Held, type Undo } from "@/shared/feedback/undo-row/use-undo";
import { texts } from "@/shared/lib/text-rules/texts";
import {
  accountKey,
  appendKey,
  todayLocal,
  entityKey,
  useInvalidate,
  useWriteAction,
  type KeyScope,
  type WriteOptions,
} from "../../../shared/data";
import { WATERING_KEY } from "../../api/due-count/due-count";
import {
  madeEntries,
  markWatered,
  unwaterPlants,
  type WateringPlanRow,
} from "../../api/reminders-api";
import table from "./watering-list.de.json";

const ui = texts(table);

/** A plant of one write with the place it stood in (it is shown there until the undo window ends). */
export interface WaterEntry {
  readonly row: WateringPlanRow;
  readonly index: number;
}

/**
 * The repeat-guard key of a watering write (US-QS-03). One plant is its target, so the water and the undo of that plant
 * are opposite actions on one target; a bulk write belongs to the account.
 */
const waterKey = (specimenIds: readonly string[], action: string): KeyScope =>
  specimenIds.length === 1 && specimenIds[0] !== undefined
    ? entityKey("specimen", specimenIds[0], action)
    : accountKey(`${action}:${specimenIds.join(",")}`);

/**
 * The key of a watering (US-QS-03): a daily append, named by the local day, so a watering the next day is a write of its
 * own. A bulk watering is an append to several plants: its own target, not the account (set-state).
 */
const waterAppend = (specimenIds: readonly string[]): KeyScope => {
  const day = todayLocal();
  return specimenIds.length === 1 && specimenIds[0] !== undefined
    ? appendKey("specimen", specimenIds[0], `water:${day}`)
    : { target: "bulk:watering", action: `${day}:${specimenIds.join(",")}`, adds: true };
};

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

/**
 * Holds the rows of a write that made its entries (SG-FEED-03, US-QS-32). One plant keeps its row, which shows its result and its
 * undo; a write of several plants keeps one result line with the undo at the place of the first of them (WL-6): the others
 * are held without a row of their own, so the page does not show them while the line stands.
 */
function holdWritten(
  hold: Undo<WateringPlanRow>["hold"],
  p: { entries: readonly WaterEntry[]; bulk: boolean },
  group: string,
) {
  const first = Math.min(...p.entries.map((e) => e.index));
  hold(
    p.entries.map(({ row, index }) => ({
      key: row.specimenId,
      group,
      item: row,
      index,
      undoable: !p.bulk || index === first,
    })),
    p.bulk ? ui("bulkResult", { count: p.entries.length }) : ui("wateredResult"),
    p.bulk
      ? ui("bulkSaid", { count: p.entries.length })
      : ui("said", { name: plantName(p.entries[0]?.row ?? { marker: null, name: "" }) }),
  );
}

/** The write of the entries; `made` keeps the day of a write that made every entry, for its undo (US-QS-32). */
async function sendWater(
  api: string,
  tok: string,
  target: { entries: readonly WaterEntry[]; made: { current: { date: string } | null } },
  options: WriteOptions,
) {
  const { entries, made } = target;
  const r = await markWatered(
    api,
    tok,
    entries.map((e) => e.row.specimenId),
    options,
  );
  const date = r.ok && madeEntries(r.value, entries.length) ? dateOf(r.value) : null;
  made.current = date === null ? null : { date };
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
 * The writes of the page "Gießen" with their undo in place (SG-FEED-03, US-QS-32, WL-4 to WL-7): a write that made the entries
 * holds their rows (`held`, see `holdWritten`), a write that made none (the entry was there already) is announced and the
 * reloaded list shows the plant under "Später". A tap while a write runs is ignored, so the hold belongs to the write that was
 * started. The undo takes the entries of the day the write used (its answer), says so when nothing was left to remove, and
 * gives the focus to the first plant that is due again (`focusKey`). A refusal is the alert below the list (P-10).
 */
export function useDueWrite(api: string, token: () => Promise<string | undefined>) {
  const again = useInvalidate(WATERING_KEY);
  const announce = useAnnounce();
  const undo = useUndo<WateringPlanRow>();
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const pending = useRef<{ entries: readonly WaterEntry[]; bulk: boolean } | null>(null);
  const made = useRef<{ date: string } | null>(null);
  const removed = useRef(0);
  const groups = useRef(0);
  const restoring = useRef<{ group: string; first: string | undefined } | null>(null);
  const dates = useRef(new Map<string, string>());
  const write = useWriteAction(token, again, (message, kind) => {
    const p = pending.current;
    pending.current = null;
    if (kind === "error") return;
    if (p && made.current) {
      const group = p.bulk ? `bulk:${++groups.current}` : `plant:${p.entries[0]?.row.specimenId}`;
      dates.current.set(group, made.current.date);
      holdWritten(undo.hold, p, group);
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
    if (pending.current !== null || restoring.current !== null) return;
    if (isOnline()) pending.current = { entries, bulk: entries.length > 1 };
    const key = waterAppend(entries.map((e) => e.row.specimenId));
    void write.run((tok, opts) => sendWater(api, tok, { entries, made }, opts), ui("done"), key);
  };
  const undoGroup = (group: string) => {
    const date = dates.current.get(group);
    if (date === undefined || pending.current !== null || restoring.current !== null) return;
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
