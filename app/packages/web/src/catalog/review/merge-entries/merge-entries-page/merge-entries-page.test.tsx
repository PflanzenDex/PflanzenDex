// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { response, species, token } from "../../review.test-helpers";
import { MergeEntriesPage } from "./merge-entries-page";

const FROM = "Monstera deliciosa 'Alt'";
const INTO = "Monstera deliciosa 'Neu'";
const entryHit = (id: string, latinName: string, over: Record<string, unknown> = {}) =>
  species({ id, latinName, cultivar: latinName, reviewStatus: "reviewed", ...over });

const HITS = [
  entryHit("e1", FROM),
  entryHit("e2", INTO),
  // Neither a species without a cultivar nor an open proposal is offered (US-VAR-03: approved entries only).
  entryHit("s3", "Monstera deliciosa", { cultivar: null }),
  entryHit("p4", "Monstera deliciosa 'Vorschlag'", { reviewStatus: "proposal" }),
];

const preview = (counts: Record<string, number>) => ({
  from: { id: "e1", latinName: FROM, germanName: null, tradeNames: [], speciesName: null },
  into: { id: "e2", latinName: INTO, germanName: null, tradeNames: [], speciesName: null },
  counts: { specimens: 0, careProfiles: 0, wishes: 0, ...counts },
});

interface Sent {
  readonly path: string;
  readonly body: Record<string, unknown>;
  readonly key: string | undefined;
}

/** Stubs the search, the preview and the merge; records every merge with its Idempotency-Key. */
function serve(shown: () => Promise<Response>, search: unknown[] = HITS) {
  const sent: Sent[] = [];
  const fetchFn = vi.fn<typeof fetch>(async (url, init) => {
    const { pathname } = new URL(String(url));
    if (pathname === "/species") return response(200, { species: search, more: false, next: null });
    if (pathname === "/review/merge-preview") return shown();
    if (init?.method === "POST") {
      sent.push({
        path: pathname,
        body: JSON.parse(String(init.body)) as Record<string, unknown>,
        key: (init.headers as Record<string, string>)["Idempotency-Key"],
      });
      return response(200, { fromId: "e1", intoId: "e2" });
    }
    return response(404, {});
  });
  vi.stubGlobal("fetch", fetchFn);
  return { sent, fetchFn };
}

function ListPage() {
  const state = useLocation().state as { notice?: string } | null;
  return <p>{state?.notice ?? "Liste"}</p>;
}

const show = () =>
  render(
    <MemoryRouter initialEntries={["/review/merge-entries"]}>
      <Routes>
        <Route
          path="/review/merge-entries"
          element={<MergeEntriesPage api="http://api" token={token} />}
        />
        <Route path="/review" element={<ListPage />} />
      </Routes>
    </MemoryRouter>,
  );

/** Types into one of the two searches and takes the hit of this name. */
async function pick(user: ReturnType<typeof userEvent.setup>, label: string, name: string) {
  const field = screen.getByRole("searchbox", { name: label });
  await user.type(field, "Monstera");
  await user.click(await screen.findByRole("button", { name }));
}

const FROM_SEARCH = "Sorte suchen, die wegfällt";
const INTO_SEARCH = "Sorte suchen, die bleibt";

beforeAll(() => {
  Element.prototype.setPointerCapture ??= () => undefined;
  Element.prototype.releasePointerCapture ??= () => undefined;
});
beforeEach(() => setViewportWidth(360));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-VAR-03 the reviewer merges two entries of one line", () => {
  it("US-VAR-03 sees what moves, is warned that it is final, confirms and lands on the list with the result", async () => {
    const { sent } = serve(() => response(200, preview({ specimens: 2, wishes: 1 })));
    const user = userEvent.setup();
    show();
    await pick(user, FROM_SEARCH, FROM);
    await pick(user, INTO_SEARCH, INTO);
    expect(await screen.findByText(/umzieht: 2 Pflanzen und 1 Wunsch\./)).toBeTruthy();
    expect(screen.getByText(/schon einen Wunsch mit dem Namen von/)).toBeTruthy();
    expect(screen.getByText("Das lässt sich nicht rückgängig machen.")).toBeTruthy();
    expect(sent).toEqual([]);

    await user.click(screen.getByRole("button", { name: "Sorten zusammenführen" }));
    const alert = await screen.findByRole("dialog");
    expect(alert.textContent).toContain("nicht rückgängig");
    await user.click(within(alert).getByRole("button", { name: "Endgültig zusammenführen" }));

    expect(await screen.findByText(`${FROM} ist jetzt Teil von ${INTO}.`)).toBeTruthy();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      path: "/review/merge-entries",
      body: { fromId: "e1", intoId: "e2", confirm: true },
    });
    expect(sent[0]?.key).toBeTruthy();
  });

  it("US-VAR-03 offers only approved cultivar entries, and never the other side's pick twice", async () => {
    serve(() => response(200, preview({})));
    const user = userEvent.setup();
    show();
    await user.type(screen.getByRole("searchbox", { name: FROM_SEARCH }), "Monstera");
    expect(await screen.findAllByRole("listitem")).toHaveLength(2);
    await pick(user, FROM_SEARCH, FROM);
    await user.type(screen.getByRole("searchbox", { name: INTO_SEARCH }), "Monstera");
    await screen.findByRole("button", { name: INTO });
    expect(screen.queryByText("Keine freigegebene Sorte gefunden.", { exact: false })).toBeNull();
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });

  it("US-VAR-03 the focus stays at the side that changed, after a pick and on the way back (2.4.3)", async () => {
    serve(() => response(200, preview({})));
    const user = userEvent.setup();
    show();
    await pick(user, FROM_SEARCH, FROM);
    const back = screen.getByRole("button", { name: "Andere Sorte wählen" });
    expect(document.activeElement).toBe(back);
    await user.keyboard("{Enter}");
    expect(document.activeElement).toBe(screen.getByRole("searchbox", { name: FROM_SEARCH }));
  });

  it("US-VAR-03 says so when nothing approved is found (P-09)", async () => {
    serve(() => response(200, preview({})), []);
    const user = userEvent.setup();
    show();
    await user.type(screen.getByRole("searchbox", { name: FROM_SEARCH }), "Zzz");
    expect(await screen.findByText(/Keine freigegebene Sorte gefunden/)).toBeTruthy();
  });

  it("US-VAR-03 a pair that the server refuses says why and offers no merge (P-10)", async () => {
    serve(() =>
      response(409, {
        error: { code: "review.merge_species_differ", text: "Verschiedene Arten." },
      }),
    );
    const user = userEvent.setup();
    show();
    await pick(user, FROM_SEARCH, FROM);
    await pick(user, INTO_SEARCH, INTO);
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Sorten zusammenführen" })).toBeNull();
  });

  it("US-VAR-03 one thing that moves reads right in German, without a wish no word about wishes", async () => {
    serve(() => response(200, preview({ specimens: 1 })));
    const user = userEvent.setup();
    show();
    await pick(user, FROM_SEARCH, FROM);
    await pick(user, INTO_SEARCH, INTO);
    expect(await screen.findByText(/umzieht: 1 Pflanze\./)).toBeTruthy();
    expect(screen.queryByText(/einen Wunsch/)).toBeNull();
  });

  it("US-VAR-03 nothing to move is said in words", async () => {
    serve(() => response(200, preview({})));
    const user = userEvent.setup();
    show();
    await pick(user, FROM_SEARCH, FROM);
    await pick(user, INTO_SEARCH, INTO);
    expect(await screen.findByText(/hängt noch nichts/)).toBeTruthy();
  });
});
