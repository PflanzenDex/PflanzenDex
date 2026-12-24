// @vitest-environment jsdom
import type { CollectorCard } from "@pflanzendex/core";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { layerOpenerId, useLayer } from "@/shared/patterns/responsive/layer-sheet/use-layer";
import { RouteFocus } from "@/shared/platform/routing/route-focus/route-focus";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { CollectorCardPage } from "../collector-card-page/collector-card-page";
import { CollectorCardsLayer } from "./collector-cards-layer";

beforeAll(() => {
  // jsdom has no pointer capture; Vaul calls it on pointerdown inside the sheet.
  Element.prototype.setPointerCapture ??= () => undefined;
  Element.prototype.releasePointerCapture ??= () => undefined;
});

// Below 1024 px the page of a card replaces the list; the layer is the phone's way to the cards.
beforeEach(() => setViewportWidth(360));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  setViewportWidth(360);
});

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

/** The page that holds the opener of the layer, as the Sammlung does: a button that pushes the entry of the layer. */
function CollectionStub(props: { token: () => Promise<string | undefined> }) {
  const layer = useLayer("cards");
  return (
    <>
      <button
        type="button"
        id={layerOpenerId("cards")}
        onClick={(event) => layer.openLayer(event.currentTarget)}
      >
        Sammlerkarten öffnen
      </button>
      <CollectorCardsLayer id="cards" title="Sammlerkarten" api="http://api" token={props.token} />
    </>
  );
}

function show(url = "/collection?view=species") {
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async () =>
      Response.json({
        cards: [card({}), card({ number: 2, species: "Ficus lyrata", germanName: "Geigenfeige" })],
      }),
    ),
  );
  const token = async () => "t";
  return render(
    <AnnouncerProvider>
      <MemoryRouter initialEntries={[url]}>
        <RouteFocus titleOf={(pathname) => pathname} />
        <main id="inhalt">
          <Routes>
            <Route path="/collection" element={<CollectionStub token={token} />} />
            <Route
              path="/collection/card/:pageId"
              element={<CollectorCardPage api="http://api" token={token} embedded={false} />}
            />
          </Routes>
        </main>
      </MemoryRouter>
    </AnnouncerProvider>,
  );
}

/** Opens the layer with its opener button, then waits for the layer. */
const openLayer = async () => {
  await userEvent.click(await screen.findByRole("button", { name: "Sammlerkarten öffnen" }));
  await screen.findByRole("dialog", { name: "Sammlerkarten" });
};

const open = async (name: string) => {
  await userEvent.click(await screen.findByRole("button", { name: `Mehr: ${name}` }));
};

describe("US-QS-15 · US-QS-32 Mehr in the layer Sammlerkarten pushes the page of the card above the layer", () => {
  it("US-QS-15 the layer shows the cards on a card row, titled Sammlerkarten", async () => {
    show();
    await openLayer();
    const layer = screen.getByRole("dialog", { name: "Sammlerkarten" });
    expect(within(layer).getAllByRole("button", { name: /^Mehr: / })).toHaveLength(2);
  });

  it("US-QS-32 'Mehr' opens a page, not a sheet: no dialog is left, the page is titled with the card name and holds the sections", async () => {
    show();
    await openLayer();
    await open("Birkenfeige");
    expect(await screen.findByRole("heading", { name: "Birkenfeige", level: 1 })).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    const names = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(names).toContain("Beschreibung");
    expect(names).toContain("Merkmale");
    // The cards are not on the page, and the page has no card around its details.
    expect(screen.queryByRole("region", { name: "Sammlerkarten nebeneinander" })).toBeNull();
    expect(screen.queryByRole("article")).toBeNull();
  });

  it("US-QS-32 the page has one way back, the chevron of its header, named after the Sammlung, and the focus moves to the page", async () => {
    show();
    await openLayer();
    await open("Birkenfeige");
    const heading = await screen.findByRole("heading", { name: "Birkenfeige", level: 1 });
    expect(screen.getAllByRole("button", { name: /^Zurück/ })).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Zurück zur Sammlung" })).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(heading));
  });

  it("US-QS-32 · US-QS-08 Back reopens the layer with the cards, and the focus returns to the Mehr button of that card", async () => {
    show();
    await openLayer();
    await open("Geigenfeige");
    await userEvent.click(await screen.findByRole("button", { name: "Zurück zur Sammlung" }));
    expect(await screen.findByRole("dialog", { name: "Sammlerkarten" })).toBeTruthy();
    const more = await screen.findByRole("button", { name: "Mehr: Geigenfeige" });
    await waitFor(() => expect(document.activeElement).toBe(more));
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
  });

  it("US-QS-32 a direct address of the page of a card shows its details, with the chevron that leads to the Sammlung", async () => {
    show("/collection/card/Ficus%20lyrata");
    expect(await screen.findByRole("heading", { name: "Geigenfeige", level: 1 })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Zurück zur Sammlung" })).toBeTruthy();
  });

  it("US-QS-32 · SG-NAV-09 · P-10 a species without a card says so, with the way back and no id in the title", async () => {
    show("/collection/card/Nicht%20da");
    expect(await screen.findByText("Diese Karte gibt es nicht")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Karte", level: 1 })).toBeTruthy();
    expect(screen.queryByText("Nicht da")).toBeNull();
    expect(screen.getByRole("button", { name: "Zurück zur Sammlung" })).toBeTruthy();
  });

  it("US-QS-15 · SG-SHEET-02 Escape closes the layer and the focus returns to its opener", async () => {
    show();
    await openLayer();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const opener = screen.getByRole("button", { name: "Sammlerkarten öffnen" });
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });

  it("US-QS-32 from 768 px 'Mehr' still pushes the page, no second dialog", async () => {
    setViewportWidth(800);
    show();
    await openLayer();
    await open("Birkenfeige");
    expect(await screen.findByRole("heading", { name: "Birkenfeige", level: 1 })).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
