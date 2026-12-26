// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SkeletonGroup } from "@/shared/ui/skeleton";
import { LOADING_LINE_MS, SkeletonLine } from "./skeleton-line";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const line = () => document.querySelector("[data-skeleton-line]") as HTMLElement;
const text = () => document.querySelector("[data-loading-line]");

describe("US-QS-32 SkeletonLine · one text line of a skeleton (SG-STATE-02, DS-52, DS-56)", () => {
  it("US-QS-32 a line is as high as one line of the text it stands for, and hidden from assistive technology", () => {
    render(<SkeletonLine />);
    expect(line().className.split(" ")).toContain("h-[1lh]");
    expect(line().getAttribute("aria-hidden")).toBe("true");
    expect(line().querySelector(".animate-pulse")).toBeTruthy();
    expect(text()).toBeNull();
  });

  it("US-QS-32 the class of the caller sets the width and the text size, so the line takes the room of its text", () => {
    render(<SkeletonLine className="w-2/3 text-base font-semibold" />);
    const classes = line().className.split(" ");
    expect(classes).toContain("w-2/3");
    expect(classes).toContain("text-base");
  });

  it("US-QS-32 a plain line never turns into text, however long the wait lasts", () => {
    render(<SkeletonLine />);
    act(() => {
      vi.advanceTimersByTime(LOADING_LINE_MS * 5);
    });
    expect(text()).toBeNull();
  });
});

describe("US-QS-32 SkeletonLine · the quiet line 'Lädt …' after 1 s (owner decision 2026-12-15)", () => {
  it("US-QS-32 the wait is 1 s", () => {
    expect(LOADING_LINE_MS).toBe(1000);
  });

  it("US-QS-32 a loading line is the block until 1 s has passed, and then the quiet text in the same box", () => {
    render(<SkeletonLine loadingLine />);
    const box = line();
    act(() => {
      vi.advanceTimersByTime(LOADING_LINE_MS - 1);
    });
    expect(text()).toBeNull();
    expect(box.querySelector(".animate-pulse")).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(text()?.textContent).toBe("Lädt …");
    // The same box: its height class stays, so nothing around it moves (SG-FEED-05).
    expect(line()).toBe(box);
    expect(box.className.split(" ")).toContain("h-[1lh]");
    expect(text()?.className).toContain("text-muted-foreground");
  });

  it("US-QS-32 the text is decorative: the one loading status of the skeleton stays the only one (DS-56, DS-57)", () => {
    render(
      <SkeletonGroup label="Fortschritt wird geladen …">
        <SkeletonLine loadingLine />
      </SkeletonGroup>,
    );
    act(() => {
      vi.advanceTimersByTime(LOADING_LINE_MS);
    });
    expect(text()?.closest("[aria-hidden='true']")).toBeTruthy();
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(screen.getByRole("status").querySelector(".sr-only")?.textContent).toBe(
      "Fortschritt wird geladen …",
    );
  });

  it("US-QS-32 the wait ends with the skeleton: a line that unmounts before 1 s shows no text and leaves no timer", () => {
    const { unmount } = render(<SkeletonLine loadingLine />);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
