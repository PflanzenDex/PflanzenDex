import { useLayoutEffect, useState, type RefObject } from "react";

/** The width of `text` in the font of `element`, measured on a hidden probe in the page (no canvas, so jsdom stays quiet). */
function widthOf(text: string, element: HTMLElement): number {
  const probe = document.createElement("span");
  probe.setAttribute(
    "style",
    `position:absolute;visibility:hidden;white-space:nowrap;font:${getComputedStyle(element).font}`,
  );
  probe.textContent = text;
  document.body.append(probe);
  const width = probe.getBoundingClientRect().width;
  probe.remove();
  return width;
}

/**
 * Whether the value of a select is clipped by its ellipsis (`Select` truncates, issue 1960; a native select never wraps, so the
 * only way to keep a primary value whole at 200 % text is to tell it in full beside the control, SG-TYPE-05). It measures the
 * text against the room inside the field, again whenever the field changes size.
 */
export function useClipped(select: RefObject<HTMLSelectElement | null>, text: string): boolean {
  const [clipped, setClipped] = useState(false);
  useLayoutEffect(() => {
    const element = select.current;
    if (!element || text === "") return setClipped(false);
    const measure = () => {
      const style = getComputedStyle(element);
      const pad = (value: string) => Number.parseFloat(value) || 0;
      const room = element.clientWidth - pad(style.paddingLeft) - pad(style.paddingRight);
      setClipped(widthOf(text, element) > room + 1);
    };
    measure();
    if (typeof ResizeObserver !== "function") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [select, text]);
  return clipped;
}
