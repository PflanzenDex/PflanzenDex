import type { DecidedEntry, DecidedList, ReviewEntry, ReviewList } from "@pflanzendex/core";
import { screen } from "@testing-library/react";
import { useLocation } from "react-router";
import { vi } from "vitest";

/** The fixtures and the fake server of the review tests (US-BES-10): the list, the case page and the decided cases. */
export const NOW = Date.parse("2026-10-10T12:00:00Z");
export const token = async () => "tok";
export const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

export const species = (over: Record<string, unknown> = {}) => ({
  id: "s1",
  latinName: "Echeveria elegans",
  genus: "Echeveria",
  epithet: "elegans",
  cultivar: null,
  germanName: null,
  englishName: null,
  synonyms: [],
  familyGerman: null,
  familyLatin: null,
  difficulty: 2,
  standardLevel: 3,
  lightDemandLux: 40000,
  dormancyFrom: "11-01",
  dormancyUntil: "02-15",
  locationHint: null,
  growthMeasure: "rosette_diameter",
  etiolationSigns: "Rosette streckt sich.",
  wateringHint: null,
  substrate: null,
  pruning: null,
  growthHacks: null,
  successCriteria: "Dichte Rosette.",
  botanicalStory: null,
  source: "RHS",
  reviewStatus: "proposal",
  createdBy: "user",
  own: false,
  version: 1,
  ...over,
});

/** One review case; `status` `curated` is an approved operator batch, anything else an open proposal. */
export const entry = (
  over: Partial<ReviewEntry> = {},
  status = "proposal",
  id = "c1",
  content: Record<string, unknown> = {},
): ReviewEntry =>
  ({
    reviewCase: {
      id,
      creatorId: "u1",
      objectKind: "species",
      objectId: `s-${id}`,
      status,
      reason: null,
      createdAt: "2026-10-07T08:00:00Z",
      mergedInto: null,
    },
    species: species({ id: `s-${id}`, ...content }),
    aiCreated: false,
    issues: [],
    similar: [],
    nearSpelling: [],
    history: [],
    tradeNames: [],
    ...over,
  }) as ReviewEntry;

export const list = (
  entries: ReviewEntry[],
  open = entries.filter((e) => e.reviewCase.status !== "curated").length,
  duplicates: ReviewList["duplicates"] = [],
): ReviewList => ({
  open,
  oldestOpenAt: open > 0 ? "2026-10-07T08:00:00Z" : null,
  entries,
  duplicates,
});

/** One decided case as the server sends it (newest first); `decidedAt` is a UTC instant. */
export const decidedEntry = (over: Partial<DecidedEntry> = {}): DecidedEntry => ({
  id: "d1",
  decision: "approved",
  decidedAt: "2026-10-09T10:00:00Z",
  latinName: "Aloe vera",
  latinNameState: "known",
  reason: null,
  mergedInto: null,
  ...over,
});
export const decidedList = (entries: DecidedEntry[], more = false): DecidedList => ({
  entries,
  more,
});

export type Posted = { path: string; body: Record<string, unknown>; key: string | undefined };

/** An open trade-name proposal as the review list of corrections returns it (US-VAR-01). */
export const tradeName = (over: Record<string, unknown> = {}) => ({
  id: "t1",
  speciesId: "s9",
  latinName: "Monstera deliciosa 'Thai Constellation'",
  field: "tradeName",
  oldValue: null,
  proposedValue: "Thai Constellation Gold",
  reason: "Etikett im Gartencenter",
  source: null,
  status: "open",
  createdAt: "2026-10-08T08:00:00Z",
  decidedAt: null,
  decisionReason: null,
  confirmations: 0,
  disputes: 0,
  currentValue: null,
  duplicates: [],
  ...over,
});

/**
 * Stubs the API: `GET /review`, `GET /review/decided`, `GET /catalog/corrections` and every `POST`, which it records with
 * its Idempotency-Key. After an accepted write the open list is empty, as the server would show it; a decided correction
 * leaves the list of corrections only.
 */
export function server(
  initial: ReviewList,
  write: (path: string) => Promise<Response> = () => response(200, {}),
  decided: DecidedList = decidedList([]),
  corrections: readonly ReturnType<typeof tradeName>[] = [],
) {
  const posts: Posted[] = [];
  let current = initial;
  let open = corrections;
  const read = (path: string) => {
    if (path === "/review") return response(200, current);
    if (path === "/review/decided") return response(200, decided);
    if (path === "/catalog/corrections") return response(200, { open: open.length, entries: open });
    return response(404, {});
  };
  const record = async (path: string, init: RequestInit) => {
    posts.push({
      path,
      body: JSON.parse(String(init.body ?? "{}")) as Record<string, unknown>,
      key: (init.headers as Record<string, string>)["Idempotency-Key"],
    });
    const answer = await write(path);
    const correction = /^\/catalog\/corrections\/([^/]+)\//.exec(path)?.[1];
    if (answer.ok && correction) open = open.filter((c) => c.id !== correction);
    else if (answer.ok) current = list([], 0);
    return answer;
  };
  const fetchFn = vi.fn<typeof fetch>(async (url, init) => {
    const path = new URL(String(url)).pathname;
    if (init?.method === "POST") return record(path, init);
    return (init?.method ?? "GET") === "GET" ? read(path) : response(404, {});
  });
  vi.stubGlobal("fetch", fetchFn);
  return { posts, fetchFn };
}

/** The address of the router and the `keepFocus` flag of its state, for the tests that read where a page led. */
export function Address() {
  const l = useLocation();
  return (
    <span data-testid="address" data-keep-focus={String(l.state?.keepFocus === true)}>
      {l.pathname + l.search}
    </span>
  );
}
export const address = () => screen.getByTestId("address").textContent ?? "";
