// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { repotSpecimen } from "../model/specimens-api";
import { useRepot, type RepotTarget } from "./use-repot";

vi.mock("../model/specimens-api", () => ({ repotSpecimen: vi.fn() }));

const repotted = vi.mocked(repotSpecimen);
const token = async () => "tok";
const plant = (id: string): RepotTarget => ({ id, name: "Bogenhanf", status: "plant" });

beforeEach(() => {
  repotted.mockResolvedValue({ ok: true, value: {} } as Awaited<ReturnType<typeof repotSpecimen>>);
});
afterEach(() => {
  cleanup();
  repotted.mockReset();
});

describe("US-BES-19 useRepot: the send follows its inputs and not an unrelated rerender", () => {
  it("US-BES-19 keeps the same send on a rerender with the same inputs", () => {
    const after = vi.fn();
    const say = vi.fn();
    const { result, rerender } = renderHook(
      ({ after: a }: { after: () => void }) => useRepot("http://api", token, a, say),
      { initialProps: { after } },
    );
    act(() => result.current.setOpen(plant("e1")));
    const first = result.current.send;
    rerender({ after });
    expect(result.current.send).toBe(first);
  });

  it("US-BES-19 repots the plant that is open now, into the pot the keeper chose", async () => {
    const after = vi.fn();
    const say = vi.fn();
    const { result } = renderHook(() => useRepot("http://api", token, after, say));
    act(() => result.current.setOpen(plant("e1")));
    act(() => result.current.setOpen({ id: "e2", name: "Aloe", status: "cutting" }));
    await act(async () => {
      await result.current.send("2026-05-01", "p1");
    });
    expect(repotted).toHaveBeenCalledTimes(1);
    expect(repotted.mock.calls[0]?.[2]).toEqual({ id: "e2", date: "2026-05-01", potId: "p1" });
    expect(after).toHaveBeenCalledTimes(1);
  });
});
