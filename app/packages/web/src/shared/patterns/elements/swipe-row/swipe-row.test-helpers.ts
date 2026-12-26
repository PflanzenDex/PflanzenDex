import { fireEvent } from "@testing-library/react";

/**
 * Test helpers of the swipe on a row (jsdom has no layout and no touch). The global test setup answers every media query
 * that is no width with "matches", so reduced motion is on in every test until `setReducedMotion(false)` says otherwise.
 */

/** Sets the device preference "reduce motion" for the rest of the test. */
export function setReducedMotion(reduce: boolean): void {
  window.matchMedia = ((query: string) => ({
    matches: reduce && query.includes("reduce"),
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}

/** Rows are `width` px wide in jsdom, the screen 390 px: the threshold of 40 % is then 120 px for a width of 300. */
export function sizeRows(width = 300): void {
  Object.defineProperty(HTMLElement.prototype, "clientWidth", {
    configurable: true,
    get: () => width,
  });
  Object.defineProperty(window, "innerWidth", { configurable: true, value: 390 });
}

const touch = { pointerType: "touch", pointerId: 1 };

/** One finger on `target`: press, move and release at the given x positions on one line (y 100). */
export const finger = {
  press: (target: Element, x: number, y = 100) =>
    fireEvent.pointerDown(target, { clientX: x, clientY: y, ...touch }),
  move: (target: Element, x: number, y = 100) =>
    fireEvent.pointerMove(target, { clientX: x, clientY: y, ...touch }),
  lift: (target: Element, x: number, y = 100) =>
    fireEvent.pointerUp(target, { clientX: x, clientY: y, ...touch }),
  cancel: (target: Element) => fireEvent.pointerCancel(target, { ...touch }),
  /** A whole swipe: press at `from`, move to `to`, release there. */
  swipe(target: Element, from: number, to: number, y = 100) {
    finger.press(target, from, y);
    finger.move(target, to, y);
    finger.lift(target, to, y);
  },
};
