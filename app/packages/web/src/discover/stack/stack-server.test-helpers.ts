import type { NoSuggestions, Suggestion, ZoneFilter } from "@pflanzendex/core";
import { fireEvent } from "@testing-library/react";
import { vi } from "vitest";

// A server of "Entdecken" for the tests (US-ENT-12): it reads new cards besides those in `hold`, keeps the decisions and
// takes them back, the way the real routes do. A test can override one of the three calls, for a refusal or a slow answer.

export const API = "http://api";
export const token = async () => "tok";

export function suggestion(species: string, extra: Partial<Suggestion> = {}): Suggestion {
  return {
    species,
    germanName: null,
    summary: "Ein Text.",
    summaryLanguage: "de",
    family: null,
    lightZone: null,
    difficulty: null,
    imageUrl: null,
    sourceUrl: null,
    attributes: {
      humidity: null,
      minTemperature: null,
      toxicToPets: null,
      growthSize: null,
      lightDescription: null,
    },
    reasons: ["Diese Art hast du noch nicht gefangen."],
    exploration: false,
    ...extra,
  };
}

/** `count` cards "Art 01", "Art 02", … */
export const cardsNamed = (count: number): Suggestion[] =>
  Array.from({ length: count }, (_, i) => suggestion(`Art ${String(i + 1).padStart(2, "0")}`));

export const ALL_DECIDED: NoSuggestions = {
  reason: "all_decided",
  text: "Keine neuen Vorschläge: Du besitzt alle Arten des Katalogs oder hast dich schon entschieden.",
  nextAction: "Schlage eine neue Art für den Katalog vor.",
};

export const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

export const refusal = (status: number, code: string) =>
  response(status, { error: { code, text: "roher Text des Servers" } });

export interface Posted {
  readonly species: string;
  readonly decision: string;
  readonly key: string | null;
}

export interface ServerOverrides {
  readonly read?: (url: URL) => Promise<Response> | undefined;
  readonly decide?: (body: Posted) => Promise<Response> | undefined;
  readonly undo?: (species: string) => Promise<Response> | undefined;
  readonly empty?: NoSuggestions;
  readonly zoneFilter?: ZoneFilter;
}

/** Stubs `fetch` with a server over `cards`, in their order; what was asked and written is kept for the test. */
export function stackServer(cards: readonly Suggestion[], over: ServerOverrides = {}) {
  const decided = new Set<string>();
  const reads: URL[] = [];
  const posts: Posted[] = [];
  const undos: string[] = [];
  const read = (url: URL) => {
    const open = cards.filter((c) => !decided.has(c.species));
    const hold = url.searchParams.getAll("hold");
    const fresh = open.filter((c) => !hold.includes(c.species));
    return response(200, {
      suggestions: fresh.slice(0, Number(url.searchParams.get("limit"))),
      empty: open.length === 0 ? (over.empty ?? ALL_DECIDED) : null,
      zoneFilter: over.zoneFilter ?? null,
      more: fresh.length > 0,
    });
  };
  const fetchFn = vi.fn<typeof fetch>((url, init) => {
    const u = new URL(String(url));
    if (u.pathname === "/discover/suggestions") {
      reads.push(u);
      return over.read?.(u) ?? read(u);
    }
    const body = JSON.parse(String(init?.body)) as { species: string; decision: string };
    if (u.pathname === "/discover/decisions/undo") {
      undos.push(body.species);
      const own = over.undo?.(body.species);
      if (own) return own;
      decided.delete(body.species);
      return response(200, { undone: true });
    }
    const posted = { ...body, key: new Headers(init?.headers).get("Idempotency-Key") };
    posts.push(posted);
    const own = over.decide?.(posted);
    if (own) return own;
    decided.add(body.species);
    return response(200, { decision: body.decision, saved: true });
  });
  vi.stubGlobal("fetch", fetchFn);
  return { fetchFn, reads, posts, undos, decided };
}

/** A promise the test ends when it likes: an answer that is slow. */
export function slow<T = Response>() {
  let end!: (value: T) => void;
  const promise = new Promise<T>((resolve) => {
    end = resolve;
  });
  return { promise, end };
}

/** jsdom measures nothing: a card is 300 px wide, so a swipe has a threshold. Returns the undo. */
export function measuredCards() {
  Object.defineProperty(HTMLElement.prototype, "clientWidth", {
    configurable: true,
    get: () => 300,
  });
  return () => {
    delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth;
  };
}

/** A drag by `dx` and `dy` px on `target`, released there. */
export function drag(target: Element, dx: number, dy: number) {
  const from = { clientX: 300, clientY: 300 };
  const to = { clientX: 300 + dx, clientY: 300 + dy };
  fireEvent.pointerDown(target, from);
  fireEvent.pointerMove(target, to);
  fireEvent.pointerUp(target, to);
}
