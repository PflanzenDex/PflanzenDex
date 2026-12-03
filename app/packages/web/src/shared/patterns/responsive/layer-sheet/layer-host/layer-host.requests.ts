import * as React from "react";
import { QueryClientContext } from "@tanstack/react-query";
import { useSearchParams } from "react-router";
import { PARAM } from "../use-layer.history";

/**
 * Whether no request of the data layer is running (US-QS-32, SG-STATE-02). A layer that needs its data mounts only once the
 * data is there, so an address that names a layer is not "unknown" while the page still loads: the notice of the frame waits
 * for the page to be idle, and a layer that is only slow never flashes it. Without a data layer around (a test, a story) the
 * page counts as idle.
 */
export function useRequestsIdle(): boolean {
  const client = React.useContext(QueryClientContext);
  return React.useSyncExternalStore(
    (notify) => (client ? client.getQueryCache().subscribe(notify) : () => undefined),
    () => (client ? client.isFetching() === 0 : true),
    () => true,
  );
}

/** The key once it has stood unchanged for `ms`; `null` before that and while there is no key. */
function useSettled(key: string | null, ms: number): string | null {
  const [settled, setSettled] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (key === null) {
      setSettled(null);
      return;
    }
    const timer = setTimeout(() => setSettled(key), ms);
    return () => clearTimeout(timer);
  }, [key, ms]);
  return settled;
}

/**
 * What the address says about the layers of a frame (US-QS-32): the layer it names (`sheet`), whether the frame has none with
 * that id (`unknown`), and whether the hold is over (`held`): the address stood unknown for `ms` while no request ran. The
 * notice of an unknown address shows then, and the room that the frame reserved for a layer on its way is given back.
 */
export function useSheetHold(known: ReadonlySet<string>, ms: number) {
  const sheet = useSearchParams()[0].get(PARAM);
  const unknown = sheet !== null && !known.has(sheet);
  const idle = useRequestsIdle();
  const settled = useSettled(unknown && idle ? sheet : null, ms);
  return { sheet, unknown, held: unknown && settled === sheet };
}
