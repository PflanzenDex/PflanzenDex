// @vitest-environment jsdom
import { cleanup, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, it, vi } from "vitest";
import {
  expectLargeTitle,
  renderInTopBar,
} from "@/shared/patterns/navigation/page-header/app-bar-slot/app-bar-slot.test-helpers";
import { TodayPage } from "./today-page";

beforeAll(() => {
  Element.prototype.setPointerCapture ??= () => undefined;
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
    onchange: null,
  })) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-QS-32 · SG-HEAD-01 Heute shows its large title", () => {
  it('US-QS-32 · SG-HEAD-01 below md the title "Heute" is the large title in the content and the one h1, the bar holds its place, and the brand is not shown', async () => {
    // The data never arrives: the title stands before it, as the page's header is outside the load frame.
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>(() => undefined)),
    );
    renderInTopBar(
      <TodayPage api="http://api" token={async () => "tok"} onOpen={() => undefined} />,
    );
    await screen.findByRole("heading", { level: 1, name: "Heute" });
    expectLargeTitle("Heute");
  });
});
