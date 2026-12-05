import * as React from "react";

/**
 * The three places of a container's top bar that a `FormBar` draws into (US-QS-32, SG-SHEET-04): "Abbrechen" at the leading
 * edge, the confirming action at the trailing edge, and the status line right under the bar. All three are outside the scroll
 * region of the container, so the confirming action is always in view.
 */
export type BarSlots = { leading: HTMLElement; trailing: HTMLElement; status: HTMLElement };

/** The ref callbacks that a container's top bar (`TopBar`) hands its three places to. */
export type BarSlotRefs = {
  leading: (element: HTMLElement | null) => void;
  trailing: (element: HTMLElement | null) => void;
  status: (element: HTMLElement | null) => void;
};

/** What a container gives its top bar: where the places are, and whether a form has actions in it (`active`). */
export type BarState = { refs: BarSlotRefs; active: boolean };

/**
 * What the container of a form tells its `FormBar` (US-QS-32, SG-SHEET-04): where the bar goes and how the form is left.
 * Every container of a layer has a top bar of its own outside its scroll region (the sheet below `md`, the dialog from `md`
 * and the pane from 1024 px), so the confirming action is always in view and there is no footer button. Without a host (a
 * page) the form's `FormBarRegion` decides: the bar sticks at the top of the form below `md` and is a plain row after the
 * last field from `md`.
 */
export type FormBarHost = {
  /** The places of the container's top bar; `null` until the container has mounted them (nothing is drawn before). */
  slots: BarSlots | null;
  /** The close of the container; "Abbrechen" calls it, so the guard of a layer still asks for unsaved input. */
  close: () => void;
  /** Tells the container that its form has bar actions (its close control gives way to "Abbrechen"); returns the way to take that back. */
  register: () => () => void;
  /** A form has bar actions in the container now: its confirming action is the one of the bar, and the primary action of a layer gives way to it. */
  active: boolean;
};

export const FormBarHostContext = React.createContext<FormBarHost | null>(null);

/** The host of the container the form is in; `null` on a page. */
export function useFormBarHost(): FormBarHost | null {
  return React.useContext(FormBarHostContext);
}

/**
 * The places of a container's top bar and which forms have bar actions in it. `slots` is what a `FormBar` and the primary
 * action of a layer draw into; `refs` are what the container's `TopBar` hands its three elements to; `active` is what it reads
 * to swap its close control for "Abbrechen"; `register` is what each `FormBar` calls. Each registration is a token of its own,
 * so a way back that runs twice (an effect cleaned up twice) takes one registration back, not two.
 */
export function useBarSlots() {
  const [leading, setLeading] = React.useState<HTMLElement | null>(null);
  const [trailing, setTrailing] = React.useState<HTMLElement | null>(null);
  const [status, setStatus] = React.useState<HTMLElement | null>(null);
  const [forms, setForms] = React.useState<ReadonlySet<symbol>>(() => new Set());
  const slots = React.useMemo<BarSlots | null>(
    () => (leading && trailing && status ? { leading, trailing, status } : null),
    [leading, trailing, status],
  );
  const register = React.useCallback(() => {
    const token = Symbol("form-bar");
    setForms((now) => new Set(now).add(token));
    return () =>
      setForms((now) => {
        if (!now.has(token)) return now;
        const next = new Set(now);
        next.delete(token);
        return next;
      });
  }, []);
  const refs = React.useMemo<BarSlotRefs>(
    () => ({ leading: setLeading, trailing: setTrailing, status: setStatus }),
    [],
  );
  return { slots, refs, active: forms.size > 0, register };
}

/**
 * The host a container gives its forms (US-QS-32, SG-SHEET-04): the top bar of the sheet below `md`, of the dialog from
 * `md` and of the pane from 1024 px. A sheet and a dialog are never mounted at once, and both hand their elements to the
 * same places, so the pair moves with the window and the form keeps its input. `close` is the container's own close, so
 * "Abbrechen" goes the way of the close control and the scrim, and a guarded layer asks for typed input first. `bar` is what
 * the container's `TopBar` is given.
 */
export function useBarHost(close: () => void) {
  const bar = useBarSlots();
  const latest = React.useRef(close);
  React.useLayoutEffect(() => {
    latest.current = close;
  });
  const stable = React.useCallback(() => latest.current(), []);
  const { slots, register, active } = bar;
  const host = React.useMemo<FormBarHost>(
    () => ({ slots, close: stable, register, active }),
    [slots, stable, register, active],
  );
  return { host, bar: { refs: bar.refs, active: bar.active } satisfies BarState };
}
