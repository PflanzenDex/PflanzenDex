import type { ReactNode } from "react";
import { useAreaSwipe } from "@/shared/patterns/elements/side-swipe/use-area-swipe";
import { LayerGuardContext } from "@/shared/patterns/responsive/layer-sheet/use-layer.unsaved";
import { UnsavedQuestion } from "@/shared/patterns/responsive/unsaved-input-dialog/unsaved-question/unsaved-question";
import type { Walk } from "../use-walk";

/**
 * The page with neighbours (US-QS-34, SG-TOUCH-06): a swipe sideways anywhere on it is the shortcut of the step controls in
 * its bar, and it is where the inline forms report unsaved input, so a step asks first (SG-FORM-06). It adds no box.
 */
export function WalkArea({ walk, children }: { walk: Walk; children: ReactNode }) {
  const { box, listed, held, step, guard, asking, stay, discard } = walk;
  useAreaSwipe(box, { active: () => listed && !held, onStep: (way) => step(way, false) });
  return (
    <LayerGuardContext.Provider value={guard}>
      <div ref={box} className="contents">
        {children}
      </div>
      {asking ? <UnsavedQuestion onKeep={stay} onDiscard={discard} /> : null}
    </LayerGuardContext.Provider>
  );
}
