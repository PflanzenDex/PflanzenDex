import * as React from "react";
import { useLocation, useSearchParams } from "react-router";
import { cn } from "@/shared/lib/utils";
import { texts } from "@/shared/lib/text-rules/texts";
import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import { FailureReportContext } from "@/shared/patterns/elements/empty-state/empty-state.report";
import { useFailureReports } from "@/shared/patterns/elements/empty-state/empty-state.frame";
import { PageSections } from "@/shared/patterns/layout/page-sections/page-sections";
import { keptFocus } from "@/shared/patterns/navigation/pushed-page/pushed-page.state";
import { dropLayerParts } from "../use-layer.history";
import { PageSlot } from "./page-slot/page-slot";
import { useSheetHold } from "./layer-host.requests";
import table from "./layer-host.de.json";

const t = texts(table);

/**
 * The pane column of a `LayerHost`: it holds pushed pages only, never a layer (US-QS-32, DS-59); hidden while empty, so it adds
 * no gap (US-QS-15, US-QS-18). The page is the one scroll view (SG-LIST-02), so the pane sticks beside the content under the top
 * bar and is as tall as its content up to the height of the window: then its own region (the pushed page) scrolls inside
 * (DS-61, side pane).
 */
const PANE_SLOT =
  "hidden lg:sticky lg:top-[calc(var(--header-clearance,0px)+0.75rem)] lg:flex lg:max-h-[calc(100dvh-var(--header-clearance,0px)-1.5rem)] lg:min-h-0 lg:max-w-1/2 lg:shrink-0 lg:flex-col lg:self-start lg:empty:hidden";

/**
 * The content column: at most 720 px and centred, so the pane beside it takes the rest (US-QS-18, issue 1027). The title and
 * the content of a page stand in this one column, so they end at the same edge (issue 3171). It takes the full width of the
 * frame: a centred box without `w-full` shrinks to its widest content, and at 200 % text that content pushes the column past
 * the right edge (issue 1019).
 */
const CONTENT_COLUMN = "mx-auto flex w-full min-h-0 min-w-0 max-w-180 flex-1 flex-col";

/**
 * How long an address that names no mounted layer may wait before the page says so (US-QS-32, SG-NAV-09). A layer that
 * mounts only once its data is there (a plant, a wish, a list) needs this time, and a fast one shows no notice at all, so
 * a layer that is only slow never flashes it. The hold runs while nothing of the page loads (`useSheetHold`): a layer
 * whose code or data is still on its way is not unknown, however long that takes. `UNKNOWN_SHEET_CAP_MS` ends the wait
 * of a page that keeps fetching data it has, and a notice that has shown stays. Starting value, assumption; a layer that
 * mounts later takes the notice away.
 * While the page shows a failure (an `EmptyState` of variant error), its layers may not mount, so the address is not judged:
 * the page shows its own error with the retry, and no notice, also after the cap (issue 3188).
 */
export const UNKNOWN_SHEET_HOLD_MS = 1500;
/** The longest an address waits for a loaded page to stop fetching before the notice shows anyway (US-QS-32). Starting value, assumption. */
export const UNKNOWN_SHEET_CAP_MS = 6000;

/** The layers that are mounted in a frame and in the frames inside it, by id, and the way a layer reports itself (US-QS-32). */
type LayerRegistry = {
  known: ReadonlySet<string>;
  /** Registers a mounted layer; the returned function takes it off again. A frame passes it on to the frame around it. */
  register: (id: string) => () => void;
};

function useLayerRegistry(parent: LayerRegistry["register"] | undefined): LayerRegistry {
  const counts = React.useRef(new Map<string, number>());
  const [known, setKnown] = React.useState<ReadonlySet<string>>(() => new Set());
  const register = React.useCallback(
    (id: string) => {
      counts.current.set(id, (counts.current.get(id) ?? 0) + 1);
      setKnown(new Set(counts.current.keys()));
      const release = parent?.(id);
      return () => {
        const left = (counts.current.get(id) ?? 1) - 1;
        if (left > 0) counts.current.set(id, left);
        else counts.current.delete(id);
        setKnown(new Set(counts.current.keys()));
        release?.();
      };
    },
    [parent],
  );
  return { known, register };
}

/** What an address of a layer says instead of the plain notice (a locked function, US-ONB-05): title, line and the next step. */
export type SheetNotice = {
  title: string;
  description?: string;
  action: { label: string; to: string; state?: unknown };
};

/**
 * Asked for the layer address before the frame calls it unknown: the app answers for a locked function (`LockNotices`). The
 * answer is `null` for every other address.
 */
export const SheetNoticeContext = React.createContext<
  ((sheet: string) => SheetNotice | null) | null
>(null);

