// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { expectQuietLoadingLine } from "@/shared/testing/quiet-loading-line";
import { plain } from "@/shared/testing/plain-text";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { PROGRESS_PATH } from "@/shared/patterns/navigation/navigation/navigation";
import { ProgressPage } from "./progress-page";
import { ProgressSkeleton } from "./progress-page.skeleton";

// US-QS-32, US-POK-10, US-POK-06, SG-NAV-04 (issue 1855): "Fortschritt" is the page `/collection/progress`, no sheet.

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
];

function server(
  options: {
    unidentified?: unknown[];
    tree?: Promise<void>;
    treeFails?: boolean;
    noTree?: boolean;
    rows?: unknown[];
    extraCaught?: string;
  } = {},
) {
  const { unidentified = [], tree, treeFails = false, noTree = false } = options;
  const mine = options.extraCaught
    ? [...caught, { ...caught[0], species: options.extraCaught, genus: "Ficus" }]
    : caught;
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url) => {
      const path = new URL(String(url)).pathname;
      if (path === "/pokedex/ownership")
        return answer(200, { ownership: { caught: mine, unidentified } });
      if (path === "/pokedex/tree") {
        await tree;
        if (treeFails)
          return answer(500, {
            error: { code: "server.error", text: "Der Server antwortet nicht." },
          });
        return answer(200, { tree: noTree ? null : { species: options.rows ?? species } });
      }
      return answer(404, {});
    }),
  );
}

const Where = () => {
  const l = useLocation();
  return <p data-testid="address">{l.pathname + l.search}</p>;
};

const page = () =>
  render(
    <MemoryRouter initialEntries={[PROGRESS_PATH]}>
      <Routes>
        <Route
          path={PROGRESS_PATH}
          element={<ProgressPage api="http://api" token={async () => "tok"} />}
        />
        <Route path="*" element={null} />
      </Routes>
      <Where />
    </MemoryRouter>,
  );

/** A read that the test lets through when it wants. */
function held() {
  let let_go: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    let_go = resolve;
  });
  return { gate, release: () => let_go() };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  setViewportWidth(360);
});

describe("US-QS-32 Fortschritt is a page (SG-NAV-04, US-POK-10)", () => {
  it("US-QS-32 has one heading, the rank card and the row Meilensteine, and no dialog", async () => {
    server();
    page();
    expect(await screen.findByRole("region", { name: "Sammlerrang" })).toBeTruthy();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1, name: "Fortschritt" })).toBeTruthy();
    expect(screen.getByText("1 von 2 Arten gefangen (50 %)")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Meilensteine" }).getAttribute("href")).toBe(
      "/collection/milestones",
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("button", { name: "Sammlerkarten ansehen" })).toBeNull();
    expect(screen.queryByRole("region", { name: /Noch nicht gezählt/ })).toBeNull();
  });

  it("US-QS-32 the plants that do not count yet are a section of the page with their next action (US-POK-06, Q-98)", async () => {
    server({ unidentified: [riddle] });
    page();
    const section = await screen.findByRole("region", { name: "Noch nicht gezählt (1)" });
    expect(within(section).getByRole("link", { name: /Amaryllis/ })).toBeTruthy();
    expect(within(section).getByText(/Bestimme die Art/)).toBeTruthy();
  });

  it("US-QS-32 its chevron leads back to the species of the Sammlung", async () => {
    server();
    page();
    await userEvent.click(await screen.findByRole("button", { name: "Zurück zur Sammlung" }));
    expect(screen.getByTestId("address").textContent).toBe("/collection?view=species");
  });
});

