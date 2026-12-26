// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { planTreatments, type TreatmentInput } from "../../shared/api/treatments-api";
import { usePlanning } from "./planning";

vi.mock("../../shared/api/treatments-api", () => ({ planTreatments: vi.fn() }));

const planned = vi.mocked(planTreatments);
const token = async () => "tok";
const input: TreatmentInput = { specimenIds: ["e1"], reason: "Dünger", date: "2026-05-01" };

beforeEach(() => {
  planned.mockResolvedValue({ ok: true, value: [{ specimenId: "e1" }] } as unknown as Awaited<
    ReturnType<typeof planTreatments>
  >);
});
afterEach(() => {
  cleanup();
  planned.mockReset();
});

describe("US-BEH-01 usePlanning: the send follows its inputs and not an unrelated rerender", () => {
  it("US-BEH-01 keeps the same send on a rerender with the same inputs", () => {
    const onPlanned = vi.fn();
    const { result, rerender } = renderHook(
      ({ api }: { api: string }) => usePlanning(api, token, onPlanned),
      { initialProps: { api: "http://api" } },
    );
    const first = result.current.send;
    rerender({ api: "http://api" });
    expect(result.current.send).toBe(first);
  });

  it("US-BEH-01 sends to the api it has now and says what was planned", async () => {
    const onPlanned = vi.fn();
    const { result, rerender } = renderHook(
      ({ api }: { api: string }) => usePlanning(api, token, onPlanned),
      { initialProps: { api: "http://api" } },
    );
    const first = result.current.send;
    rerender({ api: "http://other" });
    expect(result.current.send).not.toBe(first);
    await act(async () => {
      await result.current.send(input);
    });
    expect(planned).toHaveBeenCalledTimes(1);
    expect(planned.mock.calls[0]?.[0]).toBe("http://other");
    expect(onPlanned).toHaveBeenCalledWith(expect.stringContaining("1 Termin"));
  });
});
