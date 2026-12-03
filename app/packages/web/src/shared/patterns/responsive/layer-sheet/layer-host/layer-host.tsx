import * as React from "react";
import { useSearchParams } from "react-router";
import { cn } from "@/shared/lib/utils";
import { texts } from "@/shared/lib/text-rules/texts";
import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import { dropLayerParts } from "../use-layer.history";
import { PaneRegion } from "./layer-pane/pane-region/pane-region";
import { PageSlot } from "./page-slot/page-slot";
import { useSheetHold } from "./layer-host.requests";
import table from "./layer-host.de.json";

const t = texts(table);

/**
 * The pane column of a `LayerHost`: hidden while empty, so it adds no gap (US-QS-15, US-QS-18). It stretches with the frame
 * and may be lower than its pane (`min-h-0`): in a frame of a given height the pane takes the height that is left and scrolls
 * inside, wherever the frame starts (a title above it, the top bar), and in a frame that grows with its content the pane is as
 * tall as itself, up to its cap.
 */
const PANE_SLOT =
  "hidden lg:flex lg:min-h-0 lg:shrink-0 lg:flex-col lg:self-stretch lg:empty:hidden";

/**
 * The content column: at most 720 px and centred, so the pane beside it takes the rest (US-QS-18, issue 1027). It takes
 * the full width of the frame: a centred box without `w-full` shrinks to its widest content, and at 200 % text that
 * content pushes the column past the right edge (issue 1019).
 */
const CONTENT_COLUMN = "mx-auto flex w-full min-h-0 min-w-0 max-w-180 flex-1 flex-col";

/**
 * How long an address that names no mounted layer may wait before the page says so (US-QS-32, SG-NAV-09). A layer that
 * mounts only once its data is there (a plant, a wish, a list) needs this time, and a fast one shows no notice at all, so
 * a layer that is only slow never flashes it. The hold runs while no request of the page is in flight (`useRequestsIdle`): a layer
 * whose data is still on its way is not unknown; `UNKNOWN_SHEET_CAP_MS` ends the wait of a page that never stops fetching, and a
 * notice that has shown stays (`useSheetHold`). Starting value, assumption; a layer that mounts later takes the notice away.
 */
export const UNKNOWN_SHEET_HOLD_MS = 1500;
/** The longest an address waits for the page to be idle before the notice shows anyway (US-QS-32): a page that never stops fetching. Starting value, assumption. */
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
  action: { label: string; to: string };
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
  const noticeOf = React.useContext(SheetNoticeContext);
  const close = () => {
    const next = new URLSearchParams(params);
    dropLayerParts(next);
    setParams(next, { replace: true, state: { keepFocus: true } });
  };
  // A locked function says so in its own words, with the way to its lock page; any other address gets the plain notice.
  const own = noticeOf?.(sheet) ?? null;
  // Compact, and its own scroll region of at most 40 % of the window: the frame of a destination never scrolls for it (QG-U8),
  // also at 200 % text, where its lines grow and the region scrolls instead. A control inside it gives the keyboard its access.
  return (
    <PaneRegion role="status" data-sheet-notice="" className="max-h-[40dvh] min-h-0 shrink-0">
      <EmptyState
        compact
        title={own?.title ?? t("title")}
        description={own?.description ?? t("description")}
        action={own ? own.action : { label: t("close"), onClick: close }}
        {...(own ? { secondary: { label: t("close"), onClick: close } } : {})}
      />
    </PaneRegion>
  );
}

type LayerHostState = { pane: HTMLDivElement | null; register: LayerRegistry["register"] } | null;
export const LayerHostContext = React.createContext<LayerHostState>(null);

export type LayerHostProps = Omit<React.HTMLAttributes<HTMLDivElement>, "children"> & {
  children: React.ReactNode;
  /**
   * Classes of the content column, e.g. its gap or its height; the frame itself takes `className`. A caller whose
   * content holds another frame may lift the cap of the content from 1024 px (`lg:max-w-none`), so the inner pane has room.
   */
  contentClassName?: string;
  /**
   * The frame is only the shape of a page while it loads (a route fallback): its page will mount the layers, so an address that
   * names none yet is no reason for a notice (US-QS-32).
   */
  placeholder?: boolean;
  /**
   * The pushed page of this frame (US-QS-32, DS-59): from 1024 px it shows in the pane column beside the content, like the detail
   * of a split view, and a layer that opens above it takes its place while it is open. Below 1024 px the frame draws no pane:
   * the caller shows the page as the content instead (see `PageSlot`).
   */
  page?: React.ReactNode;
  /**
   * Keeps the room of the pane while the address names a layer that is not on screen yet, from 1024 px (US-QS-32, DS-52): the
   * content column then has the width it keeps when the layer comes, so a layer that mounts once its data is there moves
   * nothing. The room goes back to the content when the notice of an unknown address shows. For the frame of a destination
   * whose layers open in its own pane, and its loading shape.
   */
  reservePane?: boolean;
};

/**
 * The frame of a destination with layers (US-QS-15, DS-59): the content in one column of at most 720 px, centred in the
 * frame (US-QS-18, issue 1027); from 1024 px the pane of an open layer takes the second column beside it and the content gives
 * it its room (a pushed page takes that column too, `page`). Every `LayerSheet` inside renders its pane here, in whatever component it sits, so a layer never stacks
 * below the list. Render one frame at the top of each destination: the pane then starts where the content starts and
 * reaches to the bottom of the viewport.
 */
export function LayerHost({
  children,
  className,
  contentClassName,
  placeholder,
  page,
  reservePane,
  ...rest
}: LayerHostProps) {
  const [pane, setPane] = React.useState<HTMLDivElement | null>(null);
  const outer = React.useContext(LayerHostContext);
  // Every `LayerSheet` inside reports itself, and a frame inside a frame reports to the one around it: an address that names
  // none of them gets the notice of the outermost frame (US-QS-32, SG-NAV-09).
  const { known, register } = useLayerRegistry(outer?.register);
  const value = React.useMemo(() => ({ pane, register }), [pane, register]);
  // The hold counts only while no request runs: a layer that waits for its data is not unknown (SG-STATE-02).
  const { sheet, unknown, held } = useSheetHold(known, UNKNOWN_SHEET_HOLD_MS, UNKNOWN_SHEET_CAP_MS);
  // A loading shape keeps the room until its page replaces it: the page decides whether the address is unknown.
  const reserve = reservePane === true && unknown && (placeholder === true || !held);
  const frame = cn("flex min-w-0 flex-col lg:flex-row lg:gap-4", className);
  return (
    <LayerHostContext.Provider value={value}>
      <div data-layer-host="" {...rest} className={frame}>
        <div className={cn(CONTENT_COLUMN, contentClassName)}>
          {outer === null && placeholder !== true && held && sheet !== null ? (
            <UnknownSheet sheet={sheet} />
          ) : null}
          {children}
        </div>
        <div ref={setPane} className={PANE_SLOT}>
          {page ? <PageSlot known={known}>{page}</PageSlot> : null}
          {/* Hides itself as soon as a layer or the page is in the column too, in the same paint (`not-only`). */}
          {reserve ? (
            <div
              data-pane-reserve=""
              aria-hidden="true"
              className="w-96 shrink-0 not-only:hidden"
            />
          ) : null}
        </div>
      </div>
    </LayerHostContext.Provider>
  );
}
