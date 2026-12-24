import type {
  DecideResult,
  Suggestion,
  SuggestionPage,
  UndoDecisionResult,
} from "@pflanzendex/core";
import type { Response } from "@/shared/data";
import { decided, filled, forgotten, keptCards, passed } from "./stack-state";
import { STACK_SIZE, startState, type Entry, type StackState, type Verdict } from "./stack-types";
import { createWriter, failed, type Cell } from "./stack-writer";

/** The server takes at most this many cards in `hold` (US-ENT-12). */
const HOLD_MAX = 30;

/** What a stack needs from the outside: the requests, and what to do with its cards. */
export interface StackIo {
  readonly read: (query: {
    hold: readonly string[];
    limit: number;
  }) => Promise<Response<SuggestionPage>>;
  readonly write: (species: string, verdict: Verdict) => Promise<Response<DecideResult>>;
  readonly takeBack: (species: string) => Promise<Response<UndoDecisionResult>>;
  /** False once the stack was dropped (sign-out): nothing is read, written or kept any more. */
  readonly alive: () => boolean;
  /** Keeps the cards on the device; an empty list forgets them. */
  readonly keep?: (cards: readonly Suggestion[]) => void;
  /** The server confirmed a decision on the species. */
  readonly settled?: (species: string) => void;
}

/**
 * The stack of cards in hand (US-ENT-12). It lives outside the view, so a tab switch or the page of a card loses nothing,
 * and its writes end even when the view is gone.
 */
export interface StackStore {
  readonly state: () => StackState;
  readonly subscribe: (listener: () => void) => () => void;
  readonly connect: (io: StackIo) => void;
  /** Reads more cards when some are missing; one read at a time. */
  readonly refill: () => void;
  /** The card leaves at once and the write follows. `null`: the card is not held any more. */
  readonly decide: (species: string, verdict: Verdict) => Entry | null;
  readonly takeBack: () => void;
  readonly pass: () => void;
  readonly forget: (species: string) => void;
  /** The keeper passed the refusal card; nothing else changes (US-ENT-12). */
  readonly dismissError: () => void;
}

function createCell(cards: readonly Suggestion[], first: StackIo) {
  let io = first;
  let state = startState(cards);
  const listeners = new Set<() => void>();
  return {
    get: () => state,
    io: () => io,
    connect: (next: StackIo) => {
      io = next;
    },
    set: (next: StackState) => {
      const moved = next.held !== state.held || next.pending !== state.pending;
      state = next;
      if (moved && io.alive()) io.keep?.(keptCards(state));
      for (const listener of listeners) listener();
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

/** One read at a time; a request that comes meanwhile is made once the answer is there. */
function createRefill({ get, set, io }: Cell): () => void {
  let again = false;
  const refill = (): void => {
    const s = get();
    if (!io().alive()) return;
    if (s.reading) {
      again = true;
      return;
    }
    if (s.answered && s.held.length >= STACK_SIZE) return;
    set({ ...s, reading: true, loadError: null });
    const inHand = [...s.held, ...s.pending.map((e) => e.card)];
    const hold = inHand.map((c) => c.species).slice(0, HOLD_MAX);
    void io()
      .read({ hold, limit: Math.max(1, STACK_SIZE - s.held.length) })
      .catch(failed)
      .then((r) => {
        if (!io().alive()) return;
        set(r.ok ? filled(get(), r.value) : { ...get(), reading: false, loadError: r.error });
        if (!again) return;
        again = false;
        refill();
      });
  };
  return refill;
}

export function createStackStore(cards: readonly Suggestion[], io: StackIo): StackStore {
  const cell = createCell(cards, io);
  const refill = createRefill(cell);
  const writer = createWriter(cell, refill);
  let seq = 0;
  return {
    state: cell.get,
    subscribe: cell.subscribe,
    connect: cell.connect,
    refill,
    decide: (species, verdict) => {
      seq += 1;
      const next = decided(cell.get(), species, verdict, seq);
      if (next === null) return null;
      cell.set(next.state);
      writer.decide(next.entry);
      if (next.state.held.length < 2) refill();
      return next.entry;
    },
    takeBack: () => {
      const { taken } = cell.get();
      if (taken !== null) writer.takeBack(taken);
    },
    pass: () => cell.set(passed(cell.get())),
    forget: (species) => cell.set(forgotten(cell.get(), species)),
    dismissError: () => cell.set({ ...cell.get(), error: null }),
  };
}
