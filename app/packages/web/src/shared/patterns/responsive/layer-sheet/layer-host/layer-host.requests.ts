import * as React from "react";
import { QueryClientContext, type QueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router";
import { chunksAwaited, watchChunks } from "@/shared/platform/routing/lazy-page/lazy-page";
import { PARAM } from "../use-layer.history";

/**
 * What a page loads: `first` while something it does not have yet is on its way (code, or data, also when it waits for the
 * connection), `again` while it only fetches data it has, `idle` while nothing runs.
 */
type PageLoad = "first" | "again" | "idle";

function loadOf(client: QueryClient | undefined): PageLoad {
  if (chunksAwaited()) return "first";
  if (!client) return "idle";
  const onItsWay = client
    .getQueryCache()
    .getAll()
    .some((q) => q.state.data === undefined && q.state.fetchStatus !== "idle");
  if (onItsWay) return "first";
  return client.isFetching() > 0 ? "again" : "idle";
}

/**
 * How far the page has loaded (US-QS-32, SG-STATE-02). A layer that needs its data mounts only once the data is there, so an
 * address that names a layer is not "unknown" while the page still loads: the notice of the frame waits for the page to have
 * loaded, and a layer that is only slow never flashes it. Without a data layer around the page only its code counts.
 */
function usePageLoad(): PageLoad {
  const client = React.useContext(QueryClientContext);
  return React.useSyncExternalStore(
    (notify) => {
      // A request or a chunk that starts during another component's render reports at once; React refuses to update this
      // frame inside that render, so the report waits for the microtask after it.
      const later = () => queueMicrotask(notify);
      const offChunks = watchChunks(later);
      const offQueries = client?.getQueryCache().subscribe(later);
      return () => {
        offChunks();
        offQueries?.();
      };
    },
    () => loadOf(client),
    () => "idle" as const,
  );
}

/**
 * What the address says about the layers of a frame (US-QS-32): the layer it names (`sheet`) and whether the hold is over
 * (`held`). The hold is over once the address has stood unknown, that is, no layer of the frame has that id, for `ms` while
 * nothing loaded. While something loads for the first time the address is never judged, however long that takes (issue
 * 3221). A page that only keeps fetching data it has is judged after `capMs` at the latest. Once it is over it stays over
 * until the address changes or a layer of that id mounts: a request of another part of the page that starts later does not
 * withdraw the notice. The notice shows then. While the page shows a failure (`failed`) the address is not judged: the hold
 * is never over, also for a notice already held (issue 3188).
 */
export function useSheetHold(
  known: ReadonlySet<string>,
  ms: number,
  capMs: number,
  failed: boolean,
) {
  const sheet = useSearchParams()[0].get(PARAM);
  const unknown = sheet !== null && !known.has(sheet) && !failed;
  const load = usePageLoad();
  const first = load === "first";
  const idle = load === "idle";
  const [over, setOver] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!unknown) setOver(null);
  }, [unknown, sheet]);
  // The cap runs for a page that keeps fetching what it has; a first load stops it, and it starts again afterwards.
  React.useEffect(() => {
    if (!unknown || first) return;
    const timer = setTimeout(() => setOver(sheet), capMs);
    return () => clearTimeout(timer);
  }, [unknown, first, sheet, capMs]);
  // The hold runs while the page is idle; a request that starts within it starts it again.
  React.useEffect(() => {
    if (!unknown || !idle) return;
    const timer = setTimeout(() => setOver(sheet), ms);
    return () => clearTimeout(timer);
  }, [unknown, idle, sheet, ms]);
  return { sheet, held: unknown && over === sheet };
}
