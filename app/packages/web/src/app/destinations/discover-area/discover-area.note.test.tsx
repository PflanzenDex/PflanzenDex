// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClientProvider } from "@tanstack/react-query";
import { FeaturesProvider, createQueryClient } from "@/shared/data";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { prefetchHints } from "@/app/flows";
import { DiscoverArea } from "./discover-area";

// US-ENT-01 · US-ONB-07: "Entdecken" wires the gesture note of its first deck: the app hands `discover` the host of the occasion
// `deck_gestures`, and nothing else is asked for.

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const suggestion = (species: string) => ({
  species,
  germanName: null,
  summary: "Eine robuste Zimmerpflanze.",
  family: null,
  lightZone: 3,
  difficulty: 2,
  imageUrl: null,
  sourceUrl: null,
  attributes: { humidity: null, minTemperature: null, toxicToPets: null, growthSize: null },
  reasons: ["Diese Art hast du noch nicht gefangen."],
});
const page = {
  suggestions: [suggestion("Aspidistra elatior"), suggestion("Ficus lyrata")],
  empty: null,
  zoneFilter: null,
  more: false,
};

/**
 * The server: the suggestions, and the hint state of the account (`hint` is the one occasion it picks, or none); `hold` keeps the
 * answer about the hint back until it resolves.
 */
function stubServer(hint: string | null, hold?: Promise<void>) {
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const u = new URL(String(url));
      calls.push(`${init?.method ?? "GET"} ${u.pathname}${u.search}`);
      if (u.pathname === "/discover/suggestions") return response(200, page);
      if (u.pathname === "/discover/decisions")
        return response(200, { decision: "yes", saved: true });
      if (u.pathname === "/onboarding/hints") {
        await hold;
        return response(200, { hint, guideEnded: false });
      }
      if (u.pathname.startsWith("/onboarding/hints/")) return response(200, {});
      return response(404, {});
    }),
  );
  return calls;
}

/** Every opening has a data layer of its own: an answer about the hint from an earlier test must not show at once. */
const open = (client = createQueryClient()) =>
  render(
    <QueryClientProvider client={client}>
      <FeaturesProvider features={undefined}>
        <MemoryRouter initialEntries={["/discover"]}>
          <AnnouncerProvider>
            <DiscoverArea
              api="http://api"
              token={async () => "tok"}
              onChoose={() => {}}
              profileSection={() => null}
            />
          </AnnouncerProvider>
        </MemoryRouter>
      </FeaturesProvider>
    </QueryClientProvider>,
  );
/** "Entdecken" drawn with the answer about the hint and the note's code in hand, as after a first visit (issue 3275). */
async function opened() {
  const client = createQueryClient();
  await prefetchHints(client, "http://api", async () => "tok", ["deck_gestures"]);
  return open(client);
}
const note = () => screen.findByRole("status", { name: "Hinweis" });

beforeAll(async () => {
  await import("../../../discover/discover-page/discover-page");
}, 30_000);
beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, "clientWidth", {
    configurable: true,
    get: () => 300,
  });
  window.localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth;
});

describe("US-ENT-01 · US-ONB-07 the first cards of Entdecken name their gestures", () => {
  it("US-ENT-01 the note stands above the card stack, asked for with its own occasion alone", async () => {
    const calls = stubServer("deck_gestures");
    await opened();
    const hint = await note();
    // Entdecken names the words of its own buttons: Wünschen, Kein Interesse, Später (issue 2720).
    expect(hint.querySelector("p")?.textContent).toBe(
      "Wischen: rechts Wünschen, links Kein Interesse, hoch Später. Hoch ist kein stärkeres Ja.",
    );
    expect(Array.from(hint.querySelectorAll("li"), (chip) => chip.textContent)).toEqual([
      "Kein Interesse",
      "Später",
      "Wünschen",
    ]);
    const card = await screen.findByRole("article");
    expect(hint.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const asked = calls.filter((c) => c.startsWith("GET /onboarding/hints"));
    expect(asked).toHaveLength(1);
    expect(decodeURIComponent(asked[0] ?? "")).toContain("applicable=deck_gestures");
    expect(calls).toContain("PUT /onboarding/hints/deck_gestures");
  });

  it("US-ENT-01 the close icon dismisses the note for the account; the stack stays as it is", async () => {
    const calls = stubServer("deck_gestures");
    await opened();
    await note();
    await screen.findByRole("article");
    await userEvent.click(screen.getByRole("button", { name: "Hinweis schließen" }));
    await waitFor(() => expect(screen.queryByRole("status", { name: "Hinweis" })).toBeNull());
    expect(screen.getByRole("heading", { name: "Aspidistra elatior" })).toBeTruthy();
    expect(calls.filter((c) => c.startsWith("PUT /onboarding/hints/deck_gestures"))).toHaveLength(
      2,
    );
  });

  it("US-ENT-01 deciding the first card by button dismisses the note and moves the stack on", async () => {
    const calls = stubServer("deck_gestures");
    await opened();
    await note();
    await screen.findByRole("article");
    await userEvent.click(screen.getByRole("button", { name: "Wünschen" }));
    await waitFor(() => expect(screen.queryByRole("status", { name: "Hinweis" })).toBeNull());
    expect(await screen.findByRole("heading", { name: "Ficus lyrata" })).toBeTruthy();
    expect(calls.filter((c) => c.startsWith("PUT /onboarding/hints/deck_gestures"))).toHaveLength(
      2,
    );
  });

  it("US-ENT-01 deciding the first card by key or by swipe dismisses the note too", async () => {
    stubServer("deck_gestures");
    await opened();
    await note();
    await screen.findByRole("article");
    screen.getByRole("button", { name: "Kein Interesse" }).focus();
    await userEvent.keyboard("{ArrowRight}");
    await waitFor(() => expect(screen.queryByRole("status", { name: "Hinweis" })).toBeNull());
    cleanup();
    stubServer("deck_gestures");
    await opened();
    const hint = await note();
    const card = await screen.findByRole("article");
    fireEvent.pointerDown(card, { clientX: 200, clientY: 100 });
    fireEvent.pointerMove(card, { clientX: 60, clientY: 105 });
    fireEvent.pointerUp(card, { clientX: 60, clientY: 105 });
    await waitFor(() => expect(hint.isConnected).toBe(false));
  });

  it("US-ENT-01 P-10 no note while the server picks none (calm mode, style many, dismissed, 7 days) or the other deck's occasion", async () => {
    stubServer(null);
    await opened();
    expect(await screen.findByRole("article")).toBeTruthy();
    expect(screen.queryByRole("status", { name: "Hinweis" })).toBeNull();
    cleanup();
    stubServer("match_gestures");
    await opened();
    expect(await screen.findByRole("article")).toBeTruthy();
    expect(screen.queryByRole("status", { name: "Hinweis" })).toBeNull();
  });

  it("US-ENT-01 a card decided before the answer about the hint arrives: the note never shows, and only its dismissal is stored", async () => {
    let release: () => void = () => undefined;
    const calls = stubServer("deck_gestures", new Promise<void>((r) => (release = r)));
    open();
    await screen.findByRole("article");
    await userEvent.click(screen.getByRole("button", { name: "Wünschen" }));
    expect(await screen.findByRole("heading", { name: "Ficus lyrata" })).toBeTruthy();
    release();
    await waitFor(() =>
      expect(calls.filter((c) => c.startsWith("PUT /onboarding/hints/"))).toEqual([
        "PUT /onboarding/hints/deck_gestures",
      ]),
    );
    expect(screen.queryByRole("status", { name: "Hinweis" })).toBeNull();
  });
});
