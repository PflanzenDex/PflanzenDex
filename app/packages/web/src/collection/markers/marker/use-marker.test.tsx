// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { markSpecimen } from "../../specimens/model/specimens-api";
import { useMarker, type MarkTarget } from "./use-marker";

vi.mock("../../specimens/model/specimens-api", () => ({ markSpecimen: vi.fn() }));

const marked = vi.mocked(markSpecimen);
const token = async () => "tok";
const target = (id: string, name: string): MarkTarget => ({
  id,
  name,
  marker: null,
  speciesId: "a1",
  speciesName: null,
});

beforeEach(() => {
  marked.mockResolvedValue({ ok: true, value: { name: "Klammer", marker: "Klammer" } } as Awaited<
    ReturnType<typeof markSpecimen>
  >);
});
afterEach(() => {
  cleanup();
  marked.mockReset();
});

describe("US-BES-03 useMarker: the send follows its inputs and not an unrelated rerender", () => {
  it("US-BES-03 keeps the same send on a rerender with the same inputs", () => {
    const after = vi.fn();
    const say = vi.fn();
    const { result, rerender } = renderHook(
      ({ after: a }: { after: () => void }) => useMarker("http://api", token, a, say),
      { initialProps: { after } },
    );
    act(() => result.current.setOpen(target("e1", "Bogenhanf")));
    const first = result.current.send;
    rerender({ after });
    expect(result.current.send).toBe(first);
  });

  it("US-BES-03 marks the specimen that is open now, and a new after callback makes a new send", async () => {
    const after = vi.fn();
    const say = vi.fn();
    const { result, rerender } = renderHook(
      ({ after: a }: { after: () => void }) => useMarker("http://api", token, a, say),
      { initialProps: { after } },
    );
    act(() => result.current.setOpen(target("e1", "Bogenhanf")));
    act(() => result.current.setOpen(target("e2", "Aloe")));
    await act(async () => {
      await result.current.send("Klammer");
    });
    expect(marked).toHaveBeenCalledTimes(1);
    expect(marked.mock.calls[0]?.[2]).toEqual({ id: "e2", marker: "Klammer" });
    expect(after).toHaveBeenCalledTimes(1);

    act(() => result.current.setOpen(target("e3", "Gummibaum")));
    const beforeNewAfter = result.current.send;
    rerender({ after: vi.fn() });
    expect(result.current.send).not.toBe(beforeNewAfter);
  });
});
