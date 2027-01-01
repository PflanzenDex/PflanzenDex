import type { ReactNode } from "react";
import { LayerGuardContext } from "@/shared/patterns/responsive/layer-sheet/use-layer.unsaved";
import { useLeaveListeners } from "@/shared/patterns/responsive/unsaved-input-dialog/page-guard/use-leave-listeners";
import { UnsavedQuestion } from "@/shared/patterns/responsive/unsaved-input-dialog/unsaved-question/unsaved-question";
import type { useWalkGuard } from "../use-walk-guard";

type Guarded = Pick<
  ReturnType<typeof useWalkGuard>,
  "guard" | "typed" | "dirty" | "ask" | "asking" | "keep" | "discard"
>;

/** Asks before system Back, a link, another control or a shortcut leaves a page with unsaved input (SG-FORM-06). */
function LeaveListeners({ dirty, ask }: Pick<Guarded, "dirty" | "ask">) {
  useLeaveListeners(dirty, ask);
  return null;
}

/**
 * Wires the guard of `useWalkGuard` around a page (SG-FORM-06, issue 3511): the forms inside report their input to it, the
 * ways off the page that it does not offer itself ask while there is input, and the question shows above it. It draws no box.
 */
export function GuardArea({ guarded, children }: { guarded: Guarded; children: ReactNode }) {
  const { guard, typed, dirty, ask, asking, keep, discard } = guarded;
  return (
    <LayerGuardContext.Provider value={guard}>
      {children}
      {typed ? <LeaveListeners dirty={dirty} ask={ask} /> : null}
      {asking ? <UnsavedQuestion onKeep={keep} onDiscard={discard} /> : null}
    </LayerGuardContext.Provider>
  );
}
