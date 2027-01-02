import type { ReactNode } from "react";
import { useAreaSwipe } from "@/shared/patterns/elements/side-swipe/use-area-swipe";
import { GuardArea } from "../guard-area/guard-area";
import type { Walk } from "../use-walk";

/**
 * The page with neighbours (US-QS-34, SG-TOUCH-06): a swipe sideways anywhere on it is the shortcut of the step controls in
 * its bar, and it is where the inline forms report unsaved input, so a way out asks first (`GuardArea`). It adds no box.
 */
export function WalkArea({ walk, children }: { walk: Walk; children: ReactNode }) {
  const { box, listed, held, step, stay } = walk;
  useAreaSwipe(box, { active: () => listed && !held, onStep: (way) => step(way, false) });
  return (
    <GuardArea guarded={{ ...walk, keep: stay }}>
      <div ref={box} className="contents">
        {children}
      </div>
    </GuardArea>
  );
}
