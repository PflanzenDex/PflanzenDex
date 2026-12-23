// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LetterStrip } from "./letter-strip";
import { bubbleMiddle } from "./letter-strip.bubble";

const WINDOW = 640;
/** The sticky top of the strip on a page (the top bar) and the room the bottom bar takes. */
const STICKY_TOP = 57;
const BAR_ROOM = 80;
const PRESENT = new Set(["A", "M"]);

/** Where the elements stand; a test changes it, as a scroll would. */
const layout = {
  column: { top: 300, height: 5000 },
  region: { top: 200, height: 300 },
  frame: { top: 300, left: 316, width: 44, height: 260 },
  /** What a transformed ancestor adds to a `fixed` element. */
  shift: 0,
};

const px = (value: string) => parseFloat(value) || 0;

function frameRect(el: HTMLElement) {
  if (el.style.position !== "fixed") return layout.frame;
  return {
    top: px(el.style.top) + layout.shift,
    left: px(el.style.left) + layout.shift,
    width: px(el.style.width),
    height: px(el.style.height),
  };
}

function rectOf(el: HTMLElement) {
  if (el.hasAttribute("data-letter-column")) return layout.column;
  if (el.hasAttribute("data-scroll-region")) return layout.region;
  if (el.hasAttribute("data-letter-frame")) return frameRect(el);
  const frame = el.closest<HTMLElement>("[data-letter-frame]");
  return frame ? frameRect(frame) : { top: 0, height: 0 };
}

const realStyle = window.getComputedStyle.bind(window);
const innerHeight = window.innerHeight;

beforeEach(() => {
  Object.assign(layout, {
    column: { top: 300, height: 5000 },
    frame: { top: 300, left: 316, width: 44, height: 260 },
    shift: 0,
  });
  Object.defineProperty(window, "innerHeight", { value: WINDOW, configurable: true });
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const box = rectOf(this as HTMLElement);
    return { ...box, bottom: box.top + box.height } as DOMRect;
  });
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (
    this: HTMLElement,
  ) {
    if (this.hasAttribute("data-letter-room")) return BAR_ROOM;
    return this.hasAttribute("data-letter-bubble") ? 64 : 0;
  });
  vi.spyOn(window, "getComputedStyle").mockImplementation((el, pseudo) => {
    const style = realStyle(el, pseudo);
    if (el.hasAttribute("data-letter-frame"))
      Object.defineProperty(style, "top", { value: `${STICKY_TOP}px`, configurable: true });
    return style;
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  Object.defineProperty(window, "innerHeight", { value: innerHeight, configurable: true });
});

function show(inSheet = false) {
  const strip = <LetterStrip label="Zum Buchstaben springen" present={PRESENT} onJump={vi.fn()} />;
  render(inSheet ? <div data-scroll-region="">{strip}</div> : strip);
  const slider = screen.getByRole("slider", { name: "Zum Buchstaben springen" });
  const frame = slider.closest<HTMLElement>("[data-letter-frame]") as HTMLElement;
  return { slider, frame };
}

const nextFrame = () => act(() => new Promise<void>((done) => requestAnimationFrame(() => done())));

const bubble = () => document.querySelector<HTMLElement>("[data-letter-bubble]");

