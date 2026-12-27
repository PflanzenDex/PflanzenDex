import { useEffect, useLayoutEffect, useRef, type MutableRefObject } from "react";
import { useLocation, useNavigate, useNavigationType } from "react-router";
import { belowFor, type Below } from "@/shared/platform/routing/history-guard/history-guard";
import { fallbackBelow, formGuard, type FormKind } from "./form-address";

export type Ref<T> = MutableRefObject<T>;
/** The values of the latest render: the handlers and the effects read them after the render. */
export type Latest = {
  location: ReturnType<typeof useLocation>;
  current: { kind: FormKind; plantId: string } | null;
  /** The form stays on screen although the address no longer names it (`isHeldForm`, issue 2145). */
  held: boolean;
  navigate: ReturnType<typeof useNavigate>;
  type: ReturnType<typeof useNavigationType>;
};
/**
 * The last form the address named: where it was, which form it was, and the entry directly below it, the plant's layer
 * (issue 2145, US-QS-32).
 */
export type Named = {
  at: { pathname: string; search: string; hash: string };
  kind: FormKind;
  plantId: string;
  below: Below | null;
};
/**
 * What the history handling remembers between renders: input unsaved (the form's own changed state, `changed` of the address),
 * a guard above the form, a close, a settle (2165), the entry of the form that a settle pushes again and that is not
 * committed yet (issue 3064), and a link of the form: the one the question is about, and the one that waits for the step off
 * the guard (issue 2838).
 */
export type Refs = {
  dirty: Ref<boolean>;
  guarded: Ref<boolean>;
  leaving: Ref<boolean>;
  named: Ref<Named | null>;
  settling: Ref<boolean>;
  pushing: Ref<boolean>;
  asked: Ref<(() => void) | null>;
  follow: Ref<(() => void) | null>;
};

/**
 * Runs `action` with no guard entry above the form (issue 2838): with one, a step back reaches the form's own entry first,
 * and `usePopGuard` runs the action there. So a link that replaces the form's entry leaves no form behind it (SG-NAV-05).
 */
export function stepOffGuard(c: Latest, refs: Refs, action: () => void): void {
  if (!refs.guarded.current) return action();
  refs.guarded.current = false;
  refs.follow.current = action;
  void c.navigate(-1);
}

/** Keeps the values of the latest render for the handlers and the effects. */
export function useLatest(value: Latest): Ref<Latest> {
  const ref = useRef(value);
  useLayoutEffect(() => {
    ref.current = value;
  });
  return ref;
}

/** Keeps the last form the address named, on its own entry and not on the guard above it (issue 2145). */
export function useKeepNamed(refs: Refs, location: Latest["location"], current: Latest["current"]) {
  useLayoutEffect(() => {
    if (!current || formGuard.isGuard(location.state)) return;
    const { pathname, search, hash } = location;
    // Without a recorded entry below (the push of a reload is not seen yet), the plant's layer is it (US-QS-32).
    const below = belowFor(location.state, refs.named.current?.below, () =>
      fallbackBelow({ pathname, search }, current.plantId),
    );
    refs.named.current = {
      at: { pathname, search, hash },
      kind: current.kind,
      plantId: current.plantId,
      below,
    };
  });
}

/**
 * Whether this render holds a form the address no longer names (issue 2145): a Back landed on the entry directly below the
 * form while the input was unsaved. That Back is the second of two quick Backs. The form stays on screen in this very render,
 * so its input survives; `usePopGuard` puts it back with its question. Same rule as `isHeld` of the layers. The form is held
 * too while a settle waits for the entry of the form that it pushed again, in every render until that entry commits, so a
 * render in between (a refetch) does not take the form away (issue 3064).
 */
export function isHeldForm(p: {
  enabled: boolean;
  current: Latest["current"];
  type: Latest["type"];
  state: unknown;
  landed: Below;
  refs: Refs;
}): boolean {
  const { refs } = p;
  return (
    p.enabled &&
    p.current === null &&
    (refs.settling.current || refs.pushing.current || refs.dirty.current) &&
    !refs.leaving.current &&
    formGuard.landedBelow({
      type: p.type,
      state: p.state,
      landed: p.landed,
      below: refs.named.current?.below ?? null,
    })
  );
}

/**
 * Pushes the guard above the committed form entry (US-QS-15, issue 2154). The router applies a history change in a
 * transition, so a Back or a Verwerfen can land before the guard entry commits. A step back then lands on the form
 * entry already on screen: the location key does not change and `usePopGuard` never runs again. So the form entry is
 * replaced by a copy of itself first, with a new key. A step back onto the copy settles on another key than the
 * committed one, and the guard runs. Both changes are made in one handler, so the router applies them as one update.
 * The copy gets the state a form entry is always pushed with (FROM_APP and the entry below it), and the guard FROM_APP;
 * not the router's state: the router applies a history change in a transition, so its state can still be the entry from before
 * the change (and a library router in the tests keeps that gap, issue 2162).
 */
export function pushGuard(c: Latest, refs: Refs): void {
  const { pathname, hash, search } = c.location;
  const below = refs.named.current?.below ?? fallbackBelow(c.location, c.current?.plantId);
  void c.navigate(
    { pathname, search, hash },
    { replace: true, state: formGuard.entryState(below) },
  );
  formGuard.pushGuard(c.navigate, { pathname, search, hash }, true);
}

/**
 * Arms the guard from the form's own changed state (US-QS-15, SG-FORM-06, issue 3064): the form differs from its start value,
 * the address names it on its own entry, and no guard entry is above it yet. It pushes the guard entry. The form reports its
 * state with `changed`; the arm is tried at that moment and again with every committed location (`useArmGuard`), so a change
 * reported while the address does not name the form (the form is held after a settle, a reload builds its entries) arms
 * the guard once the entry of the form commits. No timing window decides whether the guard exists.
 */
export function armGuard(c: Latest, refs: Refs): void {
  if (!c.current || !refs.dirty.current || refs.guarded.current) return;
  if (refs.leaving.current || refs.settling.current || formGuard.isGuard(c.location.state)) return;
  refs.guarded.current = true;
  pushGuard(c, refs);
}

/** Arms the guard of a changed form at every committed location (`armGuard`): the entry of a held form commits here. */
export function useArmGuard(latest: Ref<Latest>, refs: Refs, key: string) {
  useEffect(() => armGuard(latest.current, refs), [key, latest, refs]);
}
