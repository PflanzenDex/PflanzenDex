// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { correctCatchDate } from "../../../specimens/model/specimens-api";
import { useCatchDate, type CatchDateTarget } from "./catch-date-field";

vi.mock("../../../specimens/model/specimens-api", () => ({ correctCatchDate: vi.fn() }));

const corrected = vi.mocked(correctCatchDate);
const token = async () => "tok";
const specimen = (id: string, name: string): CatchDateTarget => ({
  id,
  name,
  caughtAt: "2026-09-01",
});

beforeEach(() => {
  corrected.mockResolvedValue({ ok: true, value: { caughtAt: "2021-04-12" } } as Awaited<
    ReturnType<typeof correctCatchDate>
  >);
});
afterEach(() => {
  cleanup();
  corrected.mockReset();
});

describe("US-BES-11 useCatchDate: the send follows its inputs and not an unrelated rerender", () => {
  it("US-BES-11 keeps the same send on a rerender with the same inputs", () => {
    const after = vi.fn();
    const say = vi.fn();
    const { result, rerender } = renderHook(
      ({ after: a }: { after: () => void }) => useCatchDate("http://api", token, a, say),
      { initialProps: { after } },
    );
    act(() => result.current.setOpen(specimen("e1", "Bogenhanf")));
    const first = result.current.send;
    rerender({ after });
    expect(result.current.send).toBe(first);
  });

  it("US-BES-11 corrects the date of the specimen that is open now, and says so", async () => {
    const after = vi.fn();
    const say = vi.fn();
    const { result } = renderHook(() => useCatchDate("http://api", token, after, say));
    act(() => result.current.setOpen(specimen("e1", "Bogenhanf")));
    act(() => result.current.setOpen(specimen("e2", "Aloe")));
    await act(async () => {
      await result.current.send("2021-04-12");
    });
    expect(corrected).toHaveBeenCalledTimes(1);
    expect(corrected.mock.calls[0]?.[2]).toEqual({ id: "e2", catchDate: "2021-04-12" });
    expect(say).toHaveBeenCalledTimes(1);
    expect(after).toHaveBeenCalledTimes(1);
  });
});
