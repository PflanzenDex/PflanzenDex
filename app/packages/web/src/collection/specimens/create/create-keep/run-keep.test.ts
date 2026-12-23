// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import type { Specimen } from "@pflanzendex/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useRepeatKey } from "@/shared/data";
import { runKeep } from "./run-keep";

// US-QS-03 (#2461): "Änderung sichern" runs the setters of the changed fields one after the other, each with its own key, and
// returns the plant as the last setter left it. The server is simulated: each setter answers the plant with its field changed.
const saved = (over: Partial<Specimen> = {}) =>
  ({
    id: "new-1",
    speciesId: "a1",
    name: "Bogenhanf",
    marker: null,
    locationId: null,
    status: "plant",
    caughtAt: "2026-02-01",
    lightZoneId: null,
    ...over,
  }) as Specimen;

type Call = { path: string; body: Record<string, unknown>; key: string | undefined };

/** The setters of the plant: a light zone and a catch date; each answers the whole plant with its field set. */
function fakeServer(start: Specimen) {
  const calls: Call[] = [];
  let plant = start;
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const path = new URL(String(url)).pathname;
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      const key = (init?.headers as Record<string, string>)["Idempotency-Key"];
      calls.push({ path, body, key });
      if (path.endsWith("/light-zone"))
        plant = { ...plant, lightZoneId: body["lightZoneId"] as string | null };
      if (path.endsWith("/catch-date")) plant = { ...plant, caughtAt: body["catchDate"] as string };
      return new Response(JSON.stringify(plant), { status: 200 });
    }),
  );
  return calls;
}

/** The keys of the repeat guard as the page has them (the hook's own run, so each setter gets its fresh key). */
function keysOfPage() {
  const { result, unmount } = renderHook(() => useRepeatKey());
  return { keys: result.current, unmount };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("US-QS-03 Änderung sichern: the setters of the changed fields", () => {
  it("US-QS-03 a changed light zone and catch date go to their setters, each with its own key, and the plant is the one the last setter answered", async () => {
    const calls = fakeServer(saved());
    const { keys, unmount } = keysOfPage();
    const result = await runKeep({ api: "http://api", token: "tok", keys }, saved(), [
      { field: "lightZone", lightZoneId: "z2" },
      { field: "catchDate", catchDate: "2026-03-01" },
    ]);
    unmount();
    expect(result).toEqual({
      ok: true,
      latest: saved({ lightZoneId: "z2", caughtAt: "2026-03-01" }),
    });
    expect(calls.map((c) => [c.path, c.body["lightZoneId"] ?? c.body["catchDate"]])).toEqual([
      ["/specimens/new-1/light-zone", "z2"],
      ["/specimens/new-1/catch-date", "2026-03-01"],
    ]);
    expect(calls[0]?.key).toBeTruthy();
    expect(calls[1]?.key).toBeTruthy();
    expect(calls[0]?.key).not.toBe(calls[1]?.key);
  });

  it("US-QS-03 a light zone the keeper takes back to the derived one is sent as null, and the plant keeps no own zone", async () => {
    const calls = fakeServer(saved({ lightZoneId: "z2" }));
    const { keys, unmount } = keysOfPage();
    const result = await runKeep(
      { api: "http://api", token: "tok", keys },
      saved({ lightZoneId: "z2" }),
      [{ field: "lightZone", lightZoneId: null }],
    );
    unmount();
    expect(calls.map((c) => c.body)).toEqual([{ lightZoneId: null }]);
    expect(result).toEqual({ ok: true, latest: saved({ lightZoneId: null }) });
  });
});
