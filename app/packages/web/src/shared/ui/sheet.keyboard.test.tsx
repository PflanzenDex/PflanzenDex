// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Sheet, SheetContent } from "./sheet";
import { heightOf, layout, stubBoxes, stubSheetLayout } from "./sheet.test-helpers";

// US-QS-32, FX-36 (issues 3032 and 3033), SG-FORM-02: a sheet with a field in it, while the keyboard of a phone opens and closes.
// An Android phone (`interactive-widget=resizes-content`) shrinks the window and the visual viewport together; the test does the
// same. jsdom has no layout: `stubSheetLayout` gives the sheet the sizes of `layout`, and a window of 800 px (the opening
// height of a long sheet is 600 px, 3/4).

/** The visual viewport of a phone: a target with a height that the test sets, as the keyboard does. */
function mockViewport() {
  const viewport = Object.assign(new EventTarget(), {
    height: 800,
    width: 360,
    offsetTop: 0,
    offsetLeft: 0,
    scale: 1,
  });
  Object.defineProperty(window, "visualViewport", { configurable: true, value: viewport });
  return {
    /** The window is `height` px high: the keyboard opens (a lower value) or closes (the full one). */
    resize(height: number) {
      Object.defineProperty(window, "innerHeight", { configurable: true, value: height });
      Object.assign(viewport, { height });
      act(() => {
        window.dispatchEvent(new Event("resize"));
        viewport.dispatchEvent(new Event("resize"));
      });
    },
  };
}

/** A ResizeObserver that the test fires by hand, as the browser does while the height of the sheet slides. */
const observers: { callback: () => void; observed: Element[]; disconnected: boolean }[] = [];
class FakeResizeObserver {
  private readonly entry: (typeof observers)[number];
  constructor(callback: () => void) {
    this.entry = { callback, observed: [], disconnected: false };
    observers.push(this.entry);
  }
  observe(element: Element) {
    this.entry.observed.push(element);
  }
  unobserve() {}
  disconnect() {
    this.entry.disconnected = true;
  }
}
/** The body of the sheet changes size, as it does for each frame of the slide to the new height. */
const slide = (body: Element) =>
  act(() =>
    observers
      .filter((o) => !o.disconnected && o.observed.includes(body))
      .forEach((o) => o.callback()),
  );

const scrollIntoView = vi.fn();

