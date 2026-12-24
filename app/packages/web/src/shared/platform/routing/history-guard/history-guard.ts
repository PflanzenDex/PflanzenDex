import type { NavigateFunction } from "react-router";

/*
 * The history guard of a layer or a plant form (US-QS-15, US-QS-32): the entry above it while its input is unsaved, the
 * entry below it, and the history states they carry. A layer and a form each get a guard with their own flags
 * (`historyGuard`), so their states stay apart. This module knows neither a layer nor a form: the list a close goes to is
 * always the caller's.
 */

/** The address of a history entry as the guards compare it: path and query. */
export type Below = { pathname: string; search: string };

/** The address of an entry to push or to replace: path, query and hash. */
export type Address = Below & { hash: string };

/**
 * History state of a guarded entry: the address of the entry directly below it, the one it was opened from (or the list a
 * reload or a link gets below it). A Back that lands on that address, and no further, holds the entry (issue 2145). The
 * value is the one of earlier deploys: old history entries still carry it.
 */
export const BELOW = "layerBelow";

/** The flags of one guard: the app flag of an entry the app pushed, and the guard flag of the entry above a guarded one. */
export type Flags = { fromApp: string; guard: string };

/** Whether the flag `flag` of a history state is set. */
export const stateFlag = (state: unknown, flag: string): boolean =>
  (state as Record<string, unknown> | null)?.[flag] === true;

/** The address of the entry below a guarded entry, from its history state; `null` when the state names none. */
export const belowOf = (state: unknown): Below | null =>
  ((state as Record<string, unknown> | null)?.[BELOW] as Below | undefined) ?? null;

/**
 * The entry below a guarded entry: the address its state names, else the one the last entry that named it kept, else
 * `fallback`. A reload or a link builds an entry without a record of the entry below it (issue 2145).
 */
export function belowFor(
  state: unknown,
  named: Below | null | undefined,
  fallback: () => Below,
): Below {
  return belowOf(state) ?? named ?? fallback();
}

/** Whether the landed entry is the one directly below a guarded entry: the same path and query (issue 2145). */
export const isBelow = (landed: Below, below: Below | null): boolean =>
  below !== null && landed.pathname === below.pathname && landed.search === below.search;

/** The guard of one kind of entry, with its flags (a layer's or a form's); see the module comment. */
export function historyGuard(flags: Flags) {
  const isGuard = (state: unknown): boolean => stateFlag(state, flags.guard);
  /** The state of an entry the app pushes above the entry below it: the app flag, and that entry's address. */
  const entryState = (below: Below | null): Record<string, unknown> => ({
    [flags.fromApp]: true,
    [BELOW]: below,
  });
  /** The state of a guard entry: it belongs to the entry below it, so it keeps that entry's app flag (US-QS-32). */
  const guardState = (fromApp: boolean): Record<string, unknown> => ({
    [flags.guard]: true,
    keepFocus: true,
    [flags.fromApp]: fromApp,
  });
  return {
    isGuard,
    isFromApp: (state: unknown): boolean => stateFlag(state, flags.fromApp),
    entryState,
    guardState,
    /** Pushes the guard entry above the entry at `at` (US-QS-32); a Back from the entry lands on the guard first. */
    pushGuard(navigate: NavigateFunction, at: Address, fromApp: boolean): void {
      void navigate(at, { state: guardState(fromApp) });
    },
    /** Puts the entry back where it was, above the entry below it, with its guard above it (issue 2145). */
    reopen(navigate: NavigateFunction, named: { at: Address; below: Below | null }): void {
      void navigate(named.at, { state: entryState(named.below) });
      void navigate(named.at, { state: guardState(true) });
    },
    /** Whether a landed history change is a Back (POP) onto the entry below a guarded entry, and not onto a guard. */
    landedBelow(p: { type: string; state: unknown; landed: Below; below: Below | null }): boolean {
      return p.type === "POP" && !isGuard(p.state) && isBelow(p.landed, p.below);
    },
  };
}

/**
 * Stacks a list below an entry a reload or a link opened: the entry at the address becomes `list`, and each entry of `above`
 * is pushed on the one before, so a Back walks down them (US-QS-15). The states are the caller's, with its own flags.
 */
export function stackEntries(
  navigate: NavigateFunction,
  list: Address,
  above: { at: Address; state: Record<string, unknown> }[],
): void {
  void navigate(list, { replace: true });
  for (const entry of above) void navigate(entry.at, { state: entry.state });
}
