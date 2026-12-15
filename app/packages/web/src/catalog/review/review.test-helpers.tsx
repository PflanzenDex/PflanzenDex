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
      reviewedBy: null,
      createdAt: "2026-10-07T08:00:00Z",
      mergedInto: null,
    },
    species: species({ id: `s-${id}`, ...content }),
    aiCreated: false,
    issues: [],
    similar: [],
    nearSpelling: [],
    history: [],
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

/**
 * Stubs the API: `GET /review`, `GET /review/decided` and every `POST`, which it records with its Idempotency-Key. After an
 * accepted write the open list is empty, as the server would show it.
 */
export function server(
  initial: ReviewList,
  write: (path: string) => Promise<Response> = () => response(200, {}),
  decided: DecidedList = decidedList([]),
) {
  const posts: Posted[] = [];
  let current = initial;
  const fetchFn = vi.fn<typeof fetch>(async (url, init) => {
    const path = new URL(String(url)).pathname;
    const get = (init?.method ?? "GET") === "GET";
    if (path === "/review" && get) return response(200, current);
    if (path === "/review/decided" && get) return response(200, decided);
    if (init?.method === "POST") {
      posts.push({
        path,
        body: JSON.parse(String(init.body)) as Record<string, unknown>,
        key: (init.headers as Record<string, string>)["Idempotency-Key"],
      });
      const answer = await write(path);
      if (answer.ok) current = list([], 0);
      return answer;
    }
    return response(404, {});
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
