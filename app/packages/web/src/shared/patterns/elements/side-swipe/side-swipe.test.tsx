// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { CSSProperties, ReactNode } from "react";
import { createPortal } from "react-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SwipeCard } from "../swipe-card/swipe-card";
import { SwipeRow } from "../swipe-row/swipe-row";
import { EDGE_PX, useSideSwipe } from "./side-swipe";

const steps = vi.fn();
const clicked = vi.fn();

function Box(props: { children?: ReactNode; dir?: "rtl" }) {
  const swipe = useSideSwipe(steps);
  return (
    <div {...(props.dir ? { dir: props.dir } : {})}>
      <div data-testid="box" {...swipe}>
        <p>text</p>
        <button onClick={clicked}>under the finger</button>
        {props.children}
      </div>
    </div>
  );
}

const box = () => screen.getByTestId("box");
type Init = { pointerId?: number; pointerType?: string; isPrimary?: boolean };
const finger = (init: Init = {}) => ({
  pointerId: 1,
  pointerType: "touch",
  isPrimary: true,
  clientY: 300,
  ...init,
});
const down = (target: Element, x: number, init?: Init) =>
  fireEvent.pointerDown(target, { ...finger(init), clientX: x });
const up = (target: Element, x: number, init?: Init) =>
  fireEvent.pointerUp(target, { ...finger(init), clientX: x });
/** A swipe on `target`; the default goes to the left, far enough and fast. */
const swipe = (target: Element, from = 500, to = 200, init?: Init) => {
  down(target, from, init);
  up(target, to, init);
};

const zoom = (scale: number) =>
  Object.defineProperty(window, "visualViewport", {
    configurable: true,
    value: { scale, addEventListener: () => undefined, removeEventListener: () => undefined },
  });

/** jsdom has no layout: says how wide an element is and how wide its content is. */
function sizes(element: Element, scrollWidth: number, clientWidth: number) {
  Object.defineProperty(element, "scrollWidth", { configurable: true, value: scrollWidth });
  Object.defineProperty(element, "clientWidth", { configurable: true, value: clientWidth });
}

afterEach(() => {
  cleanup();
  steps.mockClear();
  clicked.mockClear();
  window.getSelection()?.removeAllRanges();
  Reflect.deleteProperty(window, "visualViewport");
  document.body.replaceChildren();
});

