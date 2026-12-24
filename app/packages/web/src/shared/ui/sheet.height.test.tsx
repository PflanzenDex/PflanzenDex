// @vitest-environment jsdom
import { useState } from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { Sheet, SheetContent } from "./sheet";
import {
  heightOf,
  layout,
  maxOf,
  minOf,
  setWindowHeight,
  stubBoxes,
  stubSheetLayout,
} from "./sheet.test-helpers";

// US-QS-15, sheet heights (owner decision 4 of 2026-11-21, issue 2412; owner answers 2026-11-21, issue 2415; owner decisions
// of 2026-12-22, issue 3074). jsdom has no layout: `stubSheetLayout` gives the sheet, its header and its body the sizes of
// `layout`. The window is 800 px high, so the opening height is at most 600 px (3/4) and full is 800 px.

let reduced = false;

beforeEach(() => {
  reduced = false;
  window.matchMedia = ((query: string) => ({
    matches: reduced && query.includes("prefers-reduced-motion"),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
    onchange: null,
  })) as unknown as typeof window.matchMedia;
  layout.header = 90;
  layout.content = 200;
  stubSheetLayout();
  stubBoxes();
  setWindowHeight(800);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  document.documentElement.style.fontSize = "";
});

function Example(props: { onOpenChange?: (open: boolean) => void; title?: string }) {
  return (
    <AnnouncerProvider>
      <Sheet open onOpenChange={props.onOpenChange ?? (() => undefined)}>
        <SheetContent title={props.title ?? "Filter"}>
          <button>Anwenden</button>
        </SheetContent>
      </Sheet>
    </AnnouncerProvider>
  );
}

const sheetOf = () => screen.findByRole("dialog", { name: "Filter" });
const live = () => document.querySelector('[aria-live="polite"]')?.textContent?.trim() ?? "";
const handleOf = () => screen.getByRole("separator", { name: "Höhe ändern" });

/** A drag on the handle: the finger goes down at `from` and moves to each of `to`, then lets go. */
function drag(from: number, ...to: number[]) {
  const handle = handleOf();
  const base = { pointerId: 1, pointerType: "touch", button: 0, isPrimary: true };
  fireEvent.pointerDown(handle, { ...base, clientY: from });
  for (const y of to) fireEvent.pointerMove(handle, { ...base, clientY: y });
  fireEvent.pointerUp(handle, { ...base, clientY: to[to.length - 1] ?? from });
}

/** A tap on the handle: the finger goes down and up at the same place, and the browser sends the click. */
function tap() {
  const handle = handleOf();
  const base = { pointerId: 1, pointerType: "touch", button: 0, isPrimary: true };
  fireEvent.pointerDown(handle, { ...base, clientY: 500 });
  fireEvent.pointerUp(handle, { ...base, clientY: 500 });
  fireEvent.click(handle);
}

