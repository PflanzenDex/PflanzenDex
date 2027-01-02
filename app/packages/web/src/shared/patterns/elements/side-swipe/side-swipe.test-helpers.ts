// Test helper: the sideways swipe of a finger over an element (US-QS-34), in the middle of a 360 px screen.
import { fireEvent } from "@testing-library/react";

export function swipeSideways(on: Element, way: "left" | "right" = "left", clientY = 300): void {
  const finger = { pointerId: 1, pointerType: "touch", isPrimary: true, clientY };
  const [from, to] = way === "left" ? [300, 60] : [60, 300];
  fireEvent.pointerDown(on, { ...finger, clientX: from });
  fireEvent.pointerUp(on, { ...finger, clientX: to });
}
