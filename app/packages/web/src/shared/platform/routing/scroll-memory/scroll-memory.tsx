import { useEffect, useLayoutEffect, useRef } from "react";
import { useLocation, useNavigationType } from "react-router";
import { useAccountId } from "@/shared/data/client/account-id/account-id";
import { walkingTo } from "../tab-stack/tab-stack";
import {
  clearPlaces,
  closePlace,
  offsetsAt,
  recordPlace,
  RESUME_PLACE,
  saved,
  type Offsets,
} from "./tab-places";

/** How long Back waits for a lazy view and its data to be tall enough (starting value, assumption). */
const MAX_WAIT_MS = 3000;
/** How long a scroll waits for a navigation in flight before it counts for the view on screen (starting value, assumption). */
const NAVIGATION_HOLD_MS = 400;
/** Input that means the person took over: the restore stops and leaves the scroll alone. */
const TAKE_OVER = ["keydown", "pointerdown", "wheel", "touchstart"] as const;

/**
 * The boxes of the view that scroll in their own box, by the name of the box (its label, and its place among equal labels).
 * They are the marked regions of a page (`data-scroll-region`, DS-61): the side pane of a pushed page, a table, a list in a
 * sheet. A layer is left out: it closes with its address, and a sheet or a dialog sits outside `main`.
 */
function regionsOf(): Map<string, HTMLElement> {
  const boxes = new Map<string, HTMLElement>();
  const seen = new Map<string, number>();
  for (const box of document.querySelectorAll<HTMLElement>("main [data-scroll-region]")) {
    const name = box.getAttribute("aria-label") ?? box.tagName.toLowerCase();
    const n = seen.get(name) ?? 0;
    seen.set(name, n + 1);
    boxes.set(`${name}#${n}`, box);
  }
  return boxes;
}

/**
 * The offsets now. A box that is not in the view (it loads, or it left) keeps what the entry knew of it, so the load of a
 * view that Back returns to never wipes the place it is waiting to restore; a box that is there writes its own offset,
 * also 0 after the person scrolled back to the top.
 */
function read(before?: Offsets): Offsets {
  const regions = { ...before?.regions };
  for (const [name, box] of regionsOf()) regions[name] = box.scrollTop;
  return { page: window.scrollY, regions };
}

const near = (a: number, b: number) => Math.abs(a - b) < 1;

/**
 * Sets the offset of each box that differs; true once all of them hold. A list that loads more as it is scrolled (FR-BES-23)
 * is not long enough yet: its offset holds once its part is there.
 */
function applyRegions(regions: Record<string, number>): boolean {
  const boxes = regionsOf();
  let hold = true;
  for (const [name, top] of Object.entries(regions)) {
    const box = boxes.get(name);
    if (top > 0 && box && !near(box.scrollTop, top)) box.scrollTop = top;
    if (top > 0 && !(box && near(box.scrollTop, top))) hold = false;
  }
  return hold;
}

/** Sets each offset that differs; true once all of them hold (a view that still loads is not tall enough yet). */
function apply(target: Offsets): boolean {
  if (target.page > 0 && !near(window.scrollY, target.page))
    window.scrollTo({ top: target.page, behavior: "instant" });
  const regionsHold = applyRegions(target.regions);
  const now = read();
  return near(now.page, target.page) && regionsHold;
}

/** Puts the offsets back frame by frame until they hold, the wait ends or the person takes over. Returns the stop. */
function restore(target: Offsets): () => void {
  const started = Date.now();
  let frame = 0;
  let stopped = false;
  const stop = () => {
    stopped = true;
    cancelAnimationFrame(frame);
    for (const input of TAKE_OVER) document.removeEventListener(input, stop, true);
  };
  const step = () => {
    if (stopped) return;
    if (apply(target) || Date.now() - started > MAX_WAIT_MS) return stop();
    frame = requestAnimationFrame(step);
  };
  for (const input of TAKE_OVER) document.addEventListener(input, stop, true);
  frame = requestAnimationFrame(step);
  return stop;
}

/**
 * Back returns to the place in a view (issue 1655, US-QS-14, NFR-13, SG-NAV-02): the page is the one scroll view, so its
 * position is the window's; the marked boxes that scroll inside a page (the side pane, a table) keep their own. Every scroll
 * records the offsets of the current history entry; a Back or Forward (`POP`) to an entry puts them back once the view is tall
 * enough, and a list that loads more as it scrolls has loaded its part. The address holds no position. A new visit starts at
 * the top. A tab that is chosen again returns to the place of its page (`RESUME_PLACE`, `tab-places.ts`, issue 3216). Render
 * it inside the main region; it renders nothing itself.
 */
