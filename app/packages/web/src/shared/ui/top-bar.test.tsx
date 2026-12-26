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

  it("US-QS-30 · SG-SHAPE-07 · issue 3272 a line under the bar stands 8 px from its buttons; an empty line takes no room", () => {
    render(<Example />);
    const status = document.querySelector("[data-top-bar-status]") as HTMLElement;
    expect(status.className.split(/\s+/)).toContain("[&>:not(:empty)]:mt-2");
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

/** A bar whose confirming action sits in the trailing cell, as a form draws it there. */
function WithAction(props: { action: string }) {
  const slots = useBarSlots();
  return (
    <>
      <TopBar
        bar={{ refs: slots.refs, active: true }}
        title={<h2 tabIndex={-1}>Notizen</h2>}
        exit={<button type="button">Schließen</button>}
      />
      {slots.slots
        ? createPortal(<button type="button">{props.action}</button>, slots.slots.trailing)
        : null}
    </>
  );
}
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

describe("US-QS-32 · SG-SHAPE-02 · issue 1889 M3 a title that squeezes a control of the bar moves below, so the confirming action stays on one line", () => {
  const bar = () => document.querySelector("[data-top-bar]") as HTMLElement;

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

  it("US-QS-14 · DS-52 a confirming action that comes into the bar is measured before the next paint, with no change of size", async () => {
    observersOf();
    vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(80);
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(120);
    linesOf("Notiz sichern", 2);
    render(<WithAction action="Notiz sichern" />);
    // No ResizeObserver call: the title does not wait for the next frame to drop below.
    await act(async () => undefined);
    expect(bar().dataset.title).toBe("below");
  });
});

describe("US-QS-15 · SG-SHEET-04 · SG-SHAPE-02 · issue 3068 the title row below the bar: the controls do not share fixed halves", () => {
  const bar = () => document.querySelector("[data-top-bar]") as HTMLElement;
  const classesOf = (element: Element | null) =>
    (element?.getAttribute("class") ?? "").split(/\s+/);

  it("US-QS-15 the bar below is a grid of a leading cell as wide as its label and a trailing cell that takes the rest, not halves", () => {
    render(<WithAction action="Behandlung sichern" />);
    const classes = classesOf(bar());
    // "Behandlung sichern" is 160 px of a half at 360 px and wrapped to two lines (J0-01); the bar between is as it was.
    expect(classes).toContain("data-[title=below]:grid-cols-[auto_minmax(0,1fr)]");
    expect(classes).not.toContain("data-[title=below]:grid-cols-2");
    expect(classes).toContain("grid-cols-[1fr_minmax(0,auto)_1fr]");
  });

  it("US-QS-15 below, Abbrechen stands in the first column and the confirming action at the end of the second, one row", () => {
    render(<WithAction action="Behandlung sichern" />);
    const leading = classesOf(bar().querySelector("[data-top-bar-leading]"));
    const trailing = classesOf(bar().querySelector("[data-top-bar-trailing]"));
    expect(leading).toEqual(
      expect.arrayContaining(["col-start-1", "row-start-1", "justify-start"]),
    );
    expect(trailing).toEqual(
      expect.arrayContaining([
        "row-start-1",
        "justify-end",
        "group-data-[title=below]/top-bar:col-start-2",
      ]),
    );
  });

  it("US-QS-15 · SG-SHAPE-07 the title takes a row of its own under both columns, 8 px under the buttons", () => {
    render(<WithAction action="Behandlung sichern" />);
    expect(classesOf(bar())).toContain("data-[title=below]:gap-y-2");
    const title = classesOf(screen.getByRole("heading", { name: "Notizen" }));
    expect(title).toEqual(
      expect.arrayContaining([
        "group-data-[title=below]/top-bar:col-span-2",
        "group-data-[title=below]/top-bar:col-start-1",
        "group-data-[title=below]/top-bar:row-start-2",
      ]),
    );
  });

  it("US-QS-15 the fit always measures the bar in its between form, so the state below never feeds back and the bar does not flip", async () => {
    const observers = observersOf();
    vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(80);
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(120);
    const seen: (string | undefined)[] = [];
    Object.defineProperty(Range.prototype, "getClientRects", {
      configurable: true,
      value(this: Range) {
        seen.push(bar().dataset.title);
        return Array.from({ length: this.toString() === "Behandlung sichern" ? 2 : 1 }, () => ({}));
      },
    });
    render(<WithAction action="Behandlung sichern" />);
    await act(async () => undefined);
    for (let round = 0; round < 3; round += 1) {
      act(() => observers.forEach((callback) => callback()));
      expect(bar().dataset.title).toBe("below");
    }
    // Every reading of a line count happened in the between form; none in the below form.
    expect(seen.length).toBeGreaterThanOrEqual(3);
    expect(new Set(seen)).toEqual(new Set(["between"]));
  });
});
