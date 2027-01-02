import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";

/** Phones and small tablets: there a swipe deck does not scroll (US-ENT-01, US-TAU-01, issue 3316). */
const PHONE = "(max-width: 1023px)";
/** The least width of a card picture in rem: 120 px at the normal text size, never a strip (issue 2383). */
const PICTURE_FLOOR_REM = 7.5;
/** The greatest width that `CardPicture` takes from an ancestor. */
const PICTURE_MAX = "--picture-max";

/** For each name line of a card inside a fitted root (`group/fit`): cut with "…" where only that saves the scroll. */
export const TIGHT_NAME = "group-data-[tight]/fit:line-clamp-1";
/** For a card with a least height inside a fitted root: in a tight deck it is only as high as its content. */
export const TIGHT_CARD = "group-data-[tight]/fit:min-h-0";
/** For a card picture with a credit: in a tight deck the credit stands beside the picture, which costs no line. */
export const TIGHT_CREDIT = {
  figure:
    "group-data-[tight]/fit:flex-row group-data-[tight]/fit:items-center group-data-[tight]/fit:justify-center group-data-[tight]/fit:gap-2",
  box: "group-data-[tight]/fit:mx-0",
  caption: "group-data-[tight]/fit:min-w-0 group-data-[tight]/fit:shrink",
} as const;

/** The part of the page that stands below the window; the layout height, so a card that flies off does not count. */
const overflow = () => document.body.offsetHeight - window.innerHeight;

/** Lowers the 4:3 box of the top card by what is over, never below the floor; the card underneath follows. */
function shrinkPicture(root: HTMLElement): void {
  const box = [...root.querySelectorAll<HTMLElement>("[data-card-picture] > :first-child")].at(-1);
  if (box === undefined) return;
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  const width = Math.floor(((box.getBoundingClientRect().height - overflow()) * 4) / 3);
  root.style.setProperty(PICTURE_MAX, `${Math.max(PICTURE_FLOOR_REM * rem, width)}px`);
}

/**
 * Makes a swipe deck fit the window of a phone, so its page does not scroll: first the picture gets smaller, then the deck
 * turns tight, so long names end with "…" (the page of "Mehr" has them whole) and the credit moves beside the picture.
 * Where even that is not enough (very large text, a very low window) the page scrolls and the names stay whole (WCAG 1.4.10).
 */
export function fitScreen(root: HTMLElement): void {
  root.removeAttribute("data-tight");
  root.style.removeProperty(PICTURE_MAX);
  if (root.closest("[hidden]") !== null || window.matchMedia?.(PHONE).matches !== true) return;
  if (overflow() <= 0) return;
  shrinkPicture(root);
  if (overflow() <= 0) return;
  root.setAttribute("data-tight", "");
  // Names cut without a gain would only hide them.
  if (overflow() > 0) root.removeAttribute("data-tight");
}

/**
 * Fits the deck under the returned ref (`fitScreen`) before each paint of its view, and again when the window or the page
 * around it changes (rotation, a header or a note that grows, a picture that fails).
 */
export function useFitScreen<E extends HTMLElement>(): RefObject<E | null> {
  const ref = useRef<E>(null);
  const run = () => {
    if (ref.current !== null) fitScreen(ref.current);
  };
  useLayoutEffect(run);
  useEffect(() => {
    let frame = 0;
    const again = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(run);
    };
    window.addEventListener("resize", again);
    const sizes = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(again);
    sizes?.observe(document.body);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", again);
      sizes?.disconnect();
    };
    // `run` reads only the ref, so the first one serves for the life of the view.
  }, []);
  return ref;
}
