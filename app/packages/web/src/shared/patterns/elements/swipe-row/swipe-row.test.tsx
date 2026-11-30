// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SwipeRow } from "./swipe-row";
import { finger, setReducedMotion, sizeRows } from "./swipe-row.test-helpers";

const onSwipe = vi.fn<() => void>();
const onLongPress = vi.fn<() => void>();
const onClick = vi.fn<() => void>();

/** Rows are 300 px wide in jsdom (no layout): the threshold of 40 % is 120 px (starting value, assumption). */
beforeEach(() => {
  sizeRows(300);
  setReducedMotion(false);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
  delete document.documentElement.dataset.motion;
  setReducedMotion(false);
});

function show(props: Partial<React.ComponentProps<typeof SwipeRow>> = {}) {
  return render(
    <SwipeRow onSwipe={onSwipe} {...props}>
      <button type="button" onClick={onClick}>
        Zeile
      </button>
    </SwipeRow>,
  );
}

const target = () => screen.getByText("Zeile");
const moving = () => target().closest("[data-swipe-row]") as HTMLElement;
const shift = () => moving().style.getPropertyValue("--row-x");

const press = (x: number, y = 100) => finger.press(target(), x, y);
const move = (x: number, y = 100) => finger.move(target(), x, y);
const lift = (x: number, y = 100) => finger.lift(target(), x, y);
const swipe = (from: number, to: number, y = 100) => finger.swipe(target(), from, to, y);

