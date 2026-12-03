import * as React from "react";
import { cn } from "@/shared/lib/utils";
import { UnknownSheet, useLayerRegistry, type LayerRegistry } from "./unknown-sheet/unknown-sheet";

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
};

/**
 * The frame of a destination with layers (US-QS-15, DS-59): the content in one column of at most 720 px, centred in the
 * frame (US-QS-18, issue 1027); from 1024 px the pane of an open layer takes the second column beside it and the content gives
 * it its room. Every `LayerSheet` inside renders its pane here, in whatever component it sits, so a layer never stacks
 * below the list. Render one frame at the top of each destination: the pane then starts where the content starts and
 * reaches to the bottom of the viewport.
 */
export function LayerHost({
  children,
  className,
  contentClassName,
  placeholder,
  ...rest
}: LayerHostProps) {
  const [pane, setPane] = React.useState<HTMLDivElement | null>(null);
  const outer = React.useContext(LayerHostContext);
  // Every `LayerSheet` inside reports itself, and a frame inside a frame reports to the one around it: an address that names
  // none of them gets the notice of the outermost frame (US-QS-32, SG-NAV-09).
  const { known, register } = useLayerRegistry(outer?.register);
  const value = React.useMemo(() => ({ pane, register }), [pane, register]);
  const frame = cn("flex min-w-0 flex-col lg:flex-row lg:gap-4", className);
  return (
    <LayerHostContext.Provider value={value}>
      <div data-layer-host="" {...rest} className={frame}>
        <div className={cn(CONTENT_COLUMN, contentClassName)}>
          {outer === null && placeholder !== true ? <UnknownSheet known={known} /> : null}
          {children}
        </div>
        <div ref={setPane} className={PANE_SLOT} />
      </div>
    </LayerHostContext.Provider>
  );
}
