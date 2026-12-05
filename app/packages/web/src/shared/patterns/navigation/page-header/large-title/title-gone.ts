import { useEffect, useState, type RefObject } from "react";

/**
 * Whether the large title has left the window under the top bar (SG-HEAD-01): then the bar shows the title, and when the
 * content is back at the top the bar shows none and the large title stands again. The observer's root starts at the bar's
 * lower edge (the bottom of the element that holds the bar's slot), so the title counts as gone when it has gone behind the
 * bar, not when it has left the window. Without an observer (an old browser) the title counts as gone for good: the bar then
 * always shows its title and is never blank. Light on purpose (React only): the start chunk draws the same bar through it.
 */
export function useTitleGone(
  title: RefObject<HTMLElement | null>,
  bar: HTMLElement | null,
  active: boolean,
): boolean {
  const supported = typeof IntersectionObserver !== "undefined";
  const [gone, setGone] = useState(false);
  useEffect(() => {
    const target = title.current;
    if (!active || !target || !supported) return;
    let observer: IntersectionObserver | null = null;
    const watch = () => {
      observer?.disconnect();
      const edge = Math.max(0, Math.round(bar?.parentElement?.getBoundingClientRect().bottom ?? 0));
      observer = new IntersectionObserver(
        ([entry]) => {
          if (entry) setGone(!entry.isIntersecting && entry.boundingClientRect.bottom <= edge + 1);
        },
        { rootMargin: `-${edge}px 0px 0px 0px` },
      );
      observer.observe(target);
    };
    watch();
    // The bar grows with the text size and the window: the edge is read again.
    window.addEventListener("resize", watch);
    return () => {
      window.removeEventListener("resize", watch);
      observer?.disconnect();
      setGone(false);
    };
  }, [title, bar, active, supported]);
  return !supported || gone;
}

/**
 * The classes of the bar's copy of the title (`data-bar-title`): it fades in by a transition of the opacity that reduced motion
 * ends at once (SG-MOTION-02) and is not drawn while the large title shows.
 */
export const barCopyFade = (gone: boolean): string =>
  "transition-opacity duration-(--motion-base) motion-reduce:transition-none " +
  (gone ? "opacity-100" : "invisible opacity-0");
