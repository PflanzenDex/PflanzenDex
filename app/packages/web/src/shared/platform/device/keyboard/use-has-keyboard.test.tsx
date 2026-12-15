// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { setCoarsePointer, setViewportWidth } from "@/shared/testing/viewport-mock";
import { useHasKeyboard } from "./use-has-keyboard";

afterEach(() => {
  cleanup();
  setCoarsePointer(false);
  vi.unstubAllGlobals();
});

function Probe() {
  return <p>{useHasKeyboard() ? "Tastatur" : "keine Tastatur"}</p>;
}

describe("US-QS-11 · Q16 a device has a keyboard when a fine pointer is attached (SG-SYS-05)", () => {
  it("US-QS-11 · Q16 a desktop with a mouse has a keyboard", () => {
    setViewportWidth(1024);
    render(<Probe />);
    expect(screen.getByText("Tastatur")).toBeTruthy();
  });

  it("US-QS-11 · Q16 a touch-only phone has none, and a mouse plugged in later brings it", () => {
    setCoarsePointer(true);
    setViewportWidth(360);
    render(<Probe />);
    expect(screen.getByText("keine Tastatur")).toBeTruthy();
    act(() => {
      setCoarsePointer(false);
      setViewportWidth(360);
    });
    expect(screen.getByText("Tastatur")).toBeTruthy();
  });

  it("US-QS-11 · Q16 where the media query is not known, nothing is hidden by guess", () => {
    vi.stubGlobal("matchMedia", undefined);
    render(<Probe />);
    expect(screen.getByText("Tastatur")).toBeTruthy();
  });
});
