// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SegmentedControl } from "../../segmented-control/segmented-control";
import { SectionSwipe } from "./section-swipe";

const OPTIONS = [
  { value: "a", label: "Eins" },
  { value: "b", label: "Zwei" },
  { value: "c", label: "Drei" },
] as const;
type Value = (typeof OPTIONS)[number]["value"];

function Sections({ switched = true }: { switched?: boolean }) {
  const [view, setView] = useState<Value>("a");
  return (
    <>
      <h1>Titel</h1>
      {switched ? (
        <SegmentedControl label="Ansicht" options={OPTIONS} value={view} onChange={setView} />
      ) : null}
      <SectionSwipe>
        <p>Inhalt {view}</p>
      </SectionSwipe>
    </>
  );
}

const main = () => screen.getByRole("main");
const segment = (name: string) => screen.getByRole("button", { name });
const chosen = () =>
  OPTIONS.map((o) => o.label).find((l) => segment(l).getAttribute("aria-pressed") === "true");

const finger = { pointerId: 1, pointerType: "touch", isPrimary: true, clientY: 300 };
function swipe(target: Element, side: "left" | "right" = "left", clientY = 300) {
  const [from, to] = side === "left" ? [500, 200] : [200, 500];
  fireEvent.pointerDown(target, { ...finger, clientY, clientX: from });
  fireEvent.pointerUp(target, { ...finger, clientY, clientX: to });
}

const zoom = (scale: number) =>
  Object.defineProperty(window, "visualViewport", {
    configurable: true,
    value: { scale, addEventListener: () => undefined, removeEventListener: () => undefined },
  });

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(window, "visualViewport");
});

describe("US-QS-34 the sideways swipe under a section switch", () => {
  it("US-QS-34 · SG-TOUCH-07 a swipe on the free space below the content chooses the next segment and focuses it, without wrapping", () => {
    render(
      <main>
        <Sections />
      </main>,
    );
    swipe(main());
    expect(chosen()).toBe("Zwei");
    expect(document.activeElement).toBe(segment("Zwei"));
    swipe(screen.getByText("Inhalt b"));
    expect(chosen()).toBe("Drei");
    swipe(main());
    expect(chosen()).toBe("Drei");
    swipe(main(), "right");
    swipe(main(), "right");
    expect(chosen()).toBe("Eins");
    swipe(main(), "right");
    expect(chosen()).toBe("Eins");
  });

  it("US-QS-34 the focus of a swipe draws no ring, as after a tap", () => {
    render(
      <main>
        <Sections />
      </main>,
    );
    const focus = vi.spyOn(segment("Zwei"), "focus");
    swipe(main());
    expect(focus).toHaveBeenCalledWith({ preventScroll: true, focusVisible: false });
  });

  it("US-QS-34 · SG-TOUCH-07 in a right-to-left language the directions are mirrored", () => {
    render(
      <main dir="rtl">
        <Sections />
      </main>,
    );
    swipe(main(), "right");
    expect(chosen()).toBe("Zwei");
    swipe(main(), "left");
    expect(chosen()).toBe("Eins");
  });

  it("US-QS-34 · SG-TOUCH-07 a swipe on the switch or above it changes nothing", () => {
    render(
      <main>
        <Sections />
      </main>,
    );
    const group = screen.getByRole("group", { name: "Ansicht" });
    group.getBoundingClientRect = () => ({ bottom: 200 }) as DOMRect;
    swipe(screen.getByRole("heading"), "left", 40);
    swipe(segment("Eins"), "left", 180);
    expect(chosen()).toBe("Eins");
    swipe(main(), "left", 260);
    expect(chosen()).toBe("Zwei");
  });

  it("US-QS-34 a swipe on a page in the side pane does not move the switch of the list", () => {
    render(
      <main>
        <Sections />
        <div data-page-pane="">
          <p>Seite daneben</p>
        </div>
      </main>,
    );
    swipe(screen.getByText("Seite daneben"));
    expect(chosen()).toBe("Eins");
  });

  it("US-QS-34 a switch on a page in the side pane takes the swipes of the pane", () => {
    render(
      <main>
        <p>Liste</p>
        <div data-page-pane="">
          <Sections />
        </div>
      </main>,
    );
    swipe(screen.getByText("Liste"));
    expect(chosen()).toBe("Eins");
    swipe(screen.getByText("Inhalt a"));
    expect(chosen()).toBe("Zwei");
  });

  it("US-QS-34 · SG-TOUCH-08 the browser keeps the up and down scrolling and the pinch, and the sideways pan of a zoomed page", () => {
    const { unmount, rerender } = render(
      <main>
        <Sections switched={false} />
      </main>,
    );
    const area = main();
    expect(area.style.touchAction).toBe("");
    rerender(
      <main>
        <Sections />
      </main>,
    );
    expect(area.style.touchAction).toBe("pan-y pinch-zoom");
    unmount();
    expect(area.style.touchAction).toBe("");
    zoom(2);
    render(
      <main>
        <Sections />
      </main>,
    );
    expect(main().style.touchAction).toBe("");
    swipe(main());
    expect(chosen()).toBe("Eins");
  });
});
