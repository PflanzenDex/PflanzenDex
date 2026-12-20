import { afterEach, describe, expect, it, vi } from "vitest";
import { setProfileTimeZone } from "../../../shared/data";
import { buyEquipmentWish } from "./wishes-api";

// US-EQU-08 (NFR-08): "Gekauft" sends the keeper's local calendar date as `on`, never the UTC date.
const answer = {
  changed: true,
  wish: { id: "w1", status: "bought", boughtAt: "2026-12-21" },
  prefill: {},
  hint: {},
};

/** Buys the wish at `instant` and returns the JSON body that was sent. */
async function sentBody(instant: string): Promise<unknown> {
  vi.stubGlobal("navigator", { onLine: true });
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(instant));
  const fetchFn = vi.fn<typeof fetch>(async () => new Response(JSON.stringify(answer)));
  const r = await buyEquipmentWish("http://api", "tok", "w1", { key: "k", fetchFn });
  expect(r.ok).toBe(true);
  expect(String(fetchFn.mock.calls[0]?.[0])).toBe("http://api/equipment/wishes/w1/buy");
  return JSON.parse(String(fetchFn.mock.calls[0]?.[1]?.body));
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  setProfileTimeZone(null);
});

describe("US-EQU-08 the purchase date that 'Gekauft' sends", () => {
  it("US-EQU-08 sends the local date of the profile zone as `on`, not the UTC date (Auckland, 23:30 UTC)", async () => {
    setProfileTimeZone("Pacific/Auckland");
    expect(await sentBody("2026-12-20T23:30:00Z")).toEqual({ on: "2026-12-21" });
  });

  it("US-EQU-08 the same instant gives the previous local date in another zone (Los Angeles)", async () => {
    setProfileTimeZone("America/Los_Angeles");
    expect(await sentBody("2026-12-20T23:30:00Z")).toEqual({ on: "2026-12-20" });
  });

  it("US-EQU-08 Berlin: 23:30 UTC is 00:30 of the next local day", async () => {
    setProfileTimeZone("Europe/Berlin");
    expect(await sentBody("2026-12-20T23:30:00Z")).toEqual({ on: "2026-12-21" });
  });
});
