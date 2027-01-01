import { focusIt, mainHeading, mainRegion, wishedFocus } from "./view-start";

// The focus handling of RouteFocus, loaded after the shell is painted instead of with it (DS-08).
/** Longest wait for a view to finish loading before the focus falls back to the main region. */
const MAX_WAIT_MS = 2500;

/** What the person saw when a view was left: enough to find the same control again after the view is rebuilt. */
type Opener = { id: string; tag: string; href: string | null; text: string };

const label = (el: Element) => (el.getAttribute("aria-label") ?? el.textContent ?? "").trim();

function describe(el: Element | null): Opener | null {
  if (!el || el === document.body || el.tagName === "H1") return null;
  return { id: el.id, tag: el.tagName, href: el.getAttribute("href"), text: label(el) };
}

/**
 * Which way the last `POP` went: the router says it for a Back and for a Forward, so the entries are kept in the order of
 * the history. An entry not seen yet, such as one from before a reload, counts as a Back.
 */
function createTrail() {
  const keys: string[] = [];
  let at = 0;
  let back = true;
  return {
    /** Every change of entry, in order; a run for the entry that is already here changes nothing. */
    see(key: string, type: string) {
      if (keys.length === 0) keys.push(key);
      if (keys[at] === key) return;
      if (type === "REPLACE") keys[at] = key;
      else if (type === "PUSH") keys.splice(++at, keys.length, key);
      else {
        const seen = keys.indexOf(key);
        back = seen < at;
        if (seen < 0) keys.unshift(key);
        at = Math.max(seen, 0);
      }
    },
    wentBack: () => back,
  };
}

/** Remembers the control that had the focus, so going back can find it again; `dispose` stops it. */
export function createFocusMover() {
  let last: Opener | null = null;
  // The last control outside a dialog: a layer takes the focus when it opens, so this is what opened it.
  let outside: Opener | null = null;
  const openers = new Map<string, Opener>();
  const trail = createTrail();
  const remember = (e: FocusEvent) => {
    const el = e.target as Element;
    last = describe(el) ?? last;
    if (!el.closest?.('[role="dialog"]')) outside = describe(el) ?? outside;
  };
  document.addEventListener("focusin", remember);
  return {
    dispose: () => document.removeEventListener("focusin", remember),
    see: trail.see,
    /** Remembers the control a sheet over the view `left` was opened from (a layer, a form's sheet), without moving the focus. */
    remember(left: string) {
      const opener = outside ?? last;
      if (opener) openers.set(left, opener);
    },
    /**
     * Moves the focus once the view `key` has loaded: back (`POP`) to the control that opened it, or, only on a Back,
     * the one the page left wished for (`focusOnBack`), otherwise to its main heading, and falls back to the main
     * region. `done` runs after. The result stops the wait.
     */
    move(left: string, key: string, type: string, done: () => void) {
      if (type !== "POP" && last) openers.set(left, last);
      const wish = type === "POP" && trail.wentBack() ? wishedFocus(left) : undefined;
      const opener = type === "POP" ? openers.get(key) : undefined;
      const find = () => {
        if (wish) return document.getElementById(wish);
        return opener ? (locate(opener) ?? null) : mainHeading();
      };
      return waitFor(find, (el) => {
        const target = el ?? mainHeading() ?? mainRegion();
        if (target && !heldByView(target)) focusIt(target);
        // Back puts the old scroll position back in the next frame: the wished control stays in sight after it.
        if (wish && el) requestAnimationFrame(() => el.scrollIntoView?.({ block: "nearest" }));
        done();
      });
    },
  };
}

/**
 * Whether the view keeps the focus from `target`, because it placed it itself: an open layer (US-QS-15), or the field its
 * address lands on, marked `data-landed` (US-LIC-05, F-0131), also when that field is there before the focus moves. Taking
 * it away would leave a first field once, which a form then reports as left empty (US-BES-10, SG-FORM-05).
 */
function heldByView(target: Element): boolean {
  if (document.activeElement?.hasAttribute("data-landed")) return true;
  const layers = Array.from(document.querySelectorAll('[role="dialog"][data-state="open"]'));
  return layers.length > 0 && !layers.some((layer) => layer.contains(target));
}

/** Finds the described control again: by id, otherwise by tag, address and visible text. */
function locate(o: Opener): HTMLElement | null {
  const byId = o.id ? document.getElementById(o.id) : null;
  if (byId) return byId;
  const same = Array.from(document.querySelectorAll<HTMLElement>(o.tag)).filter(
    (el) => el.getAttribute("href") === o.href && label(el) === o.text,
  );
  // The header and the bottom bar both list a destination; the one that is shown can take the focus.
  return same.find((el) => el.checkVisibility?.() ?? true) ?? null;
}

/** Calls `done` as soon as `find` yields an element, watching the page while a lazy view loads; `cancel` stops it. */
function waitFor(find: () => HTMLElement | null, done: (el: HTMLElement | null) => void) {
  const first = find();
  if (first) {
    done(first);
    return () => undefined;
  }
  let finished = false;
  const stop = () => {
    finished = true;
    observer.disconnect();
    clearTimeout(timer);
    for (const type of ["keydown", "pointerdown"]) document.removeEventListener(type, stop, true);
  };
  const observer = new MutationObserver(() => {
    const el = find();
    if (el && !finished) {
      stop();
      done(el);
    }
  });
  // The person took over (key or tap): leave the focus alone.
  for (const type of ["keydown", "pointerdown"]) document.addEventListener(type, stop, true);
  const timer = setTimeout(() => {
    if (finished) return;
    stop();
    done(null);
  }, MAX_WAIT_MS);
  observer.observe(document.body, { childList: true, subtree: true });
  return stop;
}
