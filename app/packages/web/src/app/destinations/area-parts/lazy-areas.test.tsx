// @vitest-environment jsdom
// US-QS-30 (issue 3317): the sheet "Messen" is requested in the background after the start, so it opens without a network
// although the keeper never opened it before.
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MeasurePage } from "@/care";
import { useDestinationPreload } from "./lazy-areas";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-QS-30 the view of 'Messen' is loaded in advance", () => {
  it("US-QS-30 waits for an idle moment and then requests it without anyone opening it", async () => {
    const idle: (() => void)[] = [];
    vi.stubGlobal("requestIdleCallback", (run: () => void) => idle.push(run));
    vi.stubGlobal("cancelIdleCallback", () => undefined);
    renderHook(() => useDestinationPreload());
    expect(MeasurePage.loaded()).toBeNull();
    // Each batch asks for the next idle moment, so the list grows while it is worked off.
    for (let batch = 0; batch < idle.length; batch += 1) idle[batch]?.();
    await waitFor(() => expect(MeasurePage.loaded()).not.toBeNull(), { timeout: 30_000 });
  }, 60_000);
});