/**
 * The page's answer to an address whose `?sheet=` names no layer that the page has mounted (a wrong id, a layer that is gone,
 * an unreadable value): an empty state that says why and what is next, with the way to drop the layer from the address by
 * replacing the entry (US-QS-32, SG-NAV-09, P-09, P-10). It never falls back silently to the plain page. A status, not an
 * alert: the keeper did not do anything wrong.
 */
function UnknownSheet({ sheet }: { sheet: string }) {
  const [params, setParams] = useSearchParams();
  const { state } = useLocation();
  const noticeOf = React.useContext(SheetNoticeContext);
  const close = () => {
    const next = new URLSearchParams(params);
    dropLayerParts(next);
    // `?tab=` is the page's own here (a plant, a species, the devices): closing the notice keeps what the page shows.
    const tab = params.get("tab");
    if (tab !== null) next.set("tab", tab);
    // The page keeps its place beside its list (`besideList`), if it had one: only the focus is new here.
    setParams(next, { replace: true, state: keptFocus(state) });
  };
  // A locked function says so in its own words, with the way to its lock page; any other address gets the plain notice.
  const own = noticeOf?.(sheet) ?? null;
  // Compact: the page scrolls as one view (SG-LIST-02), so the notice flows in it and its lines grow with the text size.
  // It stands one section distance before the page's first block (SG-SHAPE-07).
  return (
    <PageSections lead>
      <div role="status" data-sheet-notice="" className="shrink-0">
        <EmptyState
          compact
          title={own?.title ?? t("title")}
          description={own?.description ?? t("description")}
          action={own ? own.action : { label: t("close"), onClick: close }}
          {...(own ? { secondary: { label: t("close"), onClick: close } } : {})}
        />
      </div>
    </PageSections>
  );
}

type LayerHostState = { register: LayerRegistry["register"] } | null;
export const LayerHostContext = React.createContext<LayerHostState>(null);

export type LayerHostProps = Omit<React.HTMLAttributes<HTMLDivElement>, "children"> & {
  children: React.ReactNode;
  /**
   * The frame is only the shape of a page while it loads (a route fallback): its page will mount the layers, so an address that
   * names none yet is no reason for a notice (US-QS-32).
   */
  placeholder?: boolean;
  /**
   * The pushed page of this frame (US-QS-32, DS-59): from 1024 px it shows in the pane column beside the content, like the detail
   * of a split view. A layer that opens above it is a centred form sheet over the dimmed split view and never takes the pane, so
   * the page stays where it is. Below 1024 px the frame draws no pane: the caller shows the page as the content instead (see
   * `PageSlot`).
   */
  page?: React.ReactNode;
};

/**
 * The frame of a destination with layers (US-QS-15, DS-59): the content in one column of at most 720 px, centred in the
 * frame (US-QS-18, issue 1027); from 1024 px a pushed page takes the second column beside it (`page`) and the content gives
 * it its room. Every `LayerSheet` inside reports itself to this frame, in whatever component it sits, so an address that
 * names no layer gets the notice of the frame; a layer itself is a sheet or a dialog over the frame and never takes its pane
 * (US-QS-32). Render one frame at the top of each destination: the pane then starts where the content starts and reaches to
 * the bottom of the viewport.
 */
export function LayerHost({ children, className, placeholder, page, ...rest }: LayerHostProps) {
  const outer = React.useContext(LayerHostContext);
  // Every `LayerSheet` inside reports itself, and a frame inside a frame reports to the one around it: an address that names
  // none of them gets the notice of the outermost frame (US-QS-32, SG-NAV-09).
  const { known, register } = useLayerRegistry(outer?.register);
  // Failures shown inside report themselves the same way (`EmptyState` of variant error).
  const failures = useFailureReports();
  const value = React.useMemo(() => ({ register }), [register]);
  // The hold counts only while no request runs: a layer that waits for its data is not unknown (SG-STATE-02).
  const { sheet, held } = useSheetHold(
    known,
    UNKNOWN_SHEET_HOLD_MS,
    UNKNOWN_SHEET_CAP_MS,
    failures.failed,
  );
  const frame = cn("flex min-w-0 flex-col lg:flex-row lg:gap-4", className);
  return (
    <LayerHostContext.Provider value={value}>
      <FailureReportContext.Provider value={failures.report}>
        <div data-layer-host="" {...rest} className={frame}>
          <div className={CONTENT_COLUMN}>
            {outer === null && placeholder !== true && held && sheet !== null ? (
              <UnknownSheet sheet={sheet} />
            ) : null}
            {children}
          </div>
          <div className={PANE_SLOT}>{page ? <PageSlot>{page}</PageSlot> : null}</div>
        </div>
      </FailureReportContext.Provider>
    </LayerHostContext.Provider>
  );
}