describe("US-QS-34 the shared sideways swipe", () => {
  it("US-QS-34 · SG-TOUCH-06 a swipe to the left is the next step and to the right the previous one, of a finger or a pen", () => {
    render(<Box />);
    swipe(box(), 500, 200);
    swipe(box(), 200, 500, { pointerType: "pen" });
    expect(steps.mock.calls).toEqual([["next"], ["previous"]]);
  });

  it("US-QS-34 · SG-TOUCH-07 in a right-to-left language the directions are mirrored", () => {
    render(<Box dir="rtl" />);
    swipe(box(), 500, 200);
    swipe(box(), 200, 500);
    expect(steps.mock.calls).toEqual([["previous"], ["next"]]);
  });

  it("US-QS-34 · SG-TOUCH-08 a mouse, a touch at the edge, a vertical, a short and a cancelled touch do nothing", () => {
    render(<Box />);
    swipe(box(), 500, 200, { pointerType: "mouse" });
    swipe(box(), EDGE_PX - 1, 400);
    swipe(box(), window.innerWidth - EDGE_PX + 1, 400);
    fireEvent.pointerDown(box(), { ...finger(), clientX: 500, clientY: 100 });
    fireEvent.pointerUp(box(), { ...finger(), clientX: 450, clientY: 600 });
    swipe(box(), 500, 480);
    down(box(), 500);
    fireEvent.pointerCancel(box(), finger());
    up(box(), 200);
    expect(steps).not.toHaveBeenCalled();
  });

  it("US-QS-34 · SG-TOUCH-08 nothing happens when a second finger comes down during the touch", () => {
    render(<Box />);
    down(box(), 500);
    down(box(), 600, { pointerId: 2, isPrimary: false });
    up(box(), 200);
    // The second finger may be anywhere, also outside the area.
    down(box(), 500, { pointerId: 3 });
    fireEvent.pointerDown(document.body, { ...finger({ pointerId: 4, isPrimary: false }) });
    up(box(), 200, { pointerId: 3 });
    expect(steps).not.toHaveBeenCalled();
    // The next touch counts again.
    swipe(box(), 500, 200, { pointerId: 5 });
    expect(steps).toHaveBeenCalledExactlyOnceWith("next");
  });

  it("US-QS-34 · SG-TOUCH-08 nothing happens when a finger was down before the touch", () => {
    render(<Box />);
    swipe(box(), 500, 200, { pointerId: 2, isPrimary: false });
    expect(steps).not.toHaveBeenCalled();
  });

  it("US-QS-34 · SG-TOUCH-08 nothing happens on a page that is zoomed by pinch", () => {
    render(<Box />);
    zoom(2);
    swipe(box());
    zoom(1);
    down(box(), 500);
    zoom(1.5);
    up(box(), 200);
    expect(steps).not.toHaveBeenCalled();
    zoom(1);
    swipe(box());
    expect(steps).toHaveBeenCalledExactlyOnceWith("next");
  });

  it.each([
    [
      "a swipe card",
      <div key="" data-keeps-swipe="">
        <p>keep</p>
      </div>,
    ],
    ["a text field", <input key="" aria-label="keep" />],
    ["a text area", <textarea key="" aria-label="keep" />],
    [
      "editable text",
      <div key="" contentEditable suppressContentEditableWarning>
        <p>keep</p>
      </div>,
    ],
    [
      "a slider or the letter strip",
      <div key="" role="slider" tabIndex={0} aria-valuenow={1}>
        <p>keep</p>
      </div>,
    ],
    [
      "a sheet or dialog",
      <div key="" role="dialog" aria-label="d">
        <p>keep</p>
      </div>,
    ],
    [
      "a menu",
      <div key="" role="menu">
        <p>keep</p>
      </div>,
    ],
    [
      "a list box",
      <div key="" role="listbox" aria-label="l">
        <p>keep</p>
      </div>,
    ],
  ])("US-QS-34 · SG-TOUCH-08 a swipe that starts on %s stays with it", (_name, element) => {
    render(<Box>{element}</Box>);
    swipe(screen.queryByText("keep") ?? screen.getByLabelText("keep"));
    expect(steps).not.toHaveBeenCalled();
  });

  it("US-QS-34 · SG-TOUCH-08 a strip that scrolls sideways keeps the swipe, one that fits does not", () => {
    const strip: CSSProperties = { overflowX: "auto" };
    render(
      <Box>
        <div data-testid="strip" style={strip}>
          <span>chip</span>
        </div>
      </Box>,
    );
    sizes(screen.getByTestId("strip"), 700, 300);
    swipe(screen.getByText("chip"));
    expect(steps).not.toHaveBeenCalled();
    sizes(screen.getByTestId("strip"), 300, 300);
    swipe(screen.getByText("chip"));
    expect(steps).toHaveBeenCalledExactlyOnceWith("next");
  });

  it("US-QS-34 · SG-TOUCH-08 the swipe card of a deck and a swipeable row keep their own swipe", () => {
    render(
      <Box>
        <SwipeCard exit={null} stamps={null} onSwipe={() => {}} onExited={() => {}}>
          <p>card</p>
        </SwipeCard>
        <SwipeRow onSwipe={() => {}}>
          <p>row</p>
        </SwipeRow>
      </Box>,
    );
    swipe(screen.getByText("card"));
    swipe(screen.getByText("row"));
    expect(steps).not.toHaveBeenCalled();
  });

  it("US-QS-34 · SG-TOUCH-08 selected text keeps the swipe", () => {
    render(<Box />);
    window.getSelection()?.selectAllChildren(screen.getByText("text"));
    swipe(screen.getByText("text"));
    expect(steps).not.toHaveBeenCalled();
  });

  it("US-QS-34 · SG-TOUCH-08 nothing changes behind an open sheet, menu or viewer, also one drawn elsewhere (a portal)", () => {
    const layer = document.createElement("div");
    document.body.append(layer);
    const { rerender } = render(<Box>{createPortal(<p>in the portal</p>, layer)}</Box>);
    // React events bubble through a portal to the box, the DOM does not.
    swipe(screen.getByText("in the portal"));
    expect(steps).not.toHaveBeenCalled();
    rerender(<Box />);
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    document.body.append(dialog);
    swipe(box());
    expect(steps).not.toHaveBeenCalled();
  });

  it("US-QS-34 inside a sheet the swipe of its own content still counts", () => {
    render(
      <div role="dialog" aria-label="Blatt">
        <Box />
      </div>,
    );
    swipe(box());
    expect(steps).toHaveBeenCalledExactlyOnceWith("next");
  });

  it("US-QS-34 a finished swipe does not also click what lies under the finger or pen", () => {
    render(<Box />);
    const button = screen.getByRole("button", { name: "under the finger" });
    swipe(button, 500, 200, { pointerType: "pen" });
    fireEvent.click(button, { detail: 1 });
    expect(steps).toHaveBeenCalledTimes(1);
    expect(clicked).not.toHaveBeenCalled();
    // The next tap counts, and a key press or a click of the code always does.
    down(button, 300);
    up(button, 300);
    fireEvent.click(button, { detail: 1 });
    expect(clicked).toHaveBeenCalledTimes(1);
    swipe(button);
    fireEvent.click(button, { detail: 0 });
    expect(clicked).toHaveBeenCalledTimes(2);
  });
});
