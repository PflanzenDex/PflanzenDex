import { useMemo, type ReactNode } from "react";
import {
  LayerGuardContext,
  type UnsavedGuard,
} from "@/shared/patterns/responsive/layer-sheet/use-layer.unsaved";
import type { FormAddress } from "../address/form-address";

const noStep = () => {};

/**
 * Gives the form inside it the guard of its address (US-QS-15, SG-FORM-06, issue 3064): a form that reports its own changed
 * state with `useUnsavedInput` (a field differs from its start value) arms the guard against Back. The state is the form's,
 * not the history entry's or an input event's, so no timing window decides whether the guard is armed. The close of the form
 * is the address's: `requestLeave` asks first, so a form here has no step back. A link of the form asks the same question
 * through `leave` (`useLayerLeave`, issue 2838).
 */
export function FormGuard(props: {
  form: Pick<FormAddress, "changed" | "followLink">;
  children: ReactNode;
}) {
  const { changed, followLink } = props.form;
  const guard = useMemo<UnsavedGuard>(
    () => ({ setDirty: changed, leave: followLink, setStepBack: noStep }),
    [changed, followLink],
  );
  return <LayerGuardContext.Provider value={guard}>{props.children}</LayerGuardContext.Provider>;
}
