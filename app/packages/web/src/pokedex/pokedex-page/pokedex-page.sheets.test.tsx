// @vitest-environment jsdom
import type { ReactElement } from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { expectQuietLoadingLine } from "@/shared/ui/skeleton.loading-contract";
import { CollectorCardsSkeleton } from "../pokedex-cards/collector-cards/collector-cards.skeleton";
import { PokedexPage } from "./pokedex-page";
import table from "./pokedex-page.de.json";
import { MilestonesSkeleton, ProgressSkeleton } from "./pokedex-page.skeleton";

// US-QS-32, SG-STATE-02, SG-PHOTO-01, F-0139 (issue 1932): the sheets "Fortschritt", "Meilensteine" and "Sammlerkarten"
// open with the shape of their content, at once, and show an entry never before its sibling.

const view = (ui: ReactElement, url: string) =>
  render(<MemoryRouter initialEntries={[url]}>{ui}</MemoryRouter>);

// The layers are dialogs and drawers; jsdom lacks pointer capture, which they use.
Element.prototype.setPointerCapture ??= () => undefined;
Element.prototype.releasePointerCapture ??= () => undefined;

const answer = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const caught = [
  {
    species: "Citrus limon",
    genus: "Citrus",
    chips: [],
    specimenCount: 1,
    caughtDate: { date: "2026-03-05", source: "caught_at" },
    source: null,
  },
];
const riddle = {
  specimenId: "e1",
  specimenName: "Amaryllis",
  latinName: "Hippeastrum",
  text: "Die Pflanze zählt noch nicht.",
  nextAction: "Bestimme die Art, dann zählt sie.",
};
const species = [
  {
    latin: "Citrus limon",
    german: "Zitrone",
    family: "Rutaceae",
    genus: "Citrus",
    order: "Sapindales",
  },
  {
    latin: "Citrus aurantium",
    german: "Bitterorange",
    family: "Rutaceae",
    genus: "Citrus",
    order: "Sapindales",
  },
  {
    latin: "Aloe vera",
    german: null,
    family: "Xanthorrhoeaceae",
    genus: "Aloe",
    order: "Asparagales",
  },
];

/** A read that the test lets through when it wants: the load of the sheet stays pending until then. */
function held() {
  let let_go: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    let_go = resolve;
  });
  return { gate, release: () => let_go() };
}

function server(options: {
  unidentified?: unknown[];
  tree?: Promise<void>;
  treeFails?: boolean;
  cards?: Promise<void>;
}) {
  const { unidentified = [], tree, treeFails = false, cards } = options;
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url) => {
      const path = new URL(String(url)).pathname;
      if (path === "/pokedex/ownership")
        return answer(200, { ownership: { caught, unidentified } });
      if (path === "/pokedex/tree") {
        await tree;
        if (treeFails)
          return answer(500, {
            error: { code: "server.error", text: "Der Server antwortet nicht." },
          });
        return answer(200, { tree: { species } });
      }
      if (path === "/pokedex/cards") {
        await cards;
        return answer(200, { cards: [] });
      }
      return answer(404, {});
    }),
  );
}
const token = async () => "tok";
const page = (url: string) => view(<PokedexPage api="http://api" token={token} />, url);
const parts = (root: HTMLElement, name: string) =>
  root.querySelectorAll(`[data-skeleton="${name}"]`);

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  setViewportWidth(360);
});

