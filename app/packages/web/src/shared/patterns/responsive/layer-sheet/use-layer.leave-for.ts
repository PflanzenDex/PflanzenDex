import * as React from "react";
import { useLocation, useNavigationType } from "react-router";
import { isWalkStep } from "../../../platform/routing/route-focus/quiet-steps";
import { useLayer } from "./use-layer";
import { isGuarded } from "./use-layer.history";

/** What waits for a layer to be gone before it opens another page, by layer id. */
const waiting = new Map<string, () => void>();

/**
 * Leaves the layer `id` for another page (US-QS-32): over the guard entry of typed input, a replace would only take the
 * guard's place and leave the layer's entry below, so Back would open the layer again. So the layer closes first and `go`
 * gets `true` once it is gone: it pushes on the page the layer was on. Without a guard `go` gets `false` at once, and it
 * replaces the layer's entry as before.
 */
export function useLeaveLayerFor(id: string): (go: (overPage: boolean) => void) => void {
  const layer = useLayer(id);
  const now = React.useRef(layer);
  React.useLayoutEffect(() => {
    now.current = layer;
  });
  return React.useCallback(
    (go) => {
      if (!now.current.open || !isGuarded(id)) return go(false);
      waiting.set(id, () => go(true));
      now.current.closeLayer();
    },
    [id],
  );
}

/** Runs what waits for the layer `id` once it is gone and the step back has arrived; `LayerSheet` calls it. */
export function useWaitingPage(id: string, shown: boolean): void {
  const { state } = useLocation();
  const type = useNavigationType();
  const gone = !shown && !isWalkStep(state, type);
  React.useEffect(() => {
    const go = gone ? waiting.get(id) : undefined;
    if (!go) return;
    waiting.delete(id);
    go();
  }, [gone, id]);
  // A layer whose page leaves the screen drops what waited for it.
  React.useEffect(() => () => void waiting.delete(id), [id]);
}
