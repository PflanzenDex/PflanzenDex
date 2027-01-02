import type { ApiError } from "@/shared/data";
import { refused, written } from "./stack-state";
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

/** The writes of the keeper, one after another in the order made. */
export function createWriter(cell: Cell, refill: () => void): (entry: Entry) => void {
  const queue: Entry[] = [];
  let running = false;
  const write = async (entry: Entry) => {
    const { species } = entry.card;
    const r = await cell.io().write(species, entry.verdict).catch(failed);
    if (!cell.io().alive()) return;
    if (r.ok) {
      cell.set(written(cell.get(), entry));
      cell.io().settled?.(species);
    } else {
      cell.set(refused(cell.get(), entry, r.error));
    }
    refill();
  };
  const drain = async () => {
    if (running) return;
    running = true;
    for (let entry = queue.shift(); entry && cell.io().alive(); entry = queue.shift())
      await write(entry);
    running = false;
  };
  return (entry) => {
    queue.push(entry);
    void drain();
  };
}
