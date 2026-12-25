// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { LightLocation } from "@pflanzendex/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocateControl } from "./locate-control";
import { hasErrorMark } from "@/shared/testing/refusal-mark";

// US-PHA-03 (SG-TYPE-05): the location select clips a long name, so the name is told in full beside it; when the field grows
// wide enough again the line goes. jsdom lays nothing out, so the field and text widths are given here, and the resize is a
// call of the observer the page creates for its field.
const LONG = "Regal im Wintergarten neben der Südfenster-Tür";
const location: LightLocation = { id: "s1", name: LONG, lightZoneId: null, kind: "indoor" };

let fieldWidth = 120;
const textWidth = 400;
const observer = { fire: (): void => undefined, observe: vi.fn(), disconnect: vi.fn() };

class FakeResizeObserver {
  constructor(callback: () => void) {
    observer.fire = callback;
  }
  observe = observer.observe;
  disconnect = observer.disconnect;
}

function renderControl() {
  return render(
    <LocateControl
      specimenName="Bogenhanf"
      locations={[location]}
      busy={false}
      onLocate={() => undefined}
      onCreateLocation={() => undefined}
    />,
  );
}

/** The full name beside the select: the option holds the name too, so only the text outside an option counts. */
const told = () => screen.queryAllByText(LONG).filter((el) => el.closest("option") === null);

beforeEach(() => {
  fieldWidth = 120;
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
    () => ({ width: textWidth }) as DOMRect,
  );
  Object.defineProperty(HTMLElement.prototype, "clientWidth", {
    configurable: true,
    get: () => fieldWidth,
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth;
});

describe("US-PHA-03 the chosen location is told in full where the select clips it", () => {
  it("US-PHA-03 a name the select clips is told in full beside it, the line goes when the field is wide enough again, and the observer is let go on leave (SG-TYPE-05)", () => {
    const { unmount } = renderControl();
    expect(observer.observe).toHaveBeenCalledWith(expect.any(HTMLSelectElement));
    expect(told()).toHaveLength(1);
    act(() => {
      fieldWidth = 600;
      observer.fire();
    });
    expect(told()).toHaveLength(0);
    unmount();
    expect(observer.disconnect).toHaveBeenCalledOnce();
  });

  it("US-PHA-03 a name that fits the select is not told a second time", () => {
    fieldWidth = 600;
    renderControl();
    expect(told()).toHaveLength(0);
    expect(screen.getByRole("combobox")).toBeTruthy();
  });
});

describe("US-QS-32 · SG-STATE-03 a refused 'Standort setzen'", () => {
  it("US-QS-32 · SG-STATE-03 shows under the button as the error notice with its mark", async () => {
    render(
      <LocateControl
        specimenName="Bogenhanf"
        locations={[location]}
        busy={false}
        onLocate={() => Promise.resolve({ code: "location.not_found", text: "raw" })}
        onCreateLocation={() => undefined}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Bogenhanf/ }));
    expect(hasErrorMark(await screen.findByRole("alert"))).toBe(true);
  });
});
