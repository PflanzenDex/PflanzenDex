// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { SpeciesPage } from "./species-page";

// The catalog browses every species in parts of the server (FR-BES-24): the next part loads while the keeper scrolls, the
// filters run on the server, a failed part keeps the loaded rows and offers a retry (P-10). The tests drive the real page
// against a fake server and a fake IntersectionObserver, so the test decides when "the end of the list comes near".

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

const row = (id: string, difficulty = 2) => ({
  id,
  latinName: `Species ${id}`,
  germanName: null,
  familyGerman: null,
  familyLatin: null,
  difficulty,
  reviewStatus: "reviewed",
  own: false,
  hit: null,
  thumbnail: null,
});
const part = (ids: string[], next: string | null, difficulty = 2) =>
  response(200, { species: ids.map((id) => row(id, difficulty)), more: next !== null, next });
const FAILED = () => response(500, { error: { code: "system.unexpected", text: "roh" } });

/** The server of the species search: `answer` gets each request and the number of requests so far. */
function serve(answer: (u: URL, n: number) => Promise<Response>) {
  const calls: URL[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url) => {
      const u = new URL(String(url));
      if (u.pathname !== "/species") return response(200, {});
      calls.push(u);
      return answer(u, calls.length);
    }),
  );
  return calls;
}

/** Every observer the list has made; `reachEnd` tells all of them that the end of the list came near. */
const watching: { callback: IntersectionObserverCallback; node: Element; self: unknown }[] = [];
class FakeIntersectionObserver {
  private readonly callback: IntersectionObserverCallback;
  constructor(callback: IntersectionObserverCallback) {
    this.callback = callback;
  }
  observe(node: Element) {
    watching.push({ callback: this.callback, node, self: this });
  }
  unobserve() {}
  disconnect() {
    for (let i = watching.length - 1; i >= 0; i--)
      if (watching[i]?.self === this) watching.splice(i, 1);
  }
  takeRecords() {
    return [];
  }
}
const reachEnd = () =>
  act(() => {
    for (const w of [...watching])
      w.callback(
        [{ isIntersecting: true, target: w.node } as IntersectionObserverEntry],
        w.self as IntersectionObserver,
      );
  });

function Address() {
  const l = useLocation();
  return <output data-testid="address">{l.pathname + l.search}</output>;
}
const address = () => screen.getByTestId("address").textContent;

const base = { api: "http://api", token: async () => "tok", onChoose: vi.fn() };
const page = (at = "/discover?view=catalog", quickFilters = false) => (
  <MemoryRouter initialEntries={[at]}>
    <Routes>
      <Route path="/discover" element={<SpeciesPage {...base} quickFilters={quickFilters} />} />
    </Routes>
    <Address />
  </MemoryRouter>
);

const listed = () =>
  screen
    .queryAllByRole("button", { name: /^Species / })
    .map((b) => /Species (\w+)/.exec(b.textContent ?? "")?.[1]);
const CAP = /Mehr als \d+ Treffer|Suche genauer/;

