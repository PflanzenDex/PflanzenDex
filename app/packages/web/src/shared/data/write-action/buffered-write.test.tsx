// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useBufferedInput } from "./buffered-write";

describe("US-QS-10 · US-QS-32 a refusal of an earlier save leaves the input of a later save buffered", () => {
  it("a refused save A does not clear the buffered state of the edited input B that waits after it", () => {
    const { result, rerender } = renderHook(({ values }) => useBufferedInput(values), {
      initialProps: { values: "A" },
    });
    const onBufferedA = result.current.tap().onBuffered;
    act(() => onBufferedA(true));
    expect(result.current.buffered).toBe(true);
    rerender({ values: "B" });
    expect(result.current.buffered).toBe(false);
    const onBufferedB = result.current.tap().onBuffered;
    act(() => onBufferedB(true));
    expect(result.current.buffered).toBe(true);
    // The delivery of A is refused now: B still waits in the buffer, so closing the form asks no question for it.
    act(() => onBufferedA(false));
    expect(result.current.buffered).toBe(true);
  });

  it("a refused save clears the buffered state of its own input, as before", () => {
    const { result } = renderHook(() => useBufferedInput("A"));
    const onBuffered = result.current.tap().onBuffered;
    act(() => onBuffered(true));
    expect(result.current.buffered).toBe(true);
    act(() => onBuffered(false));
    expect(result.current.buffered).toBe(false);
  });
});
