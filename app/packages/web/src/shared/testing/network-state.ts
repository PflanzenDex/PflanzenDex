import { act } from "@testing-library/react";
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, vi } from "vitest";

/** The reason a control that writes at once gives while the device is offline (US-QS-30), as the keeper reads it. */
export const OFFLINE_REASON = "Du bist offline. Das geht erst wieder mit Verbindung.";

/**
 * Runs the passive effects React still owes (US-QS-30). A view that an async update showed subscribes to `online` and
 * `offline` only in those effects, and a `findBy…` or a wait on the DOM can return before they ran. React runs the
 * pending effects before it renders any root, so a render of a throwaway root, inside a sync `act`, runs them now. An
 * empty `act`, `flushSync` and an async `act` without an update do not reach that point and run nothing.
 */
function flushReactEffects() {
  const root = createRoot(document.createElement("div"));
  act(() => root.render(createElement("span")));
  act(() => root.unmount());
}

const state = (online: boolean) => {
  flushReactEffects();
  vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(online);
  act(() => {
    window.dispatchEvent(new Event(online ? "online" : "offline"));
  });
};

/** The device goes offline while the view is open: `navigator.onLine` says so and the window hears it. */
export const goOffline = () => state(false);

/** The connection is back, without a reload. Call it before `vi.restoreAllMocks`, so no request stays paused. */
export const goOnline = () => state(true);

/**
 * Offline with a keeper signed in, so a write waits in the buffer (US-QS-10). Empty the buffer after the test
 * (`drainOutbox`).
 */
export function goOfflineSignedIn() {
  window.localStorage.setItem("oidc.user:test", JSON.stringify({ profile: { sub: "A" } }));
  goOffline();
}

/** The text of the elements an element names as its description. */
export const describedText = (element: Element): string =>
  (element.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .filter(Boolean)
    .map((id) => document.getElementById(id)?.textContent ?? "")
    .join(" ");

/** The control is inactive and says why: `aria-disabled` and a description that holds the offline reason. */
export function expectInactiveOffline(element: Element) {
  expect(element.getAttribute("aria-disabled")).toBe("true");
  expect(describedText(element)).toContain(OFFLINE_REASON);
}