describe("US-QS-15 · SG-LIST-11 the strip stays in the visible part of the list (owner decision 2026-12-23)", () => {
  // The visible part of a page: from the sticky top (57) down to the window bottom less the bottom bar (640 - 80 = 560).
  it.each([
    ["at its start, from the list top to the bar", { top: 300, height: 5000 }, "260px"],
    ["in the middle of a long list, the whole visible part", { top: -900, height: 5000 }, "503px"],
    ["at its end, down to the list bottom", { top: -4600, height: 5000 }, "343px"],
    ["never taller than a list shorter than the window", { top: 100, height: 120 }, "120px"],
    ["gone while the list is off screen", { top: 700, height: 5000 }, "0px"],
  ])("US-QS-15 · SG-LIST-11 %s", (_name, column, height) => {
    layout.column = column;
    expect(show().frame.style.height).toBe(height);
  });

  it("US-QS-15 · SG-LIST-11 follows a scroll of the page", async () => {
    const { frame } = show();
    layout.column = { top: -900, height: 5000 };
    fireEvent.scroll(document);
    await nextFrame();
    expect(frame.style.height).toBe("503px");
  });

  it("US-QS-15 · SG-LIST-11 in a sheet the visible part is the scroll region around the list, not the page's bars", () => {
    layout.column = { top: -100, height: 2000 };
    expect(show(true).frame.style.height).toBe("300px");
  });

  it("US-QS-15 a column without a layout is left alone", () => {
    layout.column = { top: 0, height: 0 };
    expect(show().frame.style.height).toBe("");
  });

  it("US-QS-15 · SG-LIST-11 the strip is sticky at the top of the visible part, the column keeps the width and no height of its own", () => {
    const { frame } = show();
    const column = frame.parentElement as HTMLElement;
    expect(frame.className).toContain("sticky");
    expect(frame.className).toContain("var(--header-clearance");
    expect(column.className).toContain("[contain:size]");
    expect(column.className).toContain("w-11");
  });
});

describe("US-QS-15 · SG-LIST-11 the strip does not move or grow under the finger", () => {
  it("US-QS-15 · SG-LIST-11 is held where it is from pointerdown to pointerup, whatever the page does", async () => {
    const { slider, frame } = show();
    fireEvent.pointerDown(slider, { clientY: 400, pointerId: 1 });
    const held = () =>
      (["position", "top", "left", "width", "height"] as const).map((p) => frame.style[p]);
    expect(held()).toEqual(["fixed", "300px", "316px", "44px", "260px"]);
    // The jumps scroll the page: the list moves up, the strip stays.
    layout.column = { top: -900, height: 5000 };
    fireEvent.scroll(document);
    await nextFrame();
    expect(held()).toEqual(["fixed", "300px", "316px", "44px", "260px"]);
    fireEvent.pointerUp(slider, { pointerId: 1 });
    expect(held()).toEqual(["", "", "", "", "503px"]);
  });

  it("US-QS-15 · SG-LIST-11 is let go when the browser cancels the touch", () => {
    const { slider, frame } = show();
    fireEvent.pointerDown(slider, { clientY: 400, pointerId: 1 });
    fireEvent.pointerCancel(slider, { pointerId: 1 });
    expect(frame.style.position).toBe("");
  });

  it("US-QS-15 · SG-LIST-11 stays where it is under a transformed ancestor, which moves the origin of fixed", () => {
    layout.shift = 40;
    const { slider, frame } = show();
    fireEvent.pointerDown(slider, { clientY: 400, pointerId: 1 });
    expect([frame.style.top, frame.style.left]).toEqual(["260px", "276px"]);
  });
});

describe("US-QS-15 · SG-LIST-11 the large letter stands beside the finger", () => {
  const strip = { top: 100, height: 400 };
  it.each([
    ["at the height of the finger", 300, strip, 300],
    ["wholly inside the strip at its top", 90, strip, 132],
    ["wholly inside the strip at its bottom", 520, strip, 468],
    ["at the middle of a strip lower than the letter", 90, { top: 300, height: 40 }, 320],
    ["inside the window with a strip at its lower edge", 630, { top: 620, height: 20 }, 608],
    ["inside the window with a strip at its upper edge", 2, { top: 0, height: 20 }, 32],
  ])("US-QS-15 · SG-LIST-11 %s", (_name, finger, at, middle) => {
    expect(bubbleMiddle(finger, at, 64, WINDOW)).toBe(middle);
  });

  it("US-QS-15 · SG-LIST-11 hangs on the strip and follows the finger", () => {
    const { slider, frame } = show();
    fireEvent.pointerDown(slider, { clientY: 400, pointerId: 1 });
    expect(frame.contains(bubble())).toBe(true);
    expect(slider.contains(bubble())).toBe(false);
    expect(bubble()?.style.top).toBe("100px");
    fireEvent.pointerMove(slider, { clientY: 300, pointerId: 1 });
    expect(bubble()?.style.top).toBe("32px");
  });
});
