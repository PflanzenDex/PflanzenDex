// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "../../../shared/data";
import { setSpecimenNotes } from "../model/specimens-api";
import { useNotes } from "./use-notes";

vi.mock("../model/specimens-api", () => ({ setSpecimenNotes: vi.fn() }));

const saved = vi.mocked(setSpecimenNotes);
const token = async () => "tok";
const access = { api: "http://api", token };
// One query client for the whole test: a client made per render would be a new input of every render.
const client = createQueryClient();
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);

beforeEach(() => {
  saved.mockResolvedValue({ ok: true, value: { id: "e1", notes: "Giesst sparsam" } } as Awaited<
    ReturnType<typeof setSpecimenNotes>
  >);
});
afterEach(() => {
  cleanup();
  saved.mockReset();
});

describe("US-BES-18 useNotes: the send follows its inputs and not an unrelated rerender", () => {
  it("US-BES-18 keeps the same send on a rerender with the same plant and access", () => {
    const { result, rerender } = renderHook(
      ({ id, name }: { id: string; name: string }) => useNotes({ ...access }, { id, name }),
      { initialProps: { id: "e1", name: "Bogenhanf" }, wrapper },
    );
    const first = result.current.send;
    rerender({ id: "e1", name: "Bogenhanf" });
    expect(result.current.send).toBe(first);
  });

  it("US-BES-18 saves the notes of the plant that is shown now, and another plant makes a new send", async () => {
    const { result, rerender } = renderHook(
      ({ id, name }: { id: string; name: string }) => useNotes(access, { id, name }),
      { initialProps: { id: "e1", name: "Bogenhanf" }, wrapper },
    );
    const first = result.current.send;
    rerender({ id: "e2", name: "Aloe" });
    expect(result.current.send).not.toBe(first);
    await act(async () => {
      await result.current.send("Giesst sparsam");
    });
    expect(saved).toHaveBeenCalledTimes(1);
    expect(saved.mock.calls[0]?.[2]).toEqual({ id: "e2", notes: "Giesst sparsam" });
  });
});