describe("US-QS-18 a swipe on a row towards its trailing edge is a shortcut for the round check (issue 2434)", () => {
  it("US-QS-18 a swipe past 40 % of the row width calls onSwipe once", () => {
    show();
    swipe(100, 230);
    expect(onSwipe).toHaveBeenCalledTimes(1);
  });

  it("US-QS-18 a swipe under the threshold writes nothing and the row returns to its place", () => {
    show();
    swipe(100, 200);
    expect(onSwipe).not.toHaveBeenCalled();
    expect(shift()).toBe("0px");
  });

  it("US-QS-18 a swipe that ends in a vertical scroll writes nothing", () => {
    show();
    press(100, 100);
    move(130, 200);
    lift(230, 400);
    expect(onSwipe).not.toHaveBeenCalled();
    expect(shift()).toBe("0px");
  });

  it("US-QS-18 a browser that takes the touch for a scroll cancels the press: nothing is written", () => {
    show();
    press(100);
    move(150);
    finger.cancel(target());
    lift(300);
    expect(onSwipe).not.toHaveBeenCalled();
    expect(shift()).toBe("0px");
  });

  it("US-QS-18 · SG-TOUCH-04 a swipe that starts at the leading edge of the screen writes nothing (the edge swipe for Back)", () => {
    show();
    swipe(10, 300);
    expect(onSwipe).not.toHaveBeenCalled();
    expect(shift()).toBe("0px");
  });

  it("US-QS-18 · SG-TOUCH-04 a swipe that starts at the trailing edge of the screen writes nothing", () => {
    show();
    swipe(385, 20);
    swipe(380, 395);
    expect(onSwipe).not.toHaveBeenCalled();
  });

  it("US-QS-18 a swipe towards the leading edge writes nothing and does not move the row", () => {
    show();
    press(300);
    move(100);
    expect(shift()).toBe("0px");
    lift(100);
    expect(onSwipe).not.toHaveBeenCalled();
  });

  it("US-QS-18 a mouse drag writes nothing: a swipe is a touch gesture", () => {
    show();
    fireEvent.pointerDown(target(), { clientX: 100, clientY: 100, pointerType: "mouse" });
    fireEvent.pointerMove(target(), { clientX: 260, clientY: 100, pointerType: "mouse" });
    fireEvent.pointerUp(target(), { clientX: 260, clientY: 100, pointerType: "mouse" });
    expect(onSwipe).not.toHaveBeenCalled();
  });

  it("US-QS-18 a row that is disabled takes no swipe", () => {
    show({ disabled: true });
    swipe(100, 260);
    expect(onSwipe).not.toHaveBeenCalled();
  });

  it("US-QS-18 the row follows the finger towards its trailing edge, and a release past the threshold ends the drag", () => {
    show();
    press(100);
    move(160);
    expect(shift()).toBe("60px");
    move(250);
    expect(shift()).toBe("150px");
    lift(250);
    expect(shift()).toBe("0px");
  });

  it("US-QS-18 the drag shows a mark behind the row that is complete at the threshold", () => {
    const { container } = show();
    press(100);
    move(160);
    const mark = container.querySelector("[data-swipe-mark]") as HTMLElement;
    expect(mark.getAttribute("aria-hidden")).toBe("true");
    expect(mark.getAttribute("data-reached")).toBe("false");
    move(240);
    expect(mark.getAttribute("data-reached")).toBe("true");
  });

  it("US-QS-18 a swipe that ends on a button does not click it", () => {
    show();
    swipe(100, 230);
    fireEvent.click(target());
    expect(onClick).not.toHaveBeenCalled();
    fireEvent.click(target());
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("US-QS-18 a short drag that stays under the threshold does not click the button below it either", () => {
    show();
    swipe(100, 160);
    fireEvent.click(target());
    expect(onClick).not.toHaveBeenCalled();
  });

  it("US-QS-18 a tap on the row writes nothing through the swipe", () => {
    show();
    press(100);
    lift(100);
    expect(onSwipe).not.toHaveBeenCalled();
  });

  it("US-QS-18 the row asks for the vertical pan only, so the list keeps scrolling", () => {
    show();
    expect((moving().getAttribute("class") ?? "").split(" ")).toContain("touch-pan-y");
  });

  it("US-QS-18 under reduced motion the row does not follow the finger, and the same swipe writes the same", () => {
    setReducedMotion(true);
    show();
    press(100);
    move(160);
    expect(shift()).toBe("0px");
    move(250);
    expect(shift()).toBe("0px");
    lift(250);
    expect(onSwipe).toHaveBeenCalledTimes(1);
  });

  it("US-QS-18 under reduced motion a swipe under the threshold still writes nothing", () => {
    setReducedMotion(true);
    show();
    swipe(100, 200);
    expect(onSwipe).not.toHaveBeenCalled();
  });
});

describe("US-QS-18 a long press on a row is the shortcut for the selection mode (issue 2434)", () => {
  it("US-QS-18 a press that stays for 500 ms calls onLongPress once, and its release swipes and clicks nothing", () => {
    vi.useFakeTimers();
    show({ onLongPress });
    press(100);
    act(() => vi.advanceTimersByTime(499));
    expect(onLongPress).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(onLongPress).toHaveBeenCalledTimes(1);
    lift(100);
    fireEvent.click(target());
    expect(onSwipe).not.toHaveBeenCalled();
    expect(onClick).not.toHaveBeenCalled();
  });

  it("US-QS-18 a release before 500 ms is a tap: no long press", () => {
    vi.useFakeTimers();
    show({ onLongPress });
    press(100);
    act(() => vi.advanceTimersByTime(300));
    lift(100);
    act(() => vi.advanceTimersByTime(600));
    expect(onLongPress).not.toHaveBeenCalled();
  });

  it("US-QS-18 a finger that moves past the slop is no long press", () => {
    vi.useFakeTimers();
    show({ onLongPress });
    press(100);
    move(140);
    act(() => vi.advanceTimersByTime(700));
    expect(onLongPress).not.toHaveBeenCalled();
  });

  it("US-QS-18 a cancelled press is no long press", () => {
    vi.useFakeTimers();
    show({ onLongPress });
    press(100);
    finger.cancel(target());
    act(() => vi.advanceTimersByTime(700));
    expect(onLongPress).not.toHaveBeenCalled();
  });

  it("US-QS-18 a long press that starts at the edge of the screen is none", () => {
    vi.useFakeTimers();
    show({ onLongPress });
    press(5);
    act(() => vi.advanceTimersByTime(700));
    expect(onLongPress).not.toHaveBeenCalled();
  });

  it("US-QS-18 a disabled row takes no long press, and one without onLongPress does nothing", () => {
    vi.useFakeTimers();
    const first = show({ onLongPress, disabled: true });
    press(100);
    act(() => vi.advanceTimersByTime(700));
    lift(100);
    expect(onLongPress).not.toHaveBeenCalled();
    first.unmount();
    show();
    press(100);
    act(() => vi.advanceTimersByTime(700));
    lift(100);
    fireEvent.click(target());
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("US-QS-18 the context menu of a long press is not shown", () => {
    vi.useFakeTimers();
    show({ onLongPress });
    press(100);
    act(() => vi.advanceTimersByTime(600));
    const allowed = fireEvent.contextMenu(target());
    expect(allowed).toBe(false);
  });

  it("US-QS-18 the click after a long press is swallowed even when the row is gone, once and only just after the release", () => {
    vi.useFakeTimers();
    render(
      <>
        <SwipeRow onSwipe={onSwipe} onLongPress={onLongPress}>
          <p>Zeile</p>
        </SwipeRow>
        <button type="button" onClick={onClick}>
          Daneben
        </button>
      </>,
    );
    const other = screen.getByText("Daneben");
    press(100);
    act(() => vi.advanceTimersByTime(600));
    fireEvent.pointerUp(other, {
      clientX: 100,
      clientY: 100,
      ...{ pointerType: "touch", pointerId: 1 },
    });
    fireEvent.click(other);
    expect(onClick).not.toHaveBeenCalled();
    fireEvent.click(other);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("US-QS-18 a click that comes long after the release of a long press is a tap of its own", () => {
    vi.useFakeTimers();
    render(
      <>
        <SwipeRow onSwipe={onSwipe} onLongPress={onLongPress}>
          <p>Zeile</p>
        </SwipeRow>
        <button type="button" onClick={onClick}>
          Daneben
        </button>
      </>,
    );
    const other = screen.getByText("Daneben");
    press(100);
    act(() => vi.advanceTimersByTime(600));
    fireEvent.pointerUp(other, {
      clientX: 100,
      clientY: 100,
      ...{ pointerType: "touch", pointerId: 1 },
    });
    act(() => vi.advanceTimersByTime(500));
    fireEvent.click(other);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("US-QS-18 a new press, or a cancelled one, ends the wait for the click after a long press", () => {
    vi.useFakeTimers();
    render(
      <>
        <SwipeRow onSwipe={onSwipe} onLongPress={onLongPress}>
          <p>Zeile</p>
        </SwipeRow>
        <button type="button" onClick={onClick}>
          Daneben
        </button>
      </>,
    );
    const other = screen.getByText("Daneben");
    press(100);
    act(() => vi.advanceTimersByTime(600));
    finger.cancel(other);
    fireEvent.pointerUp(other, {
      clientX: 100,
      clientY: 100,
      ...{ pointerType: "touch", pointerId: 2 },
    });
    fireEvent.click(other);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("US-QS-18 a context menu that the browser opens before the 500 ms is taken as the long press, and is not shown", () => {
    vi.useFakeTimers();
    show({ onLongPress });
    press(100);
    act(() => vi.advanceTimersByTime(300));
    expect(fireEvent.contextMenu(target())).toBe(false);
    expect(onLongPress).toHaveBeenCalledTimes(1);
    act(() => vi.advanceTimersByTime(600));
    expect(onLongPress).toHaveBeenCalledTimes(1);
  });

  it("US-QS-18 a menu of the context button outside a long press stays allowed", () => {
    show({ onLongPress });
    expect(fireEvent.contextMenu(target())).toBe(true);
  });
});
