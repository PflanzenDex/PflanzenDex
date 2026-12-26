// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import type { SpecimenCard } from "@pflanzendex/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setLightZone } from "../../../specimens/model/specimens-api";
import { useLightZone } from "./light-zone-form";

// The zones come from a stable list, so the send can only change when its own inputs do.
const zones = vi.hoisted(() => ({
  items: [
    { id: "z1", name: "Hell", luxCeiling: 5000, ppfd: null, sortOrder: 1, daylight: false },
    { id: "z2", name: "Halbschatten", luxCeiling: 1000, ppfd: null, sortOrder: 2, daylight: false },
  ],
  failed: false,
}));
vi.mock("../../../specimens/create/use-create", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../specimens/create/use-create")>()),
  useZones: () => zones,
}));
vi.mock("../../../specimens/model/specimens-api", () => ({ setLightZone: vi.fn() }));

const zoned = vi.mocked(setLightZone);
const token = async () => "tok";
const card = (id: string, name: string) =>
  ({
    id,
    name,
    status: "plant",
    lightZone: null,
    lightZoneSource: null,
  }) as unknown as SpecimenCard;

beforeEach(() => {
  zoned.mockResolvedValue({ ok: true, value: { id: "e1", lightZoneId: "z1" } } as Awaited<
    ReturnType<typeof setLightZone>
  >);
});
afterEach(() => {
  cleanup();
  zoned.mockReset();
});

describe("US-LIC-02 useLightZone: the send follows its inputs and not an unrelated rerender", () => {
  it("US-LIC-02 keeps the same send on a rerender with the same inputs", () => {
    const after = vi.fn();
    const say = vi.fn();
    const { result, rerender } = renderHook(
      ({ after: a }: { after: () => void }) => useLightZone("http://api", token, a, say),
      { initialProps: { after } },
    );
    act(() => result.current.setOpen(card("e1", "Bogenhanf")));
    const first = result.current.send;
    rerender({ after });
    expect(result.current.send).toBe(first);
  });

  it("US-LIC-02 sets the zone of the specimen that is open now", async () => {
    const after = vi.fn();
    const say = vi.fn();
    const { result } = renderHook(() => useLightZone("http://api", token, after, say));
    act(() => result.current.setOpen(card("e1", "Bogenhanf")));
    act(() => result.current.setOpen(card("e2", "Aloe")));
    await act(async () => {
      await result.current.send("z2");
    });
    expect(zoned).toHaveBeenCalledTimes(1);
    expect(zoned.mock.calls[0]?.[2]).toEqual({ id: "e2", lightZoneId: "z2" });
    expect(say).toHaveBeenCalledTimes(1);
    expect(after).toHaveBeenCalledTimes(1);
  });
});
