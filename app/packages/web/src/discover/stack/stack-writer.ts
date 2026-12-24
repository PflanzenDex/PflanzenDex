import type { ApiError } from "@/shared/data";
import { refusalText } from "@/shared/lib/error-text";
import { refused, undone, written } from "./stack-state";
import type { StackIo } from "./stack-store";
import type { Entry, StackState } from "./stack-types";

/** The state of a stack and its requests, as the parts of the store see them. */
export interface Cell {
  readonly get: () => StackState;
  readonly set: (next: StackState) => void;
  readonly io: () => StackIo;
}

/** A call that threw instead of answering still ends in a visible refusal (P-10). */
export const failed = (): { ok: false; error: ApiError } => ({
  ok: false,
  error: { code: "system.unexpected", text: "" },
});

interface Job {
  readonly undo: boolean;
  readonly entry: Entry;
}

/** The writes of the keeper, one after another in the order made: "Rückgängig" follows the decision it takes back. */
export function createWriter(cell: Cell, refill: () => void) {
  let jobs: Job[] = [];
  const undoing = new Set<number>();
  let running = false;
  const write = async (entry: Entry) => {
    const { species } = entry.card;
    const r = await cell.io().write(species, entry.verdict).catch(failed);
    if (!cell.io().alive()) return;
    if (r.ok) {
      cell.set(written(cell.get(), entry, r.value.saved));
      cell.io().settled?.(species);
    } else {
      // The "Rückgängig" of a write that did not happen has nothing to take back.
      jobs = jobs.filter((j) => j.entry.seq !== entry.seq);
      undoing.delete(entry.seq);
      cell.set(refused(cell.get(), entry, r.error));
    }
    refill();
  };
  const undo = async (entry: Entry) => {
    const r = await cell.io().takeBack(entry.card.species).catch(failed);
    undoing.delete(entry.seq);
    if (!cell.io().alive()) return;
    if (!r.ok) return cell.set({ ...cell.get(), error: refusalText(r.error) });
    cell.set(undone(cell.get(), entry));
    refill();
  };
  const drain = async () => {
    if (running) return;
    running = true;
    for (let job = jobs.shift(); job && cell.io().alive(); job = jobs.shift())
      await (job.undo ? undo(job.entry) : write(job.entry));
    running = false;
  };
  const push = (job: Job) => {
    jobs.push(job);
    void drain();
  };
  return {
    decide: (entry: Entry) => push({ undo: false, entry }),
    takeBack: (entry: Entry) => {
      if (undoing.has(entry.seq)) return;
      undoing.add(entry.seq);
      push({ undo: true, entry });
    },
  };
}
