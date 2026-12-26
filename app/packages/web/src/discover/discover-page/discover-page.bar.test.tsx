// @vitest-environment jsdom
import { cleanup, screen } from "@testing-library/react";
import { afterEach, describe, it, vi } from "vitest";
import {
  expectLargeTitle,
  renderInTopBar,
} from "@/shared/patterns/navigation/page-header/app-bar-slot/app-bar-slot.test-helpers";
import { DiscoverPage } from "./discover-page";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-QS-32 · SG-HEAD-01 the suggestions on their own put their title into the top bar", () => {
  it('US-QS-32 below lg without the destination the title "Entdecken" is the one h1, in the bar, and no brand is shown', async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(
        async () =>
          new Response(
            JSON.stringify({
              suggestions: [],
              more: false,
              zoneFilter: null,
              empty: {
                reason: "all_decided",
                text: "Keine neuen Vorschläge.",
                nextAction: "Schlage eine Art vor.",
              },
            }),
            { status: 200 },
          ),
      ),
    );
    renderInTopBar(<DiscoverPage api="http://api" token={async () => "tok"} />);
    await screen.findByRole("heading", { level: 1 });
    expectLargeTitle("Entdecken");
  });
});