describe("US-QS-15 · a sheet opens at its fitting height or at most at 3/4 of the window", () => {
  it("US-QS-15 a sheet whose content fits within 3/4 of the visible window opens at the height of its content", async () => {
    render(<Example />);
    const sheet = await sheetOf();
    await waitFor(() => expect(sheet.getAttribute("data-sheet-height")).toBe("fit"));
    expect(heightOf(sheet)).toBe("auto");
    expect(maxOf(sheet)).toBe("600px");
    // One height: the handle is no control to focus.
    expect(screen.queryByRole("separator")).toBeNull();
  });

  it("US-QS-15 a content longer than half but within 3/4 opens at its own height, with one height", async () => {
    layout.content = 450;
    render(<Example />);
    const sheet = await sheetOf();
    await waitFor(() => expect(maxOf(sheet)).toBe("600px"));
    expect(sheet.getAttribute("data-sheet-height")).toBe("fit");
    expect(heightOf(sheet)).toBe("auto");
    expect(screen.queryByRole("separator")).toBeNull();
  });

  it("US-QS-15 a sheet with a longer content opens at 3/4 of the visible window height, with the full height as its second", async () => {
    layout.content = 1200;
    render(<Example />);
    const sheet = await sheetOf();
    await waitFor(() => expect(sheet.getAttribute("data-sheet-height")).toBe("two"));
    expect(heightOf(sheet)).toBe("600px");
    expect(handleOf().getAttribute("aria-valuetext")).toBe("Filter, Teilhöhe");
    expect(handleOf().getAttribute("aria-valuenow")).toBe("75");
    expect(handleOf().getAttribute("aria-valuemin")).toBe("75");
    expect(handleOf().getAttribute("aria-valuemax")).toBe("100");
    tap();
    expect(handleOf().getAttribute("aria-valuenow")).toBe("100");
    expect(handleOf().getAttribute("aria-valuemin")).toBe("75");
  });

  it("US-QS-15 the opening height is 3/4 of the visible window: a shorter window gives a lower one", async () => {
    layout.content = 1200;
    render(<Example />);
    const sheet = await sheetOf();
    await waitFor(() => expect(heightOf(sheet)).toBe("600px"));
    setWindowHeight(600);
    await waitFor(() => expect(heightOf(sheet)).toBe("450px"));
  });

  it.each([
    [600, "300px"],
    [500, "250px"],
  ])(
    "US-QS-15 · issue 2424 a sheet of half height in a window that shrinks to %i px takes its floor from that window, not the floor it had",
    async (window, floor) => {
      layout.content = 60;
      render(
        <AnnouncerProvider>
          <Sheet open onOpenChange={() => undefined}>
            <SheetContent title="Filter" halfHeight>
              <button>Anwenden</button>
            </SheetContent>
          </Sheet>
        </AnnouncerProvider>,
      );
      const sheet = await sheetOf();
      await waitFor(() => expect(minOf(sheet)).toBe("400px"));
      setWindowHeight(window);
      await waitFor(() => expect(minOf(sheet)).toBe(floor));
      expect(sheet.getAttribute("data-sheet-height")).toBe("fit");
    },
  );

  it("US-QS-15 at 200 % text, when title and actions do not fit within the opening height, the sheet opens at full height", async () => {
    document.documentElement.style.fontSize = "32px";
    layout.header = 450;
    layout.content = 1200;
    render(<Example />);
    const sheet = await sheetOf();
    await waitFor(() => expect(sheet.getAttribute("data-sheet-height")).toBe("full"));
    expect(heightOf(sheet)).toBe("800px");
    // Only one height is left: nothing to switch.
    expect(screen.queryByRole("separator")).toBeNull();
  });

  it("US-QS-15 at both heights the content is the scroll region and the title and the actions stay", async () => {
    layout.content = 1200;
    render(<Example />);
    const sheet = await sheetOf();
    const region = sheet.querySelector<HTMLElement>("[data-scroll-region]");
    expect(region).not.toBeNull();
    expect(region?.className).toContain("overflow-y-auto");
    expect(region?.className).toContain("overscroll-contain");
    const title = within(sheet).getByRole("heading", { name: "Filter" });
    expect(region?.contains(title)).toBe(false);
    expect(region?.contains(within(sheet).getByRole("button", { name: "Schließen" }))).toBe(false);
    expect(region?.contains(within(sheet).getByRole("button", { name: "Anwenden" }))).toBe(true);
  });
});