beforeEach(() => {
  window.matchMedia = ((query: string) => ({
    matches: false,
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
  observers.length = 0;
  scrollIntoView.mockClear();
  Object.defineProperty(Element.prototype, "scrollIntoView", {
    configurable: true,
    value: scrollIntoView,
  });
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  Reflect.deleteProperty(window, "visualViewport");
  Reflect.deleteProperty(Element.prototype, "scrollIntoView");
});

function Form() {
  return (
    <Sheet open onOpenChange={() => undefined}>
      <SheetContent title="Profil">
        <label>
          Name
          <input />
        </label>
        <button>Anwenden</button>
      </SheetContent>
    </Sheet>
  );
}

const sheetOf = () => screen.findByRole("dialog", { name: "Profil" });

describe("US-QS-32 · FX-36 (issue 3032) a sheet keeps its own height while the keyboard opens and closes", () => {
  it("US-QS-32 · FX-36 the height of the sheet comes from its own variables only: nothing writes a height onto it that outlives the keyboard", async () => {
    const phone = mockViewport();
    layout.content = 1200;
    render(<Form />);
    const sheet = await sheetOf();
    await waitFor(() => expect(heightOf(sheet)).toBe("600px"));
    await userEvent.click(screen.getByLabelText("Name"));
    phone.resize(480);
    await waitFor(() => expect(heightOf(sheet)).toBe("360px"));
    phone.resize(800);
    await waitFor(() => expect(heightOf(sheet)).toBe("600px"));
    // Vaul writes a `height` for the field that has the focus; it beats the classes of the sheet and would outlive the keyboard.
    await waitFor(() => expect(sheet.style.height).toBe(""));
  });

  it("US-QS-32 · FX-36 a pin that fits the lower window stays while the field has the focus: the frame of a screen that resizes the window is the one it had", async () => {
    const phone = mockViewport();
    layout.content = 1200;
    render(<Form />);
    const sheet = await sheetOf();
    await waitFor(() => expect(heightOf(sheet)).toBe("600px"));
    await userEvent.click(screen.getByLabelText("Name"));
    phone.resize(640);
    await waitFor(() => expect(heightOf(sheet)).toBe("480px"));
    // The pin of Vaul is 600 px, and 600 px fit a window of 640 px: the sheet is not made lower than the room it has
    // (a sheet shows its action in the body, below the opening height of the lower window).
    await act(async () => {});
    expect(sheet.style.height).toBe("600px");
    phone.resize(800);
    await waitFor(() => expect(sheet.style.height).toBe(""));
  });

  it("US-QS-32 · FX-36 a pin that is higher than the window is taken back at once", async () => {
    const phone = mockViewport();
    layout.content = 1200;
    render(<Form />);
    const sheet = await sheetOf();
    await waitFor(() => expect(heightOf(sheet)).toBe("600px"));
    await userEvent.click(screen.getByLabelText("Name"));
    phone.resize(480);
    // A sheet of full height under a keyboard that shrinks the window: Vaul keeps its old height (780 px in a window of 468 px).
    act(() => {
      sheet.style.height = "700px";
    });
    await waitFor(() => expect(sheet.style.height).toBe(""));
    expect(heightOf(sheet)).toBe("360px");
  });

  it("US-QS-32 · FX-36 a pin that Vaul writes while the window is as high as it has been is taken back: no keyboard is open", async () => {
    mockViewport();
    layout.content = 1200;
    render(<Form />);
    const sheet = await sheetOf();
    await waitFor(() => expect(heightOf(sheet)).toBe("600px"));
    act(() => {
      sheet.style.height = "256px";
    });
    await waitFor(() => expect(sheet.style.height).toBe(""));
  });

  it("US-QS-32 · FX-36 a sheet as high as its content has no inline height after the keyboard closed", async () => {
    const phone = mockViewport();
    render(<Form />);
    const sheet = await sheetOf();
    await waitFor(() => expect(heightOf(sheet)).toBe("auto"));
    await userEvent.click(screen.getByLabelText("Name"));
    phone.resize(480);
    phone.resize(800);
    await waitFor(() => expect(heightOf(sheet)).toBe("auto"));
    expect(sheet.style.height).toBe("");
  });
});

describe("US-QS-32 · SG-FORM-02 · FX-36 (issue 3033) the focused field stays in view above the keyboard", () => {
  it("US-QS-32 · SG-FORM-02 the sheet gets lower, and the field that has the focus is scrolled clear of the lower edge again", async () => {
    const phone = mockViewport();
    layout.content = 1200;
    render(<Form />);
    const sheet = await sheetOf();
    await waitFor(() => expect(heightOf(sheet)).toBe("600px"));
    const field = screen.getByLabelText("Name");
    await userEvent.click(field);
    scrollIntoView.mockClear();
    phone.resize(480);
    await waitFor(() => expect(heightOf(sheet)).toBe("360px"));
    expect(scrollIntoView.mock.contexts).toContain(field);
    expect(scrollIntoView).toHaveBeenLastCalledWith({ block: "nearest", behavior: "instant" });
    // The body slides to its new height: each frame of it takes the field in view again.
    scrollIntoView.mockClear();
    slide(sheet.querySelector("[data-sheet-body]") as Element);
    expect(scrollIntoView.mock.contexts).toContain(field);
  });

  it("US-QS-32 · SG-FORM-02 a button that has the focus is left where it is: only a field is brought into view", async () => {
    const phone = mockViewport();
    layout.content = 1200;
    render(<Form />);
    await sheetOf();
    await userEvent.click(screen.getByRole("button", { name: "Anwenden" }));
    scrollIntoView.mockClear();
    phone.resize(480);
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it("US-QS-32 · SG-FORM-02 a body that changes size without a change of the window leaves the scroll of the keeper alone", async () => {
    const phone = mockViewport();
    layout.content = 1200;
    render(<Form />);
    const sheet = await sheetOf();
    await userEvent.click(screen.getByLabelText("Name"));
    scrollIntoView.mockClear();
    slide(sheet.querySelector("[data-sheet-body]") as Element);
    expect(scrollIntoView).not.toHaveBeenCalled();
    // The window itself did not change either: a second event with the same height asks for nothing.
    phone.resize(800);
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it("US-QS-32 · SG-FORM-02 once the sheet has its new height the field is not taken in view any more", async () => {
    const phone = mockViewport();
    layout.content = 1200;
    render(<Form />);
    const sheet = await sheetOf();
    await userEvent.click(screen.getByLabelText("Name"));
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    phone.resize(480);
    const body = sheet.querySelector("[data-sheet-body]") as Element;
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    scrollIntoView.mockClear();
    slide(body);
    expect(scrollIntoView).not.toHaveBeenCalled();
  });
});
