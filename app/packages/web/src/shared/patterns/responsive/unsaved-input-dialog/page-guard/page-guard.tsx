import type { ReactNode } from "react";
import { LayerGuardContext } from "@/shared/patterns/responsive/layer-sheet/use-layer.unsaved";
import { useRefusals } from "@/shared/patterns/responsive/responsive-modal/responsive-modal.state";
import { UnsavedQuestion } from "../unsaved-question/unsaved-question";
import { usePageGuard } from "./use-page-guard";

/**
 * The guard of a form that is a page of its own (SG-FORM-06, US-QS-32): the form reports its changed input with
 * `useUnsavedInput`, and every way out of the page then asks "Eingabe verwerfen?" first, the step of the chevron and of
 * "Abbrechen" (`onBack`, handed to the children), system Back, a tap on a link, a tab included, and a keyboard shortcut.
 * With nothing changed each leaves at once. `parentSearch` is the query of the page below, for a direct link that has no
 * entry below it.
 *
 * A sheet that is no layer (`ResponsiveModal` over a page) takes it too: its close goes through `back`, and `refusals`
 * (`closeRefusals`) lets a swiped sheet snap back to its place while the question is up.
 */
export function PageGuard(props: {
  onBack: () => void;
  parentSearch: string;
  children: (back: () => void, refusals: number) => ReactNode;
}) {
  const guard = usePageGuard(props.onBack, props.parentSearch);
  const refusals = useRefusals(guard.asking);
  return (
    <LayerGuardContext.Provider value={guard.form}>
      {props.children(guard.back, refusals)}
      {guard.asking ? <UnsavedQuestion onKeep={guard.keep} onDiscard={guard.discard} /> : null}
    </LayerGuardContext.Provider>
  );
}
