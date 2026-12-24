// @vitest-environment jsdom
import type { CollectorCard } from "@pflanzendex/core";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { CollectorCardPage } from "./collector-card-page";
import table from "./collector-card-page.de.json";

const card = (extra: Partial<CollectorCard>): CollectorCard => ({
  number: 1,
  species: "Ficus benjamina",
  state: "caught",
  order: null,
  germanName: "Birkenfeige",
  germanNameFull: "Birkenfeige (Zimmerlinde)",
  summary: "Ein Baum.",
  summaryLanguage: "de",
  genus: "Ficus",
  genusSpeciesCount: 800,
  natureRarity: { iucn: null, occurrences: null, gbifKey: null, threatened: false },
  appRarity: null,
  speciesPoor: false,
  difficulty: 2,
  lightZone: 3,
  imageUrl: null,
  sourceUrl: "https://de.wikipedia.org/wiki/Ficus_benjamina",
  family: null,
  caughtDate: { date: "2026-03-12", source: "caught_at" },
  specimenCount: 1,
  ...extra,
});
const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const token = async () => "tok";

/** The address of the router, so a test sees where the way back leads. */
function Where() {
  const { pathname, search } = useLocation();
  return <output data-testid="where">{pathname + search}</output>;
}

function show(species: string, embedded = false) {
  return render(
    <MemoryRouter
      initialEntries={["/collection?view=species", `/collection/card/${species}`]}
      initialIndex={1}
    >
      <Routes>
        <Route
          path="/collection/card/:pageId"
          element={<CollectorCardPage api="http://api" token={token} embedded={embedded} />}
        />
        <Route path="*" element={<p>Liste</p>} />
      </Routes>
      <Where />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  setViewportWidth(360);
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async () => response(200, { cards: [card({})] })),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-QS-32 · US-POK-01 the page of a collector card ('Mehr')", () => {
  it("US-QS-32 shows the card as a page: its name is the one h1, the details follow in sections one level below, nothing is a dialog", async () => {
    show("Ficus%20benjamina");
    expect(await screen.findByRole("heading", { level: 1, name: "Birkenfeige" })).toBeTruthy();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.queryByRole("dialog")).toBeNull();
    // The loader of the request stays a moment after the card is known, so the sections come a little later.
    const sections = (await screen.findAllByRole("heading", { level: 2 })).map(
      (h) => h.textContent,
    );
    expect(sections).toContain("Beschreibung");
  });

  it("US-QS-32 a card without a German name is titled with its scientific name", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () =>
        response(200, { cards: [card({ germanName: null, germanNameFull: null })] }),
      ),
    );
    show("Ficus%20benjamina");
    expect(await screen.findByRole("heading", { level: 1, name: "Ficus benjamina" })).toBeTruthy();
  });

  it("US-QS-32 · SG-TYPE-08 without a German name the scientific title stands in italics (issue 2175)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () =>
        response(200, { cards: [card({ germanName: null, germanNameFull: null })] }),
      ),
    );
    show("Ficus%20benjamina");
    const heading = await screen.findByRole("heading", { level: 1, name: "Ficus benjamina" });
    await screen.findByRole("heading", { level: 2, name: "Beschreibung" });
    expect(heading.querySelector("i")?.textContent).toBe("Ficus benjamina");
  });

  it("US-QS-32 · SG-HEAD-03 beside the list from 1024 px the card name is a level-2 heading and the sections are level 3", async () => {
    show("Ficus%20benjamina", true);
    expect(await screen.findByRole("heading", { level: 2, name: "Birkenfeige" })).toBeTruthy();
    expect(screen.queryAllByRole("heading", { level: 1 })).toHaveLength(0);
    const sections = (await screen.findAllByRole("heading", { level: 3 })).map(
      (h) => h.textContent,
    );
    expect(sections).toContain("Beschreibung");
  });

  it("US-QS-32 the header has the way back, named after the Sammlung, and it leads to the species of the Sammlung", async () => {
    show("Ficus%20benjamina");
    await screen.findByRole("heading", { level: 1, name: "Birkenfeige" });
    await userEvent.click(screen.getByRole("button", { name: "Zurück zur Sammlung" }));
    expect(screen.getByText("Liste")).toBeTruthy();
    expect(screen.getByTestId("where").textContent).toBe("/collection?view=species");
  });

  it("US-QS-32 · SG-NAV-09 while the card loads the title is a word for the page, not the id of the address", () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(() => new Promise<Response>(() => undefined)),
    );
    show("Ficus%20benjamina");
    expect(screen.getByRole("heading", { level: 1, name: "Karte" })).toBeTruthy();
    expect(screen.queryByText("Ficus benjamina")).toBeNull();
  });

  it("US-QS-32 · SG-NAV-09 · P-10 a species without a card says so, keeps the address and leads back to the Sammlung with a replace", async () => {
    show("Nicht%20da");
    expect(await screen.findByText(table["gone.title"])).toBeTruthy();
    expect(screen.getByText(table["gone.description"])).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "Karte" })).toBeTruthy();
    expect(screen.queryByText("Nicht da")).toBeNull();
    expect(screen.getByTestId("where").textContent).toBe("/collection/card/Nicht%20da");
    await userEvent.click(screen.getByRole("link", { name: "Zurück zur Sammlung" }));
    expect(screen.getByTestId("where").textContent).toBe("/collection?view=species");
  });

  it("US-QS-32 · P-10 a failing load shows the error with a retry, and the retry shows the card", async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockImplementationOnce(async () =>
        response(500, { error: { code: "server.error", text: "Der Server antwortet nicht." } }),
      )
      .mockImplementation(async () => response(200, { cards: [card({})] }));
    vi.stubGlobal("fetch", fetchFn);
    show("Ficus%20benjamina");
    expect((await screen.findByRole("alert")).textContent).toContain("Der Server antwortet nicht.");
    await userEvent.click(screen.getByRole("button", { name: "Erneut versuchen" }));
    await waitFor(() =>
      expect(screen.getByRole("heading", { level: 1, name: "Birkenfeige" })).toBeTruthy(),
    );
  });
});

describe("US-QS-32 · SG-HEAD-02 issue 2962 the collector card in the pane", () => {
  it("US-QS-32 at 1024 px the card has one title and one way back, both in the bar of the pane", async () => {
    setViewportWidth(1024);
    show("Ficus%20benjamina", true);
    const title = await screen.findByRole("heading", { level: 2, name: "Birkenfeige" });
    const bar = document.querySelector("[data-pane-bar]") as HTMLElement;
    expect(bar.contains(title)).toBe(true);
    expect(screen.getAllByRole("heading", { name: "Birkenfeige" })).toHaveLength(1);
    const back = screen.getAllByRole("button", { name: "Zurück zur Sammlung" });
    expect(back).toHaveLength(1);
    expect(bar.contains(back[0] as HTMLElement)).toBe(true);
  });
});
