// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AnnouncerProvider } from "./announcer";
import { useSay, type Say } from "./use-say";

afterEach(cleanup);

let say: Say = () => undefined;
function Capture() {
  say = useSay();
  return null;
}

/** The announcer's own live region (`sr-only`); the toast viewport of the test wrapper has its regions of its own. */
const region = () => document.querySelector<HTMLElement>('.sr-only[aria-live="polite"]');

describe("US-QS-32 · a result is said to the live region, never shown as a toast (SG-FEED-01, SG-FEED-04)", () => {
  it("US-QS-32 · useSay success goes to the announcer's live region and renders no toast", () => {
    render(
      <AnnouncerProvider>
        <Capture />
      </AnnouncerProvider>,
    );
    act(() => say("Gesichert."));
    expect(region()?.textContent).toBe("Gesichert.");
    expect(document.querySelector('[role="status"]')).toBeNull();
    expect(document.querySelector('button[aria-label="Meldung schließen"]')).toBeNull();
  });

  it("US-QS-32 · useSay says no refusal: it shows in place at its control, so it is not said twice (SG-FEED-02)", () => {
    render(
      <AnnouncerProvider>
        <Capture />
      </AnnouncerProvider>,
    );
    act(() => say("Sichern fehlgeschlagen.", "error"));
    expect(region()?.textContent).toBe("");
    expect(document.querySelector('[aria-live="assertive"]')?.textContent ?? "").toBe("");
  });

  it("US-QS-32 · without an announcer above (stories, isolated tests) there is nobody to tell and nothing throws", () => {
    render(<Capture />);
    expect(() => act(() => say("Gegossen."))).not.toThrow();
    expect(document.querySelector('[role="status"]')).toBeNull();
  });
});
