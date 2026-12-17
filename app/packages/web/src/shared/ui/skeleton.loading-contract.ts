// Test support (US-QS-14, DS-56, DS-57): the contract every loading part keeps, used by the tests of its skeletons.
import { act, render, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { expect, vi } from "vitest";
import { LOADING_LINE_MS } from "../patterns/states/skeleton-line/skeleton-line";
import { SKELETON_DELAY_MS } from "./skeleton.delayed";

/** A slow load answers after this many ms: past the delay of DS-57, so the skeleton shows before the content (issue 1726). */
export const SLOW_LOAD_MS = SKELETON_DELAY_MS * 2;

/**
 * Makes every request of the test answer `SLOW_LOAD_MS` later (a slow load, DS-57, issue 1726). The skeleton's timer starts
 * when the part mounts, before the request starts, so its deadline comes first: the status shows, then the content.
 * Call it after the test's fake server is set up and before the render.
 */
export function delayLoads(): void {
  const answer = globalThis.fetch;
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    await new Promise((resolve) => setTimeout(resolve, SLOW_LOAD_MS));
    return answer(input, init);
  });
}

/**
 * A loading part shows its skeleton once, with its loading text, after the delay (DS-57): nothing at once, and exactly one
 * status once the delay has passed. The status text is the caller's label, so the skeleton carries the text that says so.
 */
export async function expectOneLoadingStatus(ui: ReactElement, label: string): Promise<void> {
  render(ui);
  expect(screen.queryByRole("status")).toBeNull();
  expect(await screen.findByRole("status")).toBeTruthy();
  expect(screen.getAllByRole("status")).toHaveLength(1);
  expect(screen.getByRole("status").textContent).toContain(label);
}

/**
 * A skeleton of a sheet or pushed page shows at once and, after the wait of `LOADING_LINE_MS`, says in one quiet line that
 * the view loads (US-QS-32, owner decision 2026-12-15): the line takes the place of a skeleton line and adds no second
 * status, so the one status of the skeleton stays and nothing moves. Takes the skeleton alone, without a delay around it.
 */
export function expectQuietLoadingLine(ui: ReactElement): void {
  vi.useFakeTimers();
  try {
    render(ui);
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(document.querySelector("[data-loading-line]")).toBeNull();
    act(() => {
      vi.advanceTimersByTime(LOADING_LINE_MS);
    });
    const line = document.querySelectorAll("[data-loading-line]");
    expect(line).toHaveLength(1);
    expect(line[0]?.textContent).toBe("Lädt …");
    expect(line[0]?.closest("[aria-hidden=true]")).not.toBeNull();
    expect(screen.getAllByRole("status")).toHaveLength(1);
  } finally {
    vi.useRealTimers();
  }
}
