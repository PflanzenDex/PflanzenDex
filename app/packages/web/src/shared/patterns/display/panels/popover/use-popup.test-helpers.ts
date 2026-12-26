import { vi } from "vitest";

// Test helper (jsdom has no layout): lays out an open popup panel and the element it hangs from, so a test can prove where
// `use-popup` puts the panel in a window of a given height (US-QS-32, SG-SHEET-02, issue 2700).

export type Box = { left: number; top: number; width: number; height: number };

export type Layout = {
  /** The element the panel hangs from (its parent, the root of the Menu or Popover). */
  root: Box;
  /** The panel as the browser lays it out below the root, before any placement. */
  panel: Box;
  /** The corner of the containing block of a fixed panel: a transformed ancestor moves it from the window's corner. */
  origin?: { left: number; top: number };
  /** Elements around the panel that clip it (a scroll region), with their boxes. */
  regions?: { element: () => Element | null; box: Box }[];
};

/** Finds the panel of the popup; it is looked up on every measure, because it exists only while the popup is open. */
type PanelOf = () => Element | null;

const rectOf = (box: Box): DOMRect =>
  ({
    left: box.left,
    right: box.left + box.width,
    top: box.top,
    bottom: box.top + box.height,
    width: box.width,
    height: box.height,
    x: box.left,
    y: box.top,
    toJSON: () => ({}),
  }) as DOMRect;

const NOTHING: Box = { left: 0, top: 0, width: 0, height: 0 };

/** The box of a panel that `use-popup` has made fixed: its coordinates are the style's, from the corner of its containing block. */
function fixedBox(panel: HTMLElement, layout: Layout): Box {
  const style = panel.style;
  const cap = Number.parseFloat(style.maxHeight);
  return {
    left: Number.parseFloat(style.left || "0") + (layout.origin?.left ?? 0),
    top: Number.parseFloat(style.top || "0") + (layout.origin?.top ?? 0),
    width: Number.parseFloat(style.width) || layout.panel.width,
    height: Number.isNaN(cap) ? layout.panel.height : Math.min(cap, layout.panel.height),
  };
}

/** Gives the panel, its root and the clipping regions of a test their boxes; every other element has none, as in jsdom. */
export function layOut(layout: Layout, panelOf: PanelOf) {
  return vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (
    this: Element,
  ) {
    const panel = panelOf();
    if (panel && this === panel) {
      const at = panel as HTMLElement;
      return rectOf(at.style.position === "fixed" ? fixedBox(at, layout) : layout.panel);
    }
    if (panel && this === panel.parentElement) return rectOf(layout.root);
    const region = layout.regions?.find((each) => each.element() === this);
    return rectOf(region ? region.box : NOTHING);
  });
}

/** Sets the height of the window, as `window.innerHeight` reads it. */
export function setWindowHeight(height: number) {
  Object.defineProperty(window, "innerHeight", {
    configurable: true,
    writable: true,
    value: height,
  });
}

/** Gives the window a visual viewport of the given height (an open keyboard shrinks it), or takes it away again with `null`. */
export function setVisualViewport(height: number | null) {
  Object.defineProperty(window, "visualViewport", {
    configurable: true,
    value:
      height === null
        ? undefined
        : {
            height,
            offsetTop: 0,
            addEventListener: () => undefined,
            removeEventListener: () => undefined,
          },
  });
}
