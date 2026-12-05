// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useBarSlots } from "./form-bar.host";

// US-QS-32: which forms have bar actions in a container is a set of registrations, not a count that can go below zero.
describe("US-QS-32 the registrations of the forms with bar actions in a container", () => {
  it("US-QS-32 the container is active while one registration stands, and a way back that runs twice takes back only its own", () => {
    const { result } = renderHook(() => useBarSlots());
    let first: () => void = () => undefined;
    let second: () => void = () => undefined;
    act(() => {
      first = result.current.register();
      second = result.current.register();
    });
    expect(result.current.active).toBe(true);
    act(() => {
      first();
      first();
    });
    // The second form still has its bar: a count would be at minus one or at zero here.
    expect(result.current.active).toBe(true);
    act(() => second());
    expect(result.current.active).toBe(false);
    act(() => second());
    expect(result.current.active).toBe(false);
    // And a new registration after that counts as one.
    let third: () => void = () => undefined;
    act(() => {
      third = result.current.register();
    });
    expect(result.current.active).toBe(true);
    act(() => third());
    expect(result.current.active).toBe(false);
  });
});