describe("US-QS-15 · the handle changes the height by a tap, Enter and the arrow keys, and says so", () => {
  it("US-QS-32 · SG-SHEET-02 there is no 'Vollbild' or 'Teilhöhe' button: the handle is the one control of the height", async () => {
    layout.content = 1200;
    render(<Example />);
    const sheet = await sheetOf();
    await waitFor(() => expect(heightOf(sheet)).toBe("600px"));
    expect(screen.queryByRole("button", { name: "Vollbild" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Teilhöhe" })).toBeNull();
    expect(
      within(sheet)
        .getAllByRole("button")
        .map((b) => b.getAttribute("aria-label") ?? b.textContent),
    ).toEqual(["Schließen", "Anwenden"]);
  });

  it("US-QS-32 · SG-SHEET-02 a tap on the handle switches the height, says so once, and a second tap switches back", async () => {
    layout.content = 1200;
    render(<Example />);
    const sheet = await sheetOf();
    await waitFor(() => expect(heightOf(sheet)).toBe("600px"));
    tap();
    expect(heightOf(sheet)).toBe("800px");
    expect(live()).toBe("Filter, Vollbild");
    tap();
    expect(heightOf(sheet)).toBe("600px");
    expect(live()).toBe("Filter, Teilhöhe");
  });

  it("US-QS-32 · SG-SHEET-02 a press on the handle that was a drag is no tap and does not switch the height a second time", async () => {
    layout.content = 1200;
    render(<Example />);
    const sheet = await sheetOf();
    await waitFor(() => expect(heightOf(sheet)).toBe("600px"));
    // The drag snaps to the opening height again (80 px up is nearer to it); the click that follows it must not switch.
    drag(500, 420);
    expect(heightOf(sheet)).toBe("600px");
    fireEvent.click(handleOf());
    expect(heightOf(sheet)).toBe("600px");
    expect(live()).toBe("");
  });

  it("US-QS-32 · SG-SHEET-02 a drag that no click follows does not make a later click without a press (a screen reader, a script) count as a drag", async () => {
    layout.content = 1200;
    render(<Example />);
    const sheet = await sheetOf();
    await waitFor(() => expect(heightOf(sheet)).toBe("600px"));
    // The finger ends off the handle: the browser sends no click. The next click has no press before it, so it is a tap.
    drag(500, 420);
    await new Promise((resolve) => setTimeout(resolve, 10));
    fireEvent.click(handleOf());
    expect(heightOf(sheet)).toBe("800px");
    expect(live()).toBe("Filter, Vollbild");
  });

  it("US-QS-32 · SG-SHEET-02 Enter and Space on the focused handle switch the height", async () => {
    layout.content = 1200;
    render(<Example />);
    const sheet = await sheetOf();
    await waitFor(() => expect(heightOf(sheet)).toBe("600px"));
    handleOf().focus();
    await userEvent.keyboard("{Enter}");
    expect(heightOf(sheet)).toBe("800px");
    await userEvent.keyboard(" ");
    expect(heightOf(sheet)).toBe("600px");
    await userEvent.keyboard("{Enter}");
    expect(heightOf(sheet)).toBe("800px");
  });

  it("US-QS-15 the focused handle grows the sheet with arrow up and returns it to the opening height with arrow down", async () => {
    layout.content = 1200;
    render(<Example />);
    const sheet = await sheetOf();
    await waitFor(() => expect(heightOf(sheet)).toBe("600px"));
    handleOf().focus();
    await userEvent.keyboard("{ArrowUp}");
    expect(heightOf(sheet)).toBe("800px");
    // The value text of the handle says it, the live region does not say it a second time.
    expect(handleOf().getAttribute("aria-valuetext")).toBe("Filter, Vollbild");
    expect(live()).toBe("");
    await userEvent.keyboard("{ArrowDown}");
    expect(heightOf(sheet)).toBe("600px");
    expect(handleOf().getAttribute("aria-valuetext")).toBe("Filter, Teilhöhe");
    expect(live()).toBe("");
  });

  it("US-QS-15 arrow down at the opening height never closes the sheet and says nothing", async () => {
    layout.content = 1200;
    const onOpenChange = vi.fn();
    render(<Example onOpenChange={onOpenChange} />);
    const sheet = await sheetOf();
    await waitFor(() => expect(heightOf(sheet)).toBe("600px"));
    handleOf().focus();
    await userEvent.keyboard("{ArrowDown}{ArrowDown}");
    expect(heightOf(sheet)).toBe("600px");
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Filter" })).toBe(sheet);
    expect(live()).toBe("");
  });

  it("US-QS-15 the handle is a named control that the keyboard reaches, and a sheet does not focus it on open", async () => {
    layout.content = 1200;
    render(<Example />);
    const sheet = await sheetOf();
    const handle = await screen.findByRole("separator", { name: "Höhe ändern" });
    expect(handle.getAttribute("tabindex")).toBe("0");
    expect(handle.getAttribute("aria-orientation")).toBe("horizontal");
    await waitFor(() => expect(sheet.contains(document.activeElement)).toBe(true));
    expect(document.activeElement).not.toBe(handle);
    expect(document.activeElement).toBe(within(sheet).getByRole("button", { name: "Anwenden" }));
  });
});

describe("US-QS-15 · a drag on the handle changes the height, and only the handle", () => {
  it("US-QS-15 dragging the handle up and letting go snaps to the nearer height, full height here", async () => {
    layout.content = 1200;
    render(<Example />);
    const sheet = await sheetOf();
    await waitFor(() => expect(heightOf(sheet)).toBe("600px"));
    drag(500, 400, 150);
    expect(heightOf(sheet)).toBe("800px");
    expect(live()).toBe("Filter, Vollbild");
  });

  it("US-QS-15 the height follows the finger while it drags", async () => {
    layout.content = 1200;
    render(<Example />);
    const sheet = await sheetOf();
    await waitFor(() => expect(heightOf(sheet)).toBe("600px"));
    const handle = handleOf();
    const base = { pointerId: 1, pointerType: "touch", button: 0, isPrimary: true };
    fireEvent.pointerDown(handle, { ...base, clientY: 500 });
    fireEvent.pointerMove(handle, { ...base, clientY: 430 });
    expect(heightOf(sheet)).toBe("670px");
    fireEvent.pointerUp(handle, { ...base, clientY: 430 });
    // 670 px lies 70 px above the opening height and 130 px below full: the release snaps back.
    expect(heightOf(sheet)).toBe("600px");
  });

  it("US-QS-15 a drag that ends nearer to the opening height returns the sheet to it", async () => {
    layout.content = 1200;
    render(<Example />);
    const sheet = await sheetOf();
    await waitFor(() => expect(heightOf(sheet)).toBe("600px"));
    drag(500, 440);
    expect(heightOf(sheet)).toBe("600px");
    expect(live()).toBe("");
  });

  it("US-QS-15 dragging the handle of a sheet at full height a little down snaps back to the opening height", async () => {
    layout.content = 1200;
    render(<Example />);
    const sheet = await sheetOf();
    await waitFor(() => expect(heightOf(sheet)).toBe("600px"));
    tap();
    expect(heightOf(sheet)).toBe("800px");
    drag(100, 200, 260);
    expect(heightOf(sheet)).toBe("600px");
    expect(live()).toBe("Filter, Teilhöhe");
  });

  it("US-QS-15 dragging a sheet at its opening height far down past it closes it", async () => {
    layout.content = 1200;
    const onOpenChange = vi.fn();
    render(<Example onOpenChange={onOpenChange} />);
    const sheet = await sheetOf();
    await waitFor(() => expect(heightOf(sheet)).toBe("600px"));
    drag(500, 700, 900);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("US-QS-15 a short drag down from the opening height keeps the sheet open", async () => {
    layout.content = 1200;
    const onOpenChange = vi.fn();
    render(<Example onOpenChange={onOpenChange} />);
    const sheet = await sheetOf();
    await waitFor(() => expect(heightOf(sheet)).toBe("600px"));
    drag(500, 530);
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(heightOf(sheet)).toBe("600px");
  });

  it("US-QS-15 a swipe on the content scrolls the content and does not change the height", async () => {
    layout.content = 1200;
    const onOpenChange = vi.fn();
    render(<Example onOpenChange={onOpenChange} />);
    const sheet = await sheetOf();
    await waitFor(() => expect(heightOf(sheet)).toBe("600px"));
    const content = within(sheet).getByRole("button", { name: "Anwenden" });
    const base = { pointerId: 2, pointerType: "touch", button: 0, isPrimary: true };
    fireEvent.pointerDown(content, { ...base, clientY: 600 });
    fireEvent.pointerMove(content, { ...base, clientY: 300 });
    fireEvent.pointerMove(content, { ...base, clientY: 100 });
    fireEvent.pointerUp(content, { ...base, clientY: 100 });
    expect(heightOf(sheet)).toBe("600px");
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(sheet.getAttribute("data-sheet-height")).toBe("two");
  });

  it("US-QS-15 a sheet at its fitting height closes when its handle is dragged far down", async () => {
    const onOpenChange = vi.fn();
    render(<Example onOpenChange={onOpenChange} />);
    const sheet = await sheetOf();
    await waitFor(() => expect(sheet.getAttribute("data-sheet-height")).toBe("fit"));
    const handle = sheet.querySelector<HTMLElement>("[data-sheet-handle]") as HTMLElement;
    const base = { pointerId: 3, pointerType: "touch", button: 0, isPrimary: true };
    fireEvent.pointerDown(handle, { ...base, clientY: 400 });
    fireEvent.pointerMove(handle, { ...base, clientY: 700 });
    fireEvent.pointerUp(handle, { ...base, clientY: 700 });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});

/** One finger on `target`: a touch event with the finger at (`x`, `y`). Returns the event, to see whether it was claimed. */
function touch(target: Element, type: "touchstart" | "touchmove" | "touchend", y: number, x = 180) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, "touches", {
    value: type === "touchend" ? [] : [{ clientX: x, clientY: y, identifier: 1 }],
  });
  target.dispatchEvent(event);
  return event;
}

/** A swipe on the content: the finger goes down at `from`, moves through `to` and lets go. */
function swipeOn(target: Element, from: number, ...to: number[]) {
  touch(target, "touchstart", from);
  const moves = to.map((y) => touch(target, "touchmove", y));
  touch(target, "touchend", to[to.length - 1] ?? from);
  return moves;
}

describe("US-QS-15 · a swipe down on the content at its top drags the sheet, as iOS and Maps do", () => {
  const content = (sheet: HTMLElement) => within(sheet).getByRole("button", { name: "Anwenden" });
  const region = (sheet: HTMLElement) =>
    sheet.querySelector<HTMLElement>("[data-sheet-body]") as HTMLElement;

  it("US-QS-15 a swipe down at the top of the content far past the opening height closes the sheet, and the browser does not scroll under it", async () => {
    layout.content = 1200;
    const onOpenChange = vi.fn();
    render(<Example onOpenChange={onOpenChange} />);
    const sheet = await sheetOf();
    await waitFor(() => expect(heightOf(sheet)).toBe("600px"));
    const moves = swipeOn(content(sheet), 300, 400, 600);
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(moves.every((event) => event.defaultPrevented)).toBe(true);
  });

  it("US-QS-15 a swipe down at the top of the content at full height snaps to the nearer height, the opening height here", async () => {
    layout.content = 1200;
    render(<Example />);
    const sheet = await sheetOf();
    await waitFor(() => expect(heightOf(sheet)).toBe("600px"));
    tap();
    expect(heightOf(sheet)).toBe("800px");
    swipeOn(content(sheet), 100, 200, 300);
    await waitFor(() => expect(heightOf(sheet)).toBe("600px"));
    expect(live()).toBe("Filter, Teilhöhe");
  });

  it("US-QS-15 a short swipe down at the top of the content keeps the sheet open at its opening height", async () => {
    layout.content = 1200;
    const onOpenChange = vi.fn();
    render(<Example onOpenChange={onOpenChange} />);
    const sheet = await sheetOf();
    await waitFor(() => expect(heightOf(sheet)).toBe("600px"));
    swipeOn(content(sheet), 300, 330);
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(heightOf(sheet)).toBe("600px");
  });

  it("US-QS-15 when the content is not at its top, a swipe down scrolls it and the sheet does not move", async () => {
    layout.content = 1200;
    const onOpenChange = vi.fn();
    render(<Example onOpenChange={onOpenChange} />);
    const sheet = await sheetOf();
    await waitFor(() => expect(heightOf(sheet)).toBe("600px"));
    region(sheet).scrollTop = 120;
    const moves = swipeOn(content(sheet), 300, 400, 700);
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(heightOf(sheet)).toBe("600px");
    expect(moves.some((event) => event.defaultPrevented)).toBe(false);
  });

  it("US-QS-15 a sideways swipe and a touch of two fingers at the top of the content scroll as they did, and a swipe up at full height scrolls", async () => {
    layout.content = 1200;
    const onOpenChange = vi.fn();
    render(<Example onOpenChange={onOpenChange} />);
    const sheet = await sheetOf();
    await waitFor(() => expect(heightOf(sheet)).toBe("600px"));
    touch(content(sheet), "touchstart", 300, 100);
    const side = touch(content(sheet), "touchmove", 340, 300);
    touch(content(sheet), "touchend", 340, 300);
    expect(side.defaultPrevented).toBe(false);
    expect(heightOf(sheet)).toBe("600px");
    expect(onOpenChange).not.toHaveBeenCalled();
    const two = new Event("touchstart", { bubbles: true });
    Object.defineProperty(two, "touches", { value: [{ clientY: 1 }, { clientY: 2 }] });
    content(sheet).dispatchEvent(two);
    const after = touch(content(sheet), "touchmove", 900);
    expect(after.defaultPrevented).toBe(false);
    tap();
    expect(heightOf(sheet)).toBe("800px");
    const up = swipeOn(content(sheet), 500, 400, 200);
    expect(up.some((event) => event.defaultPrevented)).toBe(false);
    expect(heightOf(sheet)).toBe("800px");
  });
});

describe("US-QS-32 · SG-SHEET-02 scrolling the content up at the opening height first grows the sheet to full height", () => {
  const content = (sheet: HTMLElement) => within(sheet).getByRole("button", { name: "Anwenden" });

  it("US-QS-32 a swipe up on the content at the opening height grows the sheet to full height, says so, and the content does not scroll under that swipe", async () => {
    layout.content = 1200;
    render(<Example />);
    const sheet = await sheetOf();
    await waitFor(() => expect(heightOf(sheet)).toBe("600px"));
    const moves = swipeOn(content(sheet), 500, 400, 300, 200);
    await waitFor(() => expect(heightOf(sheet)).toBe("800px"));
    expect(live()).toBe("Filter, Vollbild");
    expect(moves.every((event) => event.defaultPrevented)).toBe(true);
    expect(handleOf().getAttribute("aria-valuetext")).toBe("Filter, Vollbild");
  });

  it("US-QS-32 once the sheet is at full height the next swipe up scrolls the content and the height stays", async () => {
    layout.content = 1200;
    render(<Example />);
    const sheet = await sheetOf();
    await waitFor(() => expect(heightOf(sheet)).toBe("600px"));
    swipeOn(content(sheet), 500, 300);
    await waitFor(() => expect(heightOf(sheet)).toBe("800px"));
    const again = swipeOn(content(sheet), 500, 400, 200);
    expect(again.some((event) => event.defaultPrevented)).toBe(false);
    expect(heightOf(sheet)).toBe("800px");
  });

  it("US-QS-32 a swipe up that stays within the slop of a tap grows nothing", async () => {
    layout.content = 1200;
    render(<Example />);
    const sheet = await sheetOf();
    await waitFor(() => expect(heightOf(sheet)).toBe("600px"));
    swipeOn(content(sheet), 500, 496);
    expect(heightOf(sheet)).toBe("600px");
  });

  it("US-QS-32 the first turn of the wheel down at the opening height grows the sheet; the next turns scroll", async () => {
    layout.content = 1200;
    render(<Example />);
    const sheet = await sheetOf();
    await waitFor(() => expect(heightOf(sheet)).toBe("600px"));
    const first = new WheelEvent("wheel", { deltaY: 60, bubbles: true, cancelable: true });
    content(sheet).dispatchEvent(first);
    await waitFor(() => expect(heightOf(sheet)).toBe("800px"));
    expect(first.defaultPrevented).toBe(true);
    const second = new WheelEvent("wheel", { deltaY: 60, bubbles: true, cancelable: true });
    content(sheet).dispatchEvent(second);
    expect(second.defaultPrevented).toBe(false);
    const up = new WheelEvent("wheel", { deltaY: -60, bubbles: true, cancelable: true });
    content(sheet).dispatchEvent(up);
    expect(up.defaultPrevented).toBe(false);
    expect(heightOf(sheet)).toBe("800px");
  });

  it("US-QS-32 a turn of the wheel at the moment the sheet stands at full height already scrolls the content", async () => {
    layout.content = 1200;
    render(<Example />);
    const sheet = await sheetOf();
    await waitFor(() => expect(heightOf(sheet)).toBe("600px"));
    const next = new WheelEvent("wheel", { deltaY: 60, bubbles: true, cancelable: true });
    // The observer runs right after the commit that sets the height, before any later task of React.
    const grown = new Promise<void>((resolve) => {
      const observer = new MutationObserver(() => {
        if (heightOf(sheet) !== "800px") return;
        observer.disconnect();
        content(sheet).dispatchEvent(next);
        resolve();
      });
      observer.observe(document.body, { attributes: true, subtree: true });
    });
    content(sheet).dispatchEvent(
      new WheelEvent("wheel", { deltaY: 60, bubbles: true, cancelable: true }),
    );
    await grown;
    expect(next.defaultPrevented).toBe(false);
  });

  it("US-QS-32 the turns of one flick before the sheet has grown take the wheel from the content, and grow nothing a second time", async () => {
    layout.content = 1200;
    render(<Example />);
    const sheet = await sheetOf();
    await waitFor(() => expect(heightOf(sheet)).toBe("600px"));
    const turns = [60, 60, 60].map(
      () => new WheelEvent("wheel", { deltaY: 60, bubbles: true, cancelable: true }),
    );
    for (const turn of turns) content(sheet).dispatchEvent(turn);
    expect(turns.map((turn) => turn.defaultPrevented)).toEqual([true, true, true]);
    await waitFor(() => expect(heightOf(sheet)).toBe("800px"));
    expect(live()).toBe("Filter, Vollbild");
  });

  it("US-QS-32 a scroll region inside the content that can still scroll down takes the wheel: the sheet does not grow and the turn is not blocked", async () => {
    layout.content = 1200;
    render(
      <AnnouncerProvider>
        <Sheet open onOpenChange={() => undefined}>
          <SheetContent title="Filter">
            <div data-testid="nested" style={{ overflowY: "auto" }}>
              <p>Lange Liste</p>
            </div>
          </SheetContent>
        </Sheet>
      </AnnouncerProvider>,
    );
    const sheet = await sheetOf();
    await waitFor(() => expect(heightOf(sheet)).toBe("600px"));
    const nested = screen.getByTestId("nested");
    Object.defineProperty(nested, "scrollHeight", { configurable: true, value: 500 });
    Object.defineProperty(nested, "clientHeight", { configurable: true, value: 100 });
    const turn = new WheelEvent("wheel", { deltaY: 60, bubbles: true, cancelable: true });
    nested.dispatchEvent(turn);
    expect(turn.defaultPrevented).toBe(false);
    expect(heightOf(sheet)).toBe("600px");
    // At the end of the nested region the next turn is the sheet's again.
    nested.scrollTop = 400;
    const last = new WheelEvent("wheel", { deltaY: 60, bubbles: true, cancelable: true });
    nested.dispatchEvent(last);
    expect(last.defaultPrevented).toBe(true);
    await waitFor(() => expect(heightOf(sheet)).toBe("800px"));
  });

  it("US-QS-32 a sheet with one height has nothing to grow: its content scrolls at once", async () => {
    render(<Example />);
    const sheet = await sheetOf();
    await waitFor(() => expect(sheet.getAttribute("data-sheet-height")).toBe("fit"));
    const moves = swipeOn(content(sheet), 500, 400, 200);
    expect(moves.some((event) => event.defaultPrevented)).toBe(false);
    const wheel = new WheelEvent("wheel", { deltaY: 60, bubbles: true, cancelable: true });
    content(sheet).dispatchEvent(wheel);
    expect(wheel.defaultPrevented).toBe(false);
  });
});

describe("US-QS-15 · Escape and Schließen still close a sheet at its opening height", () => {
  it("US-QS-15 Escape closes the sheet at its opening height", async () => {
    layout.content = 1200;
    const onOpenChange = vi.fn();
    render(<Example onOpenChange={onOpenChange} />);
    const sheet = await sheetOf();
    await waitFor(() => expect(heightOf(sheet)).toBe("600px"));
    await userEvent.keyboard("{Escape}");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("US-QS-15 'Schließen' closes the sheet at its opening height", async () => {
    layout.content = 1200;
    const onOpenChange = vi.fn();
    render(<Example onOpenChange={onOpenChange} />);
    const sheet = await sheetOf();
    await waitFor(() => expect(heightOf(sheet)).toBe("600px"));
    await userEvent.click(within(sheet).getByRole("button", { name: "Schließen" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});

describe("US-QS-15 · prefers-reduced-motion: a change of height snaps", () => {
  it("US-QS-15 with prefers-reduced-motion: reduce the sheet marks its height changes as snapping", async () => {
    reduced = true;
    layout.content = 1200;
    render(<Example />);
    const sheet = await sheetOf();
    await waitFor(() => expect(sheet.getAttribute("data-sheet-height")).toBe("two"));
    expect(sheet.getAttribute("data-sheet-motion")).toBe("snap");
  });

  it("US-QS-15 without it the sheet slides between its heights", async () => {
    layout.content = 1200;
    render(<Example />);
    const sheet = await sheetOf();
    await waitFor(() => expect(sheet.getAttribute("data-sheet-height")).toBe("two"));
    expect(sheet.getAttribute("data-sheet-motion")).toBe("slide");
  });
});

describe("US-QS-15 · a sheet that opens again starts at its own height", () => {
  it("US-QS-15 a sheet that was at full height opens at its opening height the next time", async () => {
    layout.content = 1200;
    function Again() {
      const [open, setOpen] = useState(true);
      return (
        <AnnouncerProvider>
          <button onClick={() => setOpen(!open)}>Wechseln</button>
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetContent title="Filter">
              <button>Anwenden</button>
            </SheetContent>
          </Sheet>
        </AnnouncerProvider>
      );
    }
    render(<Again />);
    const first = await sheetOf();
    await waitFor(() => expect(heightOf(first)).toBe("600px"));
    tap();
    expect(heightOf(first)).toBe("800px");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await userEvent.click(screen.getByRole("button", { name: "Wechseln" }));
    const again = await sheetOf();
    await waitFor(() => expect(heightOf(again)).toBe("600px"));
  });
});

describe("US-QS-15 · SG-SHEET-02 the opening height never ends inside a control", () => {
  const box = (top: number, bottom: number) => `${top} ${bottom}`;

  function Long() {
    return (
      <AnnouncerProvider>
        <Sheet open onOpenChange={() => undefined}>
          <SheetContent title="Filter">
            <button data-box={box(400, 444)}>Erste</button>
            <button data-box={box(480, 540)}>Zweite</button>
          </SheetContent>
        </Sheet>
      </AnnouncerProvider>
    );
  }

  // The region of 510 px at 600 px of sheet would cut "Zweite": the sheet opens 30 px lower, at 570 px.
  it("US-QS-15 a control that the edge of 3/4 would cut is pushed out of view: the sheet opens lower", async () => {
    layout.content = 1200;
    render(<Long />);
    const sheet = await sheetOf();
    await waitFor(() => expect(heightOf(sheet)).toBe("570px"));
    expect(handleOf().getAttribute("aria-valuenow")).toBe("71");
    tap();
    expect(heightOf(sheet)).toBe("800px");
    tap();
    expect(heightOf(sheet)).toBe("570px");
  });

  // The fields of a closed "Mehr Angaben" have boxes in a browser, but `checkVisibility` says they are not shown.
  it("US-QS-15 a control the browser does not show, such as a field of a closed disclosure, does not move the edge", async () => {
    layout.content = 1200;
    const hidden = (el: HTMLButtonElement | null) => {
      if (el)
        Object.defineProperty(el, "checkVisibility", { configurable: true, value: () => false });
    };
    render(
      <AnnouncerProvider>
        <Sheet open onOpenChange={() => undefined}>
          <SheetContent title="Filter">
            <button data-box={box(400, 444)}>Erste</button>
            <button data-box={box(480, 540)} ref={hidden}>
              Verborgen
            </button>
          </SheetContent>
        </Sheet>
      </AnnouncerProvider>,
    );
    const sheet = await sheetOf();
    await waitFor(() => expect(sheet.getAttribute("data-sheet-height")).toBe("two"));
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(heightOf(sheet)).toBe("600px");
  });

  it("US-QS-15 the opening height follows a content that changes while nobody has touched it", async () => {
    layout.content = 1200;
    render(<Long />);
    const sheet = await sheetOf();
    await waitFor(() => expect(heightOf(sheet)).toBe("570px"));
    screen.getByRole("button", { name: "Zweite" }).setAttribute("data-box", box(460, 540));
    await waitFor(() => expect(heightOf(sheet)).toBe("550px"));
  });

  it("US-QS-15 once the keeper has touched the content, the sheet keeps its opening height while the content changes", async () => {
    layout.content = 1200;
    render(<Long />);
    const sheet = await sheetOf();
    await waitFor(() => expect(heightOf(sheet)).toBe("570px"));
    const second = screen.getByRole("button", { name: "Zweite" });
    fireEvent.pointerDown(second, { pointerId: 4, pointerType: "touch", button: 0 });
    second.setAttribute("data-box", box(460, 540));
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(heightOf(sheet)).toBe("570px");
  });
});
