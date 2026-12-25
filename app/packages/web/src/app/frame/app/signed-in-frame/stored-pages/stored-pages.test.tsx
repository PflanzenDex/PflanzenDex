// @vitest-environment jsdom
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createQueryClient, NETWORK_DOWN } from "@/shared/request/query-client";
import { useRequest } from "@/shared/request/use-request";
import { shapeOf } from "@/shared/request/stored-answers/families";
import { installStoredAnswers } from "@/shared/request/stored-answers/stored-answers";
import { clearAnswers, writeAnswer } from "@/shared/request/stored-answers/store";
import { ChunkErrorBoundary } from "@/shared/platform/routing/route-boundary/route-boundary";
import { fakeIndexedDb } from "@/shared/testing/indexed-db-mock";
import { captureExpectedErrors } from "@/shared/testing/test-setup/expected-errors";
import { StoredPages } from "./stored-pages";

// One device for the file: the store keeps its connection.
const db = fakeIndexedDb();
const KEY = ["collection", "overview"];
const token = async () => "tok";
const offline = async () => ({
  ok: false as const,
  error: { code: NETWORK_DOWN, text: "Keine Verbindung" },
});

/** A page that reads a list of plants and cannot show an answer without one. */
function Page() {
  const r = useRequest<{ plants: string[] }>({ queryKey: KEY, token, load: offline });
  if (!r.value) return <p>{r.status === "error" ? "Nicht geladen" : "Lädt"}</p>;
  return (
    <ul>
      {r.value.plants.map((plant) => (
        <li key={plant}>{plant}</li>
      ))}
    </ul>
  );
}

const Broken = (): never => {
  throw new Error("a bug of the page");
};

const CHUNK_ERROR = "Failed to fetch dynamically imported module: /assets/part.js";

/** A page that shows its stored copy and then asks for a part of the app that does not arrive. */
function Partial() {
  const r = useRequest<{ plants: string[] }>({ queryKey: KEY, token, load: offline });
  if (!r.value) return null;
  throw new TypeError(CHUNK_ERROR);
}

const show = (client: QueryClient, page: React.ReactNode) =>
  render(
    <QueryClientProvider client={client}>
      <ChunkErrorBoundary resetKey="a">
        <StoredPages resetKey="a">{page}</StoredPages>
      </ChunkErrorBoundary>
    </QueryClientProvider>,
  );

const stored = (hash: string, data: unknown) =>
  writeAnswer(
    { sub: "keeper", hash, data, at: 1, shape: shapeOf(JSON.parse(hash) as string[]) ?? 0 },
    () => true,
  );

let client: QueryClient;
beforeEach(async () => {
  vi.stubGlobal("indexedDB", db.factory);
  localStorage.setItem("oidc.user:issuer:web", JSON.stringify({ profile: { sub: "keeper" } }));
  await clearAnswers();
  client = createQueryClient();
  installStoredAnswers(client);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("US-QS-30 a stored answer that a page cannot show", () => {
  it("US-QS-30 is dropped, and the page shows its normal state without a network", async () => {
    captureExpectedErrors("reading 'map'");
    await stored(JSON.stringify(KEY), { names: "no list" });
    await stored(JSON.stringify(["wishlist", "candidates"]), "kept");
    show(client, <Page />);
    expect(await screen.findByText("Nicht geladen")).toBeTruthy();
    await waitFor(() => expect(db.rows().map((r) => r["data"])).toEqual(["kept"]));
  });

  it("US-QS-30 a part of the app that cannot load drops no copy", async () => {
    captureExpectedErrors("dynamically imported module");
    await stored(JSON.stringify(KEY), { plants: ["Monstera"] });
    show(client, <Partial />);
    expect(await screen.findByRole("button", { name: "Erneut versuchen" })).toBeTruthy();
    expect(db.rows()).toHaveLength(1);
  });

  it("US-QS-30 a failure without a stored answer goes to the boundary of the routes", async () => {
    captureExpectedErrors("a bug of the page");
    show(client, <Broken />);
    expect(await screen.findByRole("button", { name: "Erneut versuchen" })).toBeTruthy();
  });
});
