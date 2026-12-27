import * as React from "react";

/** What a form tells its layer (US-QS-32): unsaved input, a cancel that asks first, and the step that its Back takes. */
export type UnsavedGuard = {
  setDirty: (dirty: boolean) => void;
  leave: (action: () => void) => void;
  /** The step back of a form with steps, or `null`: a Back from the layer's entry takes it and asks nothing (SG-NAV-05). */
  setStepBack: (back: (() => void) | null) => void;
};

/** The guard of the layer a form is in; `null` outside a layer (`layer-sheet.guard.tsx` provides it). */
export const LayerGuardContext = React.createContext<UnsavedGuard | null>(null);

const runNow = (action: () => void) => action();

/**
 * The leave of the layer a link stands in (SG-FORM-06, issue 2838): it asks first when the form of the layer has unsaved
 * input, and runs the action at once outside a layer. Unlike `useUnsavedInput` it reports no input of its own.
 */
export function useLayerLeave(): (action: () => void) => void {
  return React.useContext(LayerGuardContext)?.leave ?? runNow;
}

/**
 * A form reports its unsaved input (US-QS-32, SG-FORM-06): the layer asks before a close or Back leaves it. `leave` runs
 * a cancel of the form after the question. Outside a layer it is a no-op. A form with steps passes `stepBack` while a step
 * other than the first shows: the system Back then goes to the step before and asks nothing, so only the Back from the first
 * step asks (SG-NAV-05, F-0179). The close of the layer (button, swipe, Escape) is not a step and still asks.
 */
export function useUnsavedInput(
  dirty: boolean,
  stepBack?: (() => void) | null,
): { leave: (action: () => void) => void } {
  const guard = React.useContext(LayerGuardContext);
  React.useEffect(() => {
    guard?.setDirty(dirty);
  }, [guard, dirty]);
  // An unmounted form leaves nothing unsaved behind.
  React.useEffect(() => () => guard?.setDirty(false), [guard]);
  React.useEffect(() => {
    guard?.setStepBack(stepBack ?? null);
    return () => guard?.setStepBack(null);
  }, [guard, stepBack]);
  return { leave: guard ? guard.leave : runNow };
}
