// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { captureInstallEvents, earlyInstall } from "./install-prompt-capture";

// The listeners are added once, as the app adds them at its start; each test starts with an empty record.
beforeAll(() => {
  captureInstallEvents();
});

beforeEach(() => {
  earlyInstall.event = undefined;
  earlyInstall.installed = undefined;
});

describe("US-QS-28 the install events are recorded from the start of the app", () => {
  it("US-QS-28 records the browser's install event and does not prevent it, so the browser shows its own install bar", () => {
    const event = new Event("beforeinstallprompt", { cancelable: true });
    window.dispatchEvent(event);
    expect(earlyInstall.event).toBe(event);
    expect(event.defaultPrevented).toBe(false);
  });

  it("US-QS-28 the installed event drops the recorded install event and records the app as installed", () => {
    window.dispatchEvent(new Event("beforeinstallprompt", { cancelable: true }));
    window.dispatchEvent(new Event("appinstalled"));
    expect(earlyInstall.event).toBeUndefined();
    expect(earlyInstall.installed).toBe(true);
  });
});
