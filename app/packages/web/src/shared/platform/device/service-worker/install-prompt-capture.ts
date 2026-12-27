// US-QS-28 · the browser's install event is kept from the start of the app (issue 1690). This module is the only part of the
// install offer that loads with the app: it records what the window says before Konto exists. The store
// (install-prompt.ts) loads with Konto and takes the record over when it is first made.

/** What the window reported before the store was made: the kept install event and whether the app is already installed. */
export type EarlyInstall = { event?: Event | undefined; installed?: boolean | undefined };

/** Filled by `captureInstallEvents`; the store reads it once, when it is made (`installPrompt()`). */
export const earlyInstall: EarlyInstall = {};

/**
 * Listens for the browser's install events from the start of the app; `app/main.tsx` calls it before the first render.
 * Not prevented: the browser keeps its own install bar (owner decision 2026-11-09).
 */
export function captureInstallEvents(): void {
  window.addEventListener("beforeinstallprompt", (event) => {
    earlyInstall.event = event;
  });
  window.addEventListener("appinstalled", () => {
    earlyInstall.installed = true;
    earlyInstall.event = undefined;
  });
}
