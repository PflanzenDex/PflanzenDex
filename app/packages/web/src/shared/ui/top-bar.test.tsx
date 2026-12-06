// @vitest-environment jsdom
import { createPortal } from "react-dom";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useBarSlots } from "./form-bar.host";
import { TopBar } from "./top-bar";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(Range.prototype, "getClientRects");
});

function Example(props: { readOnlyTitle?: boolean; register?: boolean }) {
  const bar = useBarSlots();
  return (
    <TopBar
      bar={{ refs: bar.refs, active: props.register === true }}
      readOnlyTitle={props.readOnlyTitle === true}
      title={<h2 tabIndex={-1}>Messen</h2>}
      exit={<button type="button">Schließen</button>}
    />
  );
}

const position = (a: Element, b: Element) => a.compareDocumentPosition(b);

describe("US-QS-32 · SG-SHEET-04 the top bar of a sheet, a dialog and a pane", () => {
  it("US-QS-32 · SG-SHEET-04 the close control, the title and the place of the confirming action stand in the order of the picture, in one bar", () => {
    render(<Example />);
    const bar = document.querySelector("[data-top-bar]") as HTMLElement;
    const close = screen.getByRole("button", { name: "Schließen" });
    const title = screen.getByRole("heading", { name: "Messen" });
    const trailing = bar.querySelector("[data-top-bar-trailing]") as HTMLElement;
    expect(close.closest("[data-top-bar-leading]")).not.toBeNull();
    expect(bar.contains(close) && bar.contains(title) && bar.contains(trailing)).toBe(true);
    expect(position(close, title) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    expect(position(title, trailing) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    // The place of the status line follows the bar, and an empty one takes no room.
    const status = bar.parentElement?.querySelector("[data-top-bar-status]") as HTMLElement;
    expect(bar.nextElementSibling).toBe(status);
    expect(status.className.split(/\s+/)).toContain("empty:hidden");
  });

  it("US-QS-32 · SG-SHEET-04 while a form has bar actions its Abbrechen takes the place of the close control", () => {
    render(<Example register />);
    expect(screen.queryByRole("button", { name: "Schließen" })).toBeNull();
  });

  it("US-QS-32 · SG-FORM-02 a title that is read to assistive technology only takes no room in the bar", () => {
    render(<Example readOnlyTitle />);
    expect(screen.getByRole("heading", { name: "Messen" }).className.split(/\s+/)).toContain(
      "sr-only",
    );
  });
});

describe("US-QS-32 · SG-SHEET-04 the title stands between the controls while it fits there, else in a row of its own", () => {
  /** A ResizeObserver that the test calls by hand, and the width of the title and of its cell. */
  function layoutOf(widths: { scroll: number; client: number }) {
    const observers: (() => void)[] = [];
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: () => void) {
          observers.push(callback);
        }
        observe() {}
        disconnect() {}
      },
    );
    vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockImplementation(() => widths.scroll);
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(() => widths.client);
    return observers;
  }
  const bar = () => document.querySelector("[data-top-bar]") as HTMLElement;

  it("US-QS-32 a title that fits between the controls stays there", () => {
    layoutOf({ scroll: 80, client: 120 });
    render(<Example />);
    expect(bar().dataset.title).toBe("between");
  });

  it("US-QS-32 at 200 % text and 360 px a title that does not fit between the controls takes a row of its own under them, and comes back when there is room", () => {
    const widths = { scroll: 200, client: 120 };
    const observers = layoutOf(widths);
    render(<Example />);
    expect(bar().dataset.title).toBe("below");
    // The bar measures again when it changes size: a wider window puts the title between the controls again.
    widths.scroll = 100;
    act(() => observers.forEach((callback) => callback()));
    expect(bar().dataset.title).toBe("between");
  });

  it("US-QS-32 a change of the title text measures again, although the cell keeps its size (the title overflows it by a word)", async () => {
    const widths = { scroll: 100, client: 120 };
    layoutOf(widths);
    function Titled(props: { text: string }) {
      const slots = useBarSlots();
      return (
        <TopBar
          bar={{ refs: slots.refs, active: false }}
          title={<h2 tabIndex={-1}>{props.text}</h2>}
          exit={<button type="button">Schließen</button>}
        />
      );
    }
    const { rerender } = render(<Titled text="Messen" />);
    expect(bar().dataset.title).toBe("between");
    widths.scroll = 200;
    rerender(<Titled text="Kennzeichen ändern und danach sichern" />);
    await act(async () => undefined);
    expect(bar().dataset.title).toBe("below");
  });

  it("US-QS-32 a title that only assistive technology reads takes no room: its clipped box is no overflow and the bar stays between", () => {
    layoutOf({ scroll: 200, client: 1 });
    render(<Example readOnlyTitle />);
    expect(bar().dataset.title).toBe("between");
  });

  it("US-QS-32 a pixel of rounding is no overflow", () => {
    layoutOf({ scroll: 121, client: 120 });
    render(<Example />);
    expect(bar().dataset.title).toBe("between");
  });
});

describe("US-QS-32 · SG-SHAPE-02 · issue 1889 M3 a title that squeezes a control of the bar moves below, so the confirming action stays on one line", () => {
  /** A bar whose confirming action sits in the trailing cell, as a form draws it there. */
  function WithAction(props: { action: string }) {
    const bar = useBarSlots();
    return (
      <>
        <TopBar
          bar={{ refs: bar.refs, active: true }}
          title={<h2 tabIndex={-1}>Notizen</h2>}
          exit={<button type="button">Schließen</button>}
        />
        {bar.slots
          ? createPortal(<button type="button">{props.action}</button>, bar.slots.trailing)
          : null}
      </>
    );
  }
  const bar = () => document.querySelector("[data-top-bar]") as HTMLElement;

  /** A ResizeObserver that the test calls by hand. */
  function observersOf() {
    const callbacks: (() => void)[] = [];
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: () => void) {
          callbacks.push(callback);
        }
        observe() {}
        disconnect() {}
      },
    );
    return callbacks;
  }

  /** jsdom has no layout: the lines of a text are as many as the test says. */
  function linesOf(text: string, count: number) {
    Object.defineProperty(Range.prototype, "getClientRects", {
      configurable: true,
      value(this: Range) {
        const rects = this.toString() === text ? count : 1;
        return Array.from({ length: rects }, () => ({}));
      },
    });
  }

  it("US-QS-32 the title fits its cell, but the confirming action wraps to two lines in its column: the title takes a row of its own", async () => {
    const observers = observersOf();
    vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(80);
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(120);
    linesOf("Notiz sichern", 2);
    render(<WithAction action="Notiz sichern" />);
    await act(async () => undefined);
    // The button has come into the trailing cell, which changes size: the bar measures again.
    act(() => observers.forEach((callback) => callback()));
    expect(screen.getByRole("button", { name: "Notiz sichern" })).toBeTruthy();
    expect(bar().dataset.title).toBe("below");
  });

  it("US-QS-32 an action on one line leaves the title between the controls", async () => {
    const observers = observersOf();
    vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(80);
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(120);
    linesOf("Notiz sichern", 1);
    render(<WithAction action="Notiz sichern" />);
    await act(async () => undefined);
    // The button has come into the trailing cell, which changes size: the bar measures again.
    act(() => observers.forEach((callback) => callback()));
    expect(bar().dataset.title).toBe("between");
  });
});