beforeAll(() => {
  Element.prototype.setPointerCapture ??= () => undefined;
  Element.prototype.releasePointerCapture ??= () => undefined;
});
beforeEach(() => {
  setViewportWidth(360);
  watching.length = 0;
  vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("FR-BES-24 the catalog without a text loads the next part while the keeper scrolls", () => {
  it("FR-BES-24 the first part comes alone; the part after it is asked for with the cursor of the first when the end of the list comes near, and nothing after the last part", async () => {
    const calls = serve(async (u) =>
      u.searchParams.get("after") === "c1"
        ? part(["b1", "b2"], null)
        : part(["a1", "a2", "a3"], "c1"),
    );
    render(page());
    await waitFor(() => expect(listed()).toEqual(["a1", "a2", "a3"]));
    expect(calls).toHaveLength(1);
    expect(calls[0]?.searchParams.get("q")).toBe("");
    expect(calls[0]?.searchParams.has("after")).toBe(false);
    reachEnd();
    await waitFor(() => expect(listed()).toEqual(["a1", "a2", "a3", "b1", "b2"]));
    expect(calls).toHaveLength(2);
    expect(calls[1]?.searchParams.get("after")).toBe("c1");
    expect(calls[1]?.searchParams.get("q")).toBe("");
    reachEnd();
    expect(calls).toHaveLength(2);
    expect(screen.queryByText(CAP)).toBeNull();
  });

  it("FR-BES-24 the text of the answer is not a cap: the page never says Mehr als 50 Treffer, not even for an answer that says more", async () => {
    const calls = serve(async () => response(200, { species: [row("a1")], more: true }));
    render(page());
    await waitFor(() => expect(listed()).toEqual(["a1"]));
    reachEnd();
    expect(screen.queryByText(CAP)).toBeNull();
    expect(calls).toHaveLength(1);
  });
});

describe("FR-BES-24 a typed search pages like the browse", () => {
  it("FR-BES-24 the same text goes with every part of the search, and a new text starts at the first part", async () => {
    const calls = serve(async (u) => {
      const q = u.searchParams.get("q");
      if (q === "Dra" && u.searchParams.get("after") === "d1") return part(["d3"], null);
      if (q === "Dra") return part(["d1", "d2"], "d1");
      return part(["a1"], null);
    });
    render(page());
    await waitFor(() => expect(listed()).toEqual(["a1"]));
    await userEvent.type(screen.getByRole("searchbox"), "Dra");
    await waitFor(() => expect(listed()).toEqual(["d1", "d2"]), { timeout: 3000 });
    reachEnd();
    await waitFor(() => expect(listed()).toEqual(["d1", "d2", "d3"]));
    const typed = calls.filter((u) => u.searchParams.get("q") === "Dra");
    expect(typed.map((u) => u.searchParams.get("after"))).toEqual([null, "d1"]);
  });
});

describe("FR-BES-24 the filters run on the server, the answer is not filtered again", () => {
  it("FR-BES-24 difficulty, own and uncaught of the address go to the server with the first part; a hit of another difficulty stays in the list", async () => {
    const calls = serve(async () => part(["x1", "x2"], null, 3));
    render(page("/discover?view=catalog&difficulty=2&own=1&uncaught=1", true));
    await waitFor(() => expect(listed()).toEqual(["x1", "x2"]));
    const first = calls[0]?.searchParams;
    expect(first?.get("difficulty")).toBe("2");
    expect(first?.get("own")).toBe("1");
    expect(first?.get("uncaught")).toBe("1");
    expect(calls.every((u) => u.searchParams.get("difficulty") === "2")).toBe(true);
  });

  it("FR-BES-24 a quick filter chip asks the server for the first part of the new filter, with no cursor of the old list", async () => {
    const calls = serve(async (u) => {
      if (u.searchParams.get("difficulty") === "1") return part(["e1"], null, 1);
      return u.searchParams.get("after") === "c1" ? part(["b1"], null) : part(["a1", "a2"], "c1");
    });
    render(page("/discover?view=catalog", true));
    await waitFor(() => expect(listed()).toEqual(["a1", "a2"]));
    reachEnd();
    await waitFor(() => expect(listed()).toEqual(["a1", "a2", "b1"]));
    await userEvent.click(screen.getByRole("button", { name: "Leicht" }));
    expect(address()).toBe("/discover?view=catalog&difficulty=1");
    await waitFor(() => expect(listed()).toEqual(["e1"]));
    const last = calls.at(-1)?.searchParams;
    expect(last?.get("difficulty")).toBe("1");
    expect(last?.has("after")).toBe(false);
  });

  it("FR-BES-24 the filters send nothing that is not chosen", async () => {
    const calls = serve(async () => part(["a1"], null));
    render(page());
    await waitFor(() => expect(listed()).toEqual(["a1"]));
    for (const name of ["difficulty", "own", "uncaught", "after"])
      expect(calls[0]?.searchParams.has(name), name).toBe(false);
  });

  it("FR-BES-24 Keine Art passt zu den Filtern shows only from a complete answer, never while the answer is on its way; the reset asks for the unfiltered list", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((done) => {
      release = done;
    });
    const calls = serve(async (u) => {
      if (!u.searchParams.has("own")) return part(["a1"], null);
      await gate;
      return part([], null);
    });
    render(page("/discover?view=catalog&own=1"));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(screen.queryByText("Keine Art passt zu den Filtern")).toBeNull();
    release();
    expect(await screen.findByText("Keine Art passt zu den Filtern")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Filter zurücksetzen" }));
    expect(address()).toBe("/discover?view=catalog");
    await waitFor(() => expect(listed()).toEqual(["a1"]));
    expect(screen.queryByText("Keine Art passt zu den Filtern")).toBeNull();
  });
});

describe("FR-BES-24 · P-10 a part that fails keeps the loaded rows and offers a retry", () => {
  it("FR-BES-24 · P-10 the failed second part shows the retry row under the first rows; Erneut versuchen asks the same cursor again and the rows follow", async () => {
    let second = 0;
    const calls = serve(async (u) => {
      if (u.searchParams.get("after") !== "c1") return part(["a1", "a2", "a3"], "c1");
      second += 1;
      return second === 1 ? FAILED() : part(["b1", "b2"], null);
    });
    render(page());
    await waitFor(() => expect(listed()).toEqual(["a1", "a2", "a3"]));
    reachEnd();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Der Rest konnte nicht geladen werden.");
    expect(alert.textContent).not.toContain("roh");
    expect(listed()).toEqual(["a1", "a2", "a3"]);
    const asked = calls.length;
    reachEnd();
    expect(calls).toHaveLength(asked);
    await userEvent.click(screen.getByRole("button", { name: "Erneut versuchen" }));
    await waitFor(() => expect(listed()).toEqual(["a1", "a2", "a3", "b1", "b2"]));
    expect(calls.at(-1)?.searchParams.get("after")).toBe("c1");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("FR-BES-24 · P-10 a failed first part says so, with a retry, and no rows and no empty-catalog text stand in its place", async () => {
    let first = 0;
    serve(async () => {
      first += 1;
      return first === 1 ? FAILED() : part(["a1"], null);
    });
    render(page());
    const retry = await screen.findByRole("button", { name: /erneut|Nochmal|versuchen/i });
    expect(screen.queryByText("Der gemeinsame Katalog ist noch leer")).toBeNull();
    expect(listed()).toEqual([]);
    await userEvent.click(retry);
    await waitFor(() => expect(listed()).toEqual(["a1"]));
  });
});
