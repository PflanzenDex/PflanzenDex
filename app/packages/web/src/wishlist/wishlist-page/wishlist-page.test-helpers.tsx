import type { ReactElement } from "react";
import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { vi } from "vitest";

// The layers are dialogs and drawers; jsdom lacks pointer capture, which they use.
Element.prototype.setPointerCapture ??= () => undefined;
Element.prototype.releasePointerCapture ??= () => undefined;

/** The fixtures and fakes of the wishlist page tests (US-QS-32): one server, the rows, and the router the pages live in. */
export const token = async () => "tok";

/** Renders in a router, because layers and pages live in the address (US-QS-22, F-0163); `url` opens a page or a layer. */
export const view = (ui: ReactElement, url = "/") =>
  render(<MemoryRouter initialEntries={[url]}>{ui}</MemoryRouter>);

export const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

export const zones = [
  { zoneId: "z2", name: "Zone 2", count: 3 },
  { zoneId: "z3", name: "Zone 3", count: 1 },
];

export const candidate = (extra: Record<string, unknown> = {}) => ({
  id: "w1",
  name: "Calathea orbifolia",
  german: "Korbmarante",
  title: "Korbmarante (Calathea orbifolia)",
  zone: { id: "z3", name: "Zone 3" },
  stock: 1,
  zoneText: "Zone 3 — 1 Pflanze",
  difficulty: 2,
  reasoning: "Mag gleichmäßig feuchte Erde.",
  image: { url: "https://upload.example/c.jpg", source: "Wikimedia Commons" },
  priority: {
    kind: "thinnest",
    text: "Die Zone mit den wenigsten Pflanzen (1): hier ist am meisten Platz.",
  },
  ...extra,
});

/** A wish without a target zone: it has no rank and sits in the last section (F-0162). */
export const withoutZone = (id: string, name: string) =>
  candidate({
    id,
    name,
    german: null,
    title: name,
    zone: null,
    zoneText: "Ziel-Lichtzone unbekannt",
    difficulty: null,
    reasoning: null,
    image: null,
    priority: { kind: "zone_unknown", text: "Ohne Zone zählt der Wunsch nicht mit." },
  });

export const list = (
  candidates: unknown[],
  over: Record<string, unknown> = {},
  hint: { text: string; nextAction: string | null } = {
    text: "Als Nächstes dran: Korbmarante.",
    nextAction: null,
  },
) => ({
  candidates,
  zones,
  hint,
  duplicates: [],
  unfit: [],
  duplicateHint: null,
  replenishment: {
    buffer: 2,
    zones: [],
    discoverZone: null,
    actions: { discover: false, suggestions: false },
    nextAction: null,
  },
  ...over,
});

export const NONE_BOUGHT = {
  bought: [],
  hint: { text: "Noch kein Wunsch ist als gekauft vermerkt.", nextAction: "Tippe auf „Gekauft“." },
};
export const NONE_DISCARDED = {
  discarded: [],
  hint: { text: "Kein Wunsch ist verworfen.", nextAction: "Tippe auf „Wunsch verwerfen“." },
};

/** Answers what no stub knows: the discarded list empty, the friends switch off, everything else missing. */
export const fallback = (url: unknown) =>
  String(url).endsWith("/wishes/discarded")
    ? response(200, NONE_DISCARDED)
    : String(url).endsWith("/wishes/bought")
      ? response(200, NONE_BOUGHT)
      : String(url).endsWith("/wishes/visible-to-friends")
        ? response(200, { wishIds: [] })
        : response(404, {});

/** The histories of bought and discarded wishes are loaded with the list; this answers them for stubs that know one body. */
export const boughtOr = (url: unknown, body: unknown) =>
  response(
    200,
    String(url).endsWith("/wishes/bought")
      ? NONE_BOUGHT
      : String(url).endsWith("/wishes/discarded")
        ? NONE_DISCARDED
        : body,
  );

/**
 * A server that serves `initial` as the list; a POST of a wish goes through `post`, and a saved wish replaces the list with
 * one new wish, so the reload shows it.
 */
export function fakeServer(initial: unknown, post?: () => Promise<Response>) {
  let current = initial;
  const fetchFn = vi.fn<typeof fetch>(async (url, init) => {
    const path = new URL(String(url)).pathname;
    if (path === "/wishes/candidates") return response(200, current);
    if (path === "/species")
      return response(200, {
        species: [{ id: "sp9", latinName: "Epipremnum aureum", germanName: "Efeutute" }],
        more: false,
      });
    if (path === "/wishes/bought") return response(200, NONE_BOUGHT);
    if (path === "/wishes" && init?.method === "POST" && post) {
      const r = await post();
      if (r.ok)
        current = list([
          candidate({
            id: "w2",
            name: "Epipremnum aureum",
            german: "Efeutute",
            title: "Efeutute (Epipremnum aureum)",
          }),
        ]);
      return r;
    }
    return fallback(url);
  });
  vi.stubGlobal("fetch", fetchFn);
  return fetchFn;
}