describe("US-QS-32 the sheet Fortschritt opens with its skeleton (SG-STATE-02, F-0139)", () => {
  it("US-QS-32 shows at once the rank card and both entries as one status, and no entry as a button", async () => {
    const tree = held();
    server({ tree: tree.gate });
    page("/?sheet=progress");
    const sheet = await screen.findByRole("dialog", { name: "Fortschritt" });
    // No timer ran: the skeleton shows in the render in which the sheet opens (DS-57 delay does not hold for a sheet).
    expect(within(sheet).getAllByRole("status")).toHaveLength(1);
    expect(within(sheet).getByRole("status").textContent).toContain(table.progressLoading);
    expect(parts(sheet, "rank-card")).toHaveLength(1);
    expect(parts(sheet, "opener")).toHaveLength(2);
    expect(within(sheet).queryByRole("button", { name: "Meilensteine ansehen" })).toBeNull();
    expect(within(sheet).queryByRole("button", { name: "Sammlerkarten ansehen" })).toBeNull();
    tree.release();
  });

  it("US-QS-32 a third entry is in the skeleton when species do not count yet", async () => {
    const tree = held();
    server({ tree: tree.gate, unidentified: [riddle] });
    page("/?sheet=progress");
    const sheet = await screen.findByRole("dialog", { name: "Fortschritt" });
    expect(parts(sheet, "opener")).toHaveLength(3);
    tree.release();
  });

  it("US-QS-32 both entries appear in the same render as the rank card, never one before the other", async () => {
    const tree = held();
    server({ tree: tree.gate, unidentified: [riddle] });
    page("/?sheet=progress");
    const sheet = await screen.findByRole("dialog", { name: "Fortschritt" });
    tree.release();
    expect(await within(sheet).findByText(/Arten gefangen/)).toBeTruthy();
    // Found without a wait: the entries came with the rank card.
    expect(within(sheet).getByRole("button", { name: "Meilensteine ansehen" })).toBeTruthy();
    expect(within(sheet).getByRole("button", { name: "Sammlerkarten ansehen" })).toBeTruthy();
    expect(within(sheet).getByRole("button", { name: /Noch nicht gezählt/ })).toBeTruthy();
    expect(within(sheet).queryByRole("status")).toBeNull();
  });
});

describe("US-QS-32 the entries of Fortschritt do not depend on the tree (P-09, P-10)", () => {
  it("US-QS-32 when the tree fails the sheet shows the error and both entries stay reachable", async () => {
    server({ treeFails: true, unidentified: [riddle] });
    page("/?sheet=progress");
    const sheet = await screen.findByRole("dialog", { name: "Fortschritt" });
    expect((await within(sheet).findByRole("alert")).textContent).toContain(
      "Der Server antwortet nicht.",
    );
    expect(within(sheet).getByRole("button", { name: "Sammlerkarten ansehen" })).toBeTruthy();
    expect(within(sheet).getByRole("button", { name: /Noch nicht gezählt/ })).toBeTruthy();
  });
});

describe("US-QS-32 the sheet Meilensteine opens with its skeleton (SG-STATE-02, F-0139)", () => {
  it("US-QS-32 shows at once two entries as one status", async () => {
    const tree = held();
    server({ tree: tree.gate });
    page("/?sheet=milestones");
    const sheet = await screen.findByRole("dialog", { name: "Meilensteine" });
    expect(within(sheet).getAllByRole("status")).toHaveLength(1);
    expect(parts(sheet, "milestone")).toHaveLength(2);
    tree.release();
  });

  it("US-QS-15 opens at full height on a phone, so the loaded list neither moves it nor ends inside a row", async () => {
    setViewportWidth(390);
    server({});
    page("/?sheet=milestones");
    const sheet = await screen.findByRole("dialog", { name: "Meilensteine" });
    await vi.waitFor(() =>
      expect(sheet.style.getPropertyValue("--sheet-height")).toBe(`${window.innerHeight}px`),
    );
  });
});

describe("US-QS-32 the sheet Sammlerkarten opens with one card and the place of its photo (SG-PHOTO-01)", () => {
  it("US-QS-32 shows at once one card skeleton with a reserved 4:3 photo place", async () => {
    const cards = held();
    server({ cards: cards.gate });
    page("/?sheet=cards");
    const sheet = await screen.findByRole("dialog", { name: "Sammlerkarten" });
    expect(within(sheet).getAllByRole("status")).toHaveLength(1);
    expect(parts(sheet, "card")).toHaveLength(1);
    const photo = parts(sheet, "photo")[0];
    expect(photo?.className).toMatch(/aspect-\[4\/3\]/);
    cards.release();
  });
});

describe("US-QS-32 after a wait of 1 s a quiet line says that the view loads (owner decision 2026-12-15)", () => {
  it("US-QS-32 the skeleton of Fortschritt keeps its shape and its one status", () =>
    expectQuietLoadingLine(<ProgressSkeleton label={table.progressLoading} openers={2} />));
  it("US-QS-32 the skeleton of Meilensteine keeps its shape and its one status", () =>
    expectQuietLoadingLine(<MilestonesSkeleton label={table.progressLoading} />));
  it("US-QS-32 the skeleton of Sammlerkarten keeps its shape and its one status", () =>
    expectQuietLoadingLine(<CollectorCardsSkeleton label="Sammlerkarten werden geladen …" />));
});
