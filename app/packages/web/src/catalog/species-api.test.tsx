import { describe, expect, it, vi } from "vitest";
import {
  loadSpecies,
  propose,
  reproposeSpecies,
  searchSpecies,
  searchSpeciesPage,
} from "./species-api";

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

describe("US-BES-01 client of the species API", () => {
  it("searches with bearer token and encoded search text", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => response(200, { species: [{ id: "a1" }] }));
    const r = await searchSpecies("http://api", "tok", "Königin & Co", fetchFn);
    expect(r).toEqual({ ok: true, value: [{ id: "a1" }] });
    expect(String(fetchFn.mock.calls[0]?.[0])).toBe("http://api/species?q=K%C3%B6nigin%20%26%20Co");
    const header = fetchFn.mock.calls[0]?.[1]?.headers as Record<string, string>;
    expect(header["Authorization"]).toBe("Bearer tok");
  });

  it("FR-BES-24 the search page keeps the hits, the flag and the cursor of the next part", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () =>
      response(200, { species: [{ id: "a1" }], more: true, next: "c1" }),
    );
    const r = await searchSpeciesPage("http://api", "tok", { text: "Dra" }, fetchFn);
    expect(r).toEqual({
      ok: true,
      value: { species: [{ id: "a1" }], more: true, next: "c1" },
    });
    expect(String(fetchFn.mock.calls[0]?.[0])).toBe("http://api/species?q=Dra");
  });

  it("FR-BES-24 the filters and the cursor go to the server as parameters; an unset filter sends nothing", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => response(200, { species: [], next: null }));
    await searchSpeciesPage(
      "http://api",
      "tok",
      { text: "a b", difficulty: 2, own: true, uncaught: true, after: "%7B%22x%22%3A1%7D" },
      fetchFn,
    );
    const url = new URL(String(fetchFn.mock.calls[0]?.[0]));
    expect(url.pathname).toBe("/species");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      q: "a b",
      difficulty: "2",
      own: "1",
      uncaught: "1",
      after: "%7B%22x%22%3A1%7D",
    });
    await searchSpeciesPage(
      "http://api",
      "tok",
      { text: "", difficulty: null, own: false, uncaught: false },
      fetchFn,
    );
    expect(String(fetchFn.mock.calls[1]?.[0])).toBe("http://api/species?q=");
  });

  it("loads a species; 404 arrives as an error with code", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () =>
      response(404, { error: { code: "species.not_found", text: "Diese Art gibt es nicht." } }),
    );
    const r = await loadSpecies("http://api", "tok", "x", fetchFn);
    expect(r).toMatchObject({ ok: false, error: { code: "species.not_found" } });
  });

  it("the proposal carries a fresh Idempotency-Key; a duplicate stays an error", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () =>
      response(409, { error: { code: "species.duplicate", text: "Gibt es schon." } }),
    );
    const r = await propose(
      "http://api",
      "tok",
      { latinName: "Aloe" },
      { fetchFn: fetchFn, key: "test-key" },
    );
    expect(r).toMatchObject({ ok: false, error: { code: "species.duplicate" } });
    const init = fetchFn.mock.calls[0]?.[1];
    expect(init?.method).toBe("POST");
    expect((init?.headers as Record<string, string>)["Idempotency-Key"]).toBeTruthy();
  });

  it("US-BES-10 · Q-166 the profile carries whether the keeper can propose it again", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () =>
      response(200, { id: "a1", reviewStatus: "rejected", reproposeAvailable: true }),
    );
    const r = await loadSpecies("http://api", "tok", "a1", fetchFn);
    expect(r).toMatchObject({ ok: true, value: { reproposeAvailable: true } });
  });

  it("US-BES-10 · Q-166 the new proposal is a POST to the repropose route of the species, with the Idempotency-Key and the form as body", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => response(200, { id: "a/1" }));
    const r = await reproposeSpecies(
      "http://api",
      "tok",
      { id: "a/1", input: { latinName: "Aloe vera" } },
      { fetchFn, key: "key-1" },
    );
    expect(r).toEqual({ ok: true, value: { id: "a/1" } });
    expect(String(fetchFn.mock.calls[0]?.[0])).toBe("http://api/species/a%2F1/repropose");
    const init = fetchFn.mock.calls[0]?.[1];
    expect(init?.method).toBe("POST");
    expect((init?.headers as Record<string, string>)["Idempotency-Key"]).toBe("key-1");
    expect(JSON.parse(String(init?.body))).toEqual({ latinName: "Aloe vera" });
  });

  it("US-BES-10 · Q-166 a species that is not rejected arrives as an error with its code", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () =>
      response(409, { error: { code: "review.not_rejected", text: "roh" } }),
    );
    const r = await reproposeSpecies(
      "http://api",
      "tok",
      { id: "a1", input: {} },
      { fetchFn, key: "key-2" },
    );
    expect(r).toMatchObject({ ok: false, error: { code: "review.not_rejected" } });
  });
});
