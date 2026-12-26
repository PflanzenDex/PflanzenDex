// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ApiError } from "../../api";
import { useKeepChange } from "./use-keep-change";

const conflict: ApiError = { code: "idempotency.key_conflict", text: "Konflikt." };
const other: ApiError = { code: "input.invalid", text: "Falsch." };

describe("US-QS-03 · the control 'Änderung sichern' of a key-conflict banner (#2460, #2461)", () => {
  it("US-QS-03 a key conflict with a keep function offers the control; any other refusal does not", () => {
    const keep = vi.fn(async () => null);
    expect(renderHook(() => useKeepChange(conflict, keep)).result.current.action?.label).toBe(
      "Änderung sichern",
    );
    expect(renderHook(() => useKeepChange(other, keep)).result.current.action).toBeUndefined();
    expect(renderHook(() => useKeepChange(null, keep)).result.current.action).toBeUndefined();
  });

  it("US-QS-03 a write without a keep function stays dismiss-only", () => {
    expect(
      renderHook(() => useKeepChange(conflict, undefined)).result.current.action,
    ).toBeUndefined();
  });

  it("US-QS-03 · P-10 a refused keep shows its text for this refusal and keeps the control; another refusal shows none", async () => {
    const keep = vi.fn(async () => "Noch nicht gesichert: Standort.");
    const { result, rerender } = renderHook(
      (p: { refusal: ApiError }) => useKeepChange(p.refusal, keep),
      { initialProps: { refusal: conflict } },
    );
    act(() => result.current.action?.onClick());
    await waitFor(() => expect(result.current.problem).toBe("Noch nicht gesichert: Standort."));
    expect(result.current.action).toBeDefined();
    rerender({ refusal: { ...conflict } });
    expect(result.current.problem).toBeNull();
  });

  it("US-QS-03 a second tap while the first runs sends the change once", async () => {
    let finish: (text: string | null) => void = () => undefined;
    const keep = vi.fn(() => new Promise<string | null>((resolve) => (finish = resolve)));
    const { result } = renderHook(() => useKeepChange(conflict, keep));
    act(() => {
      result.current.action?.onClick();
      result.current.action?.onClick();
    });
    expect(keep).toHaveBeenCalledTimes(1);
    await act(async () => finish(null));
    act(() => result.current.action?.onClick());
    expect(keep).toHaveBeenCalledTimes(2);
  });
});

describe("US-QS-30 · US-QS-03 'Änderung sichern' writes at once", () => {
  it("US-QS-30 · the control of the banner needs a connection", () => {
    const keep = vi.fn(async () => null);
    expect(
      renderHook(() => useKeepChange(conflict, keep)).result.current.action?.needsNetwork,
    ).toBe(true);
  });
});
