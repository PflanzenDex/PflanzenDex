import { describe, expect, it, vi } from "vitest";
import { createWrite, loadDerivation, loadLightOverview, loadLocationUsers } from "./light-api";

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

describe("US-LIC-05 client of the light API", () => {
  it("US-LIC-03 loads the light overview with bearer token", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => response(200, { rows: [] }));
    const r = await loadLightOverview("http://api", "tok", fetchFn as unknown as typeof fetch);
    expect(r).toEqual({ ok: true, value: { rows: [] } });
    expect(String(fetchFn.mock.calls[0]?.[0])).toBe("http://api/specimens/light-overview");
    const header = fetchFn.mock.calls[0]?.[1]?.headers as Record<string, string>;
    expect(header["Authorization"]).toBe("Bearer tok");
  });

  it("US-LIC-05 reads what stands at a location from its own route, with the bearer token", async () => {
    const users = [{ kind: "specimen", id: "p1", name: "Monstera" }];
    const fetchFn = vi.fn<typeof fetch>(async () => response(200, { users }));
    const r = await loadLocationUsers(
      "http://api",
      "tok",
      "s1",
      fetchFn as unknown as typeof fetch,
    );
    expect(r).toEqual({ ok: true, value: users });
    expect(String(fetchFn.mock.calls[0]?.[0])).toBe("http://api/locations/s1/users");
    const header = fetchFn.mock.calls[0]?.[1]?.headers as Record<string, string>;
    expect(header["Authorization"]).toBe("Bearer tok");
  });

  it("US-QS-03 writing sends the key of its action: two sends of one action carry that key", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => response(201, { id: "z" }));
    const write = createWrite("http://api", "tok", {
      key: "action-1",
      fetchFn: fetchFn as unknown as typeof fetch,
    });
    await write("POST", "/light-zones", { name: "A" });
    await write("POST", "/light-zones", { name: "A" });
    const key = fetchFn.mock.calls.map(
      (a) =>
        ((a as unknown[])[1] as { headers: Record<string, string> }).headers["Idempotency-Key"],
    );
    expect(key).toEqual(["action-1", "action-1"]);
  });

  it("passes on the server's error together with the users of the zone", async () => {
    const error = {
      code: "light_zone.in_use",
      text: "Genutzt",
      data: [{ kind: "location", id: "s", name: "Regal" }],
    };
    const write = createWrite("http://api", "t", {
      key: "k",
      fetchFn: (async () => response(409, { error })) as unknown as typeof fetch,
    });
    expect(await write("DELETE", "/light-zones/z")).toEqual({ ok: false, error });
  });

  it("an unreachable server is reported understandably, nothing is shown half-way", async () => {
    const fetchFn = (async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    const r = await loadLightOverview("http://api", "t", fetchFn);
    expect(!r.ok && r.error.code).toBe("network.not_reachable");
  });
});

describe("US-LIC-01 Ableitung laden", () => {
  it("calls the derivation with the details of the species", async () => {
    const fetchFn = vi.fn(
      async () => new Response(JSON.stringify({ kind: "unknown", reason: "no_need" })),
    );
    const r = await loadDerivation(
      "/api",
      "t",
      { lightDemandLux: 15000, standardLevel: 2, softLeaf: true },
      fetchFn as unknown as typeof fetch,
    );
    expect(r.ok).toBe(true);
    expect(String((fetchFn.mock.calls[0] as unknown[])[0])).toBe(
      "/api/light-zones/derivation?lightDemandLux=15000&standardLevel=2&softLeaf=true",
    );
  });
});