describe("US-POK-06 the plants that do not count yet on Fortschritt (Q-98)", () => {
  it("US-QS-32 an uncounted plant is one row that opens the plant, and the explanation with its next action is said once (P-09, P-10)", async () => {
    server({ unidentified: [riddle] });
    page();
    const row = await screen.findByRole("link", { name: /Amaryllis/ });
    expect(row.getAttribute("href")).toBe("/collection/plant/e1");
    // The Latin name as it is stored, with no "Gattung" label (P-08); the next action is in the shared explanation.
    expect(row.textContent).toBe("Amaryllis Hippeastrum");
    expect(row.querySelector("svg.lucide-chevron-right")).not.toBeNull();
    expect(screen.queryByText(riddle.text)).toBeNull();
    expect(
      screen.getAllByText(
        /Diese Pflanzen haben noch keine bestimmte Art und zählen noch nicht\. Bestimme die Art, dann zählt sie\./,
      ),
    ).toHaveLength(1);
  });

  it("US-QS-32 an uncounted plant whose species cannot be read says so instead of naming a genus (P-08)", async () => {
    server({ unidentified: [{ ...riddle, latinName: null, text: "x" }] });
    page();
    const row = await screen.findByRole("link", { name: /Amaryllis/ });
    expect(row.textContent).toContain("Art nicht lesbar");
    expect(row.textContent).not.toContain("Gattung");
  });

  it("US-QS-32 rows whose next action differs each say their own; the shared explanation holds only what is common (P-09)", async () => {
    const second = {
      specimenId: "e2",
      specimenName: "Kaktus",
      latinName: null,
      text: "x",
      nextAction: "Lege die Art fest.",
    };
    server({ unidentified: [riddle, second] });
    page();
    const first = await screen.findByRole("link", { name: /Amaryllis/ });
    expect(plain(first.textContent)).toBe(
      "Amaryllis Hippeastrum · Bestimme die Art, dann zählt sie.",
    );
    const other = screen.getByRole("link", { name: /Kaktus/ });
    expect(plain(other.textContent)).toBe("Kaktus Art nicht lesbar · Lege die Art fest.");
    expect(
      screen.getByText("Diese Pflanzen haben noch keine bestimmte Art und zählen noch nicht."),
    ).toBeTruthy();
  });
});

describe("US-POK-10 · US-POK-11 Fortschritt with the tree of the server", () => {
  it("US-POK-10 names a caught species outside the tree as not counted yet (owner decision 2026-11-07)", async () => {
    server({ extraCaught: "Ficus elastica" });
    page();
    expect(
      await screen.findByText(
        "1 gefangene Art zählt noch nicht, weil sie nicht im Baum der Arten steht.",
      ),
    ).toBeTruthy();
  });

  it("US-POK-11 without open or reached milestones the page says so instead of a row (P-09)", async () => {
    server({ rows: [] });
    page();
    expect(await screen.findByText("Keine offenen Meilensteine.")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Meilensteine" })).toBeNull();
  });

  it("US-POK-11 while the tree is missing the page names the reason and offers no milestones (P-08)", async () => {
    server({ noTree: true });
    page();
    expect(await screen.findByText(/Meilensteine brauchen den Baum der Arten/)).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Meilensteine" })).toBeNull();
    expect(screen.getByText("Ordnungen: unbekannt")).toBeTruthy();
  });
});

describe("US-QS-32 Fortschritt while it loads and when it fails (SG-STATE-02, P-10)", () => {
  it("US-QS-32 shows the shape of the page at once, and no row before the rank card", async () => {
    const tree = held();
    server({ tree: tree.gate });
    page();
    const status = await screen.findByRole("status");
    expect(status.textContent).toContain("Fortschritt wird geladen …");
    expect(document.querySelectorAll('[data-skeleton="rank-card"]')).toHaveLength(1);
    expect(screen.queryByRole("link", { name: "Meilensteine" })).toBeNull();
    tree.release();
    expect(await screen.findByRole("link", { name: "Meilensteine" })).toBeTruthy();
  });

  it("US-QS-32 when the tree fails the error stands with a retry, and the uncounted plants stay reachable", async () => {
    server({ treeFails: true, unidentified: [riddle] });
    page();
    expect((await screen.findByRole("alert")).textContent).toContain("Der Server antwortet nicht.");
    expect(screen.getByRole("button", { name: "Erneut versuchen" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "Noch nicht gezählt (1)" })).toBeTruthy();
  });

  it("US-QS-32 after a wait of 1 s a quiet line says that the page loads", () =>
    expectQuietLoadingLine(<ProgressSkeleton label="Fortschritt wird geladen …" uncounted={0} />));
});
