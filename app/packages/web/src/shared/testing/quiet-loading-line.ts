import { act, render, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { expect, vi } from "vitest";
import { LOADING_LINE_MS } from "../patterns/states/skeleton-line/skeleton-line";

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
