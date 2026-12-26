// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { markSpecimen } from "../../specimens/model/specimens-api";
import { useMarker, type MarkTarget } from "./use-marker";

vi.mock("../../specimens/model/specimens-api", () => ({ markSpecimen: vi.fn() }));
vi.mock("../../specimens/cards/use-card-pages", () => ({ useSiblings: () => ({ value: [] }) }));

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

type MarkAnswer = Awaited<ReturnType<typeof markSpecimen>>;
const saved = (marker: string | null) =>
  ({ ok: true, value: { name: `Bogenhanf – ${marker}`, marker } }) as MarkAnswer;
const refused = { ok: false, error: { code: "specimen.name_taken", text: "x" } } as MarkAnswer;

describe("US-BES-03 useMarker: an undo that answers after a newer save of the plant", () => {
  it.each([
    ["is refused", refused],
    ["succeeds", saved("Klammer")],
  ])("US-BES-03 %s and leaves the newer save its own 'Rückgängig'", async (_, late) => {
    marked.mockImplementation(async (_api, _token, input) => saved(input.marker));
    const { result } = renderHook(() => useMarker("http://api", token, vi.fn(), vi.fn()));
    const save = async (from: string, to: string) => {
      act(() => result.current.setOpen({ ...target("e1", "Bogenhanf"), marker: from }));
      await act(async () => void (await result.current.send(to)));
    };
    await save("Klammer", "rot");
    let arrive = () => {};
    marked.mockImplementationOnce(
      () => new Promise<MarkAnswer>((done) => (arrive = () => done(late))),
    );
    await act(async () => result.current.undo.takeBack("e1"));
    await save("rot", "blau");
    await act(async () => arrive());

    expect(result.current.undo.refusal("e1")).toBeNull();
    await act(async () => result.current.undo.takeBack("e1"));
    expect(marked.mock.calls.map((c) => c[2].marker)).toEqual(["rot", "Klammer", "blau", "rot"]);
  });
});