export function ScrollMemory() {
  const { key, pathname, search, state } = useLocation();
  const type = useNavigationType();
  const current = useRef(key);
  // The page on screen with the position of its entry, and the one the view showed before it.
  const shown = useRef({ path: pathname, idx: undefined as number | undefined });
  const left = useRef(shown.current);
  // When a Back or Forward started (`popstate`): the browser puts the scroll of the entry it goes to before the view changes.
  const poppedAt = useRef(0);
  const account = useAccountId();

  // What the tabs remember goes with the shell and with the account (P-05).
  useEffect(() => clearPlaces, [account]);

  // Back to a lower entry with another path closes the page left.
  useEffect(() => {
    const onBack = () => {
      const entry = window.history.state as { key?: unknown; idx?: unknown } | null;
      // With less motion React has drawn the entry already: Chromium calls the listeners of `window` in the order they were
      // added, capture or not, so the router's ran first and React committed before this one (issue 3281).
      const drawn = (entry?.key ?? "default") === current.current;
      if (!drawn) poppedAt.current = Date.now();
      const from = (drawn ? left : shown).current;
      left.current = shown.current; // A drawn step counts once: the leave guard brings the same entry back.
      const idx = entry?.idx;
      const back = typeof idx === "number" && idx < (from.idx ?? 0);
      // A walk of a tab switch passes entries and closes nothing.
      if (back && walkingTo() === null && window.location.pathname !== from.path)
        closePlace(from.path);
    };
    window.addEventListener("popstate", onBack);
    return () => window.removeEventListener("popstate", onBack);
  }, []);

  useEffect(() => {
    // When the address first names another entry than the view on screen (a push, a replace or a POP in flight), the scroll
    // of that short time is no place of this view. The hold ends after NAVIGATION_HOLD_MS from the first mismatch, so a
    // navigation that never completes (a blocked one) cannot stop the record of the view (US-QS-32, SG-NAV-02).
    let mismatchSince = 0;
    const record = () => {
      // A Back or Forward puts the scroll of its entry before the view on screen changes: that is the view left, not a place.
      if (poppedAt.current !== 0 && Date.now() - poppedAt.current < NAVIGATION_HOLD_MS) return;
      const address = (window.history.state as { key?: unknown } | null)?.key;
      if (typeof address === "string" && address !== current.current) {
        const now = Date.now();
        if (mismatchSince === 0) mismatchSince = now;
        if (now - mismatchSince < NAVIGATION_HOLD_MS) return;
      } else {
        mismatchSince = 0;
      }
      saved.set(current.current, read(saved.get(current.current)));
    };
    document.addEventListener("scroll", record, { capture: true, passive: true });
    return () => document.removeEventListener("scroll", record, { capture: true });
  }, []);

  // A layout effect: the entry changes before the scroll events of the new view (a shorter view clamps the offset)
  // arrive, so they are recorded for the new entry and never overwrite the one that was left.
  useLayoutEffect(() => {
    current.current = key;
    poppedAt.current = 0;
    // A tab is chosen from another page. A later step on the same page carries the history state along and resumes nothing.
    const arrived = shown.current.path !== pathname;
    const entry = window.history.state as { key?: unknown; idx?: unknown } | null;
    const idx = (entry?.key ?? "default") === key ? Number(entry?.idx) : undefined;
    left.current = shown.current;
    shown.current = { path: pathname, idx };
    const resumed = arrived && (state as Record<string, unknown> | null)?.[RESUME_PLACE] === true;
    // A page a tab brings back has its offsets in its own entry (copied from the entry it was left in, US-QS-32 issue 3249).
    const before = resumed ? (saved.get(key) ?? offsetsAt(pathname)) : undefined;
    const target = type === "POP" ? saved.get(key) : before;
    // The entry a tab walks back over on its way to another path is no place of anyone.
    if ((walkingTo() ?? pathname) === pathname) recordPlace(pathname, { search, state, key, idx });
    // An entry knows its place from its arrival on, so a view that is left before it is scrolled has one too.
    if (target) saved.set(key, target);
    else if (!saved.has(key)) saved.set(key, read());
    if (!target) return;
    return restore(target);
  }, [key, type, pathname, search, state]);

  return null;
}
