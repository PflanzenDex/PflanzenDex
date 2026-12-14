// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Context } from "@/shared/platform/announcer/context";
import { UNDO_MS } from "@/shared/feedback/undo-row/use-undo";
import { useSkipWindow } from "./use-skip-window";

let announce = vi.fn<(text: string, shown?: string | null) => void>();
const wrapper = ({ children }: { children: ReactNode }) => (
  <Context.Provider
    value={{ announce, buffer: async () => ({ ok: true as const, value: undefined }), note: null }}
  >
    {children}
  </Context.Provider>
);

beforeEach(() => {
  vi.useFakeTimers();
  announce = vi.fn<(text: string, shown?: string | null) => void>();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const setup = (blocked = false) => {
  const commit = vi.fn();
  const hook = renderHook(({ blocked }) => useSkipWindow(commit, blocked), {
    wrapper,
    initialProps: { blocked },
  });
  return { commit, ...hook };
};

describe("US-ONB-01 · F-0333 the skip of the guide waits for its undo window (SG-FEED-03)", () => {
  it("US-ONB-01 · F-0333 a skip opens the window, says the result once and stores nothing yet", () => {
    const { result, commit } = setup();
    act(() => result.current.start());
    expect(result.current.pending).toBe(true);
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith("Einführung übersprungen");
    act(() => vi.advanceTimersByTime(UNDO_MS - 1));
    expect(result.current.pending).toBe(true);
    expect(commit).not.toHaveBeenCalled();
  });

  it("US-ONB-01 · F-0333 after 8 s the window ends and the skip is committed once", () => {
    expect(UNDO_MS).toBe(8000);
    const { result, commit } = setup();
    act(() => result.current.start());
    act(() => vi.advanceTimersByTime(UNDO_MS));
    expect(commit).toHaveBeenCalledTimes(1);
    expect(result.current.pending).toBe(false);
    act(() => vi.advanceTimersByTime(UNDO_MS * 2));
    expect(commit).toHaveBeenCalledTimes(1);
  });

  it("US-ONB-01 · F-0333 the undo inside the window takes the skip back: nothing is committed, not even later", () => {
    const { result, commit, unmount } = setup();
    act(() => result.current.start());
    act(() => vi.advanceTimersByTime(3000));
    act(() => result.current.undo());
    expect(result.current.pending).toBe(false);
    act(() => vi.advanceTimersByTime(UNDO_MS * 2));
    expect(commit).not.toHaveBeenCalled();
    unmount();
    expect(commit).not.toHaveBeenCalled();
  });

  it("US-ONB-01 · F-0333 leaving Heute inside the window commits the skip, once", () => {
    const { result, commit, unmount } = setup();
    act(() => result.current.start());
    act(() => vi.advanceTimersByTime(2000));
    unmount();
    expect(commit).toHaveBeenCalledTimes(1);
    act(() => vi.advanceTimersByTime(UNDO_MS * 2));
    expect(commit).toHaveBeenCalledTimes(1);
  });

  it("US-ONB-01 · F-0333 leaving without a skip commits nothing, and leaving after the window commits no second time", () => {
    const first = setup();
    first.unmount();
    expect(first.commit).not.toHaveBeenCalled();
    const second = setup();
    act(() => second.result.current.start());
    act(() => vi.advanceTimersByTime(UNDO_MS));
    second.unmount();
    expect(second.commit).toHaveBeenCalledTimes(1);
  });

  it("US-ONB-01 · F-0333 a second skip while the window runs does not restart or double it", () => {
    const { result, commit } = setup();
    act(() => result.current.start());
    act(() => vi.advanceTimersByTime(5000));
    act(() => result.current.start());
    expect(announce).toHaveBeenCalledTimes(1);
    act(() => vi.advanceTimersByTime(3000));
    expect(commit).toHaveBeenCalledTimes(1);
  });

  it("US-ONB-01 · P-10 a plant saved inside the window ends it without a skip: the plant is the end of the guide", () => {
    const { result, commit, rerender, unmount } = setup();
    act(() => result.current.start());
    rerender({ blocked: true });
    expect(result.current.pending).toBe(false);
    act(() => vi.advanceTimersByTime(UNDO_MS * 2));
    unmount();
    expect(commit).not.toHaveBeenCalled();
  });
});
