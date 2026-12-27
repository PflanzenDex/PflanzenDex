import { act } from "@testing-library/react";
import { expect, vi } from "vitest";

/** The reason a control that writes at once gives while the device is offline (US-QS-30), as the keeper reads it. */
export const OFFLINE_REASON = "Du bist offline. Das geht erst wieder mit Verbindung.";

const state = (online: boolean) => {
  vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(online);
  act(() => {
    window.dispatchEvent(new Event(online ? "online" : "offline"));
  });
};

/**
 * Lets React run the passive effects it still owes (US-QS-30). A view that an async update showed subscribes to `online`
 * and `offline` only in those effects, and a `findBy…` or a wait on the DOM can return before they ran: an `offline`
 * event sent then is missed. Await it after such a wait, before `goOffline` or `goOnline`. The sync `act` does not run
 * them; the async one yields to the event loop once, after React has queued them. One yield covers a commit of the size
 * of a settings question; a larger commit may need more (not covered here).
 */
export const settleReact = (): Promise<void> => act(async () => {});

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
