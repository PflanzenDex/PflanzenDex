// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { SpecimenCard } from "@pflanzendex/core";
import {
  MemoryRouter,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useNavigationType,
  useParams,
  type InitialEntry,
} from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { pushedFrom } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { LayerHost } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { EMPTY_DISTRIBUTION } from "../../insights/distribution-test-helpers";
import { PlantsScreen } from "../plants-screen";
import { pagesOf, summaryOf } from "../../specimens/tests/plants-test-helpers";
import type { PlantSlots } from "../plant-layers/layer-ids";

afterEach(cleanup);

const card = (extra: Partial<SpecimenCard> = {}): SpecimenCard => ({
  id: "e1",
  name: "Aloe",
  speciesId: "a1",
  marker: null,
  speciesName: "Aloe vera",
  status: "plant",
  location: "Regal Süd",
  lightZone: "Zone 3",
  lightZoneSource: "location",
  lightNeedUnknown: false,
  caughtAt: "2026-09-01",
  photo: null,
  lastMeasurement: { date: "2026-10-01", value: 12.5, quality: "healthy", note: null },
  treatment: null,
  provenance: null,
  moreTreatments: 0,
  ...extra,
});

function Where() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <span data-testid="address">{`${pathname}${search}`}</span>
      <span data-testid="step">{useNavigationType()}</span>
      <button type="button" onClick={() => void navigate(-1)}>
        Browser zurück
      </button>
    </>
  );
}

const SLOTS: PlantSlots = {
  growth: () => <p>Wachstum: unbekannt</p>,
  history: () => <p>Verlauf der Messungen</p>,
  course: () => <p>Kurve und Messungen der Pflanze</p>,
  care: () => <p>Behandlungen der Pflanze</p>,
  water: () => <button type="button">Gießen</button>,
};

const LIST = "/collection?view=plants";
const PLANT = "/collection/plant/e1";

function show(slots: PlantSlots, at: string | InitialEntry[], cards = [card()]) {
  const screenOf = (plantId?: string) => (
    <LayerHost>
      <PlantsScreen
        cards={cards}
        plants={pagesOf(cards)}
        summary={summaryOf(cards)}
        distribution={EMPTY_DISTRIBUTION.distribution}
        archived={[]}
        photoAccess={{ api: "http://api", token: async () => "tok" }}
        onSpeciesChoose={vi.fn()}
        onManage={vi.fn()}
        onRestore={vi.fn()}
        onArchivedCatchDate={vi.fn()}
        embedded
        slots={slots}
        {...(plantId ? { plantId } : {})}
      />
    </LayerHost>
  );
  function PlantRoute() {
    return screenOf(useParams()["pageId"]);
  }
  return render(
    <MemoryRouter
      initialEntries={typeof at === "string" ? [LIST, at] : at}
      initialIndex={typeof at === "string" ? 1 : at.length - 1}
    >
      <Routes>
        <Route path="/collection" element={screenOf()} />
        <Route path="/collection/plant/:pageId" element={<PlantRoute />} />
      </Routes>
      <Where />
    </MemoryRouter>,
  );
}
const address = () => screen.getByTestId("address").textContent;
const step = () => screen.getByTestId("step").textContent;

describe("US-QS-32 · #1889 the history of the growth is one pushed page 'Verlauf' of the plant", () => {
  it("US-QS-32 · SG-TOUCH-02 the tab Verlauf starts with the row 'Wachstum und Kurve' with a chevron, before the short list of the readings", async () => {
    setViewportWidth(360);
    show(SLOTS, `${PLANT}?tab=verlauf`);
    const panel = await screen.findByRole("tabpanel");
    const row = within(panel).getByRole("link", { name: "Wachstum und Kurve" });
    expect(row.getAttribute("href")).toBe(`${PLANT}?tab=verlauf&page=verlauf`);
    expect(row.querySelector("svg")).not.toBeNull();
    const list = within(panel).getByText("Verlauf der Messungen");
    expect(row.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("US-QS-32 · SG-NAV-05 the address of the page carries the tab only: no layer, no position and no form of the address it is pushed from", async () => {
    setViewportWidth(360);
    show(SLOTS, `${PLANT}?tab=verlauf&sheet=other-layer&lfrom=4&from=2&form=measure&plant=e1`);
    const row = await screen.findByRole("link", { name: "Wachstum und Kurve" });
    expect(row.getAttribute("href")).toBe(`${PLANT}?tab=verlauf&page=verlauf`);
    cleanup();
    show(SLOTS, `${PLANT}?sheet=other-layer`);
    const link = await screen.findByRole("link", { name: /Wachstum: unbekannt/ });
    expect(link.getAttribute("href")).toBe(`${PLANT}?page=verlauf`);
  });

  it("US-QS-32 the row opens the page: one h1 'Verlauf', the chevron back to the plant, the page of the care module, and no tabs", async () => {
    setViewportWidth(360);
    show(SLOTS, `${PLANT}?tab=verlauf`);
    await userEvent.click(await screen.findByRole("link", { name: "Wachstum und Kurve" }));
    expect(address()).toBe(`${PLANT}?tab=verlauf&page=verlauf`);
    expect(step()).toBe("PUSH");
    expect(await screen.findByText("Kurve und Messungen der Pflanze")).toBeTruthy();
    const headings = screen.getAllByRole("heading", { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0]?.textContent).toBe("Verlauf");
    expect(screen.getByRole("button", { name: "Zurück zu Aloe" })).toBeTruthy();
    expect(screen.queryByRole("tab")).toBeNull();
  });

  it("US-QS-32 · SG-NAV-05 the chevron goes one entry back: the plant on the tab Verlauf, as it was left", async () => {
    setViewportWidth(360);
    show(SLOTS, `${PLANT}?tab=verlauf`);
    await userEvent.click(await screen.findByRole("link", { name: "Wachstum und Kurve" }));
    await userEvent.click(await screen.findByRole("button", { name: "Zurück zu Aloe" }));
    expect(address()).toBe(`${PLANT}?tab=verlauf`);
    expect(step()).toBe("POP");
    expect(await screen.findByRole("tab", { name: "Verlauf", selected: true })).toBeTruthy();
  });

  it("US-QS-32 · SG-NAV-05 a direct link to the page replaces itself by the plant, so Back never leaves the app", async () => {
    setViewportWidth(360);
    show(SLOTS, [{ pathname: PLANT, search: "?page=verlauf" }]);
    await userEvent.click(await screen.findByRole("button", { name: "Zurück zu Aloe" }));
    expect(address()).toBe(PLANT);
    expect(step()).toBe("REPLACE");
  });

  it("US-QS-32 · SG-NAV-05 a direct link or a reload on the page keeps the tab in the address: the chevron lands on the plant on that tab", async () => {
    setViewportWidth(360);
    show(SLOTS, [{ pathname: PLANT, search: "?tab=verlauf&page=verlauf" }]);
    await userEvent.click(await screen.findByRole("button", { name: "Zurück zu Aloe" }));
    expect(address()).toBe(`${PLANT}?tab=verlauf`);
    expect(step()).toBe("REPLACE");
    expect(await screen.findByRole("tab", { name: "Verlauf", selected: true })).toBeTruthy();
  });

  it("US-QS-32 the growth line of 'Überblick' is a link to the same page, with its chevron", async () => {
    setViewportWidth(360);
    show(SLOTS, PLANT);
    const panel = await screen.findByRole("tabpanel");
    const link = within(panel).getByRole("link", { name: /Wachstum: unbekannt/ });
    expect(link.getAttribute("href")).toBe(`${PLANT}?page=verlauf`);
    expect(link.querySelector("svg")).not.toBeNull();
    await userEvent.click(link);
    expect(address()).toBe(`${PLANT}?page=verlauf`);
    expect(await screen.findByText("Kurve und Messungen der Pflanze")).toBeTruthy();
    // Back returns to "Überblick", where the link was.
    await userEvent.click(screen.getByRole("button", { name: "Zurück zu Aloe" }));
    expect(address()).toBe(PLANT);
    expect(step()).toBe("POP");
  });

  it("US-QS-32 · P-09 a plant without a reading has no row to a page that would be empty: the tab keeps its own empty state", async () => {
    setViewportWidth(360);
    show(SLOTS, `${PLANT}?tab=verlauf`, [card({ lastMeasurement: null })]);
    const panel = await screen.findByRole("tabpanel");
    expect(within(panel).queryByRole("link", { name: "Wachstum und Kurve" })).toBeNull();
    expect(within(panel).getByText("Verlauf der Messungen")).toBeTruthy();
  });

  it("US-QS-32 without the page wired (no slot) there is no row and the growth line stays plain text", async () => {
    setViewportWidth(360);
    show({ ...SLOTS, course: undefined }, `${PLANT}?tab=verlauf`);
    const panel = await screen.findByRole("tabpanel");
    expect(within(panel).queryByRole("link", { name: "Wachstum und Kurve" })).toBeNull();
  });

  it("US-QS-32 · SG-NAV-09 · P-10 ?page=verlauf without the part wired, or a name that is no sub-page, shows the plant and drops the param by a replace", async () => {
    setViewportWidth(360);
    show({ ...SLOTS, course: undefined }, `${PLANT}?tab=pflege&page=verlauf`);
    expect(await screen.findByRole("tab", { name: "Pflege", selected: true })).toBeTruthy();
    await waitFor(() => expect(address()).toBe(`${PLANT}?tab=pflege`));
    expect(step()).toBe("REPLACE");
    cleanup();
    show(SLOTS, `${PLANT}?page=gibt-es-nicht`);
    expect(await screen.findByRole("tab", { name: "Überblick", selected: true })).toBeTruthy();
    await waitFor(() => expect(address()).toBe(PLANT));
    expect(step()).toBe("REPLACE");
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });

  it("US-QS-32 · SG-NAV-09 a number in ?page= is an old page number, not a sub-page: the page leaves it to the list that strips it", async () => {
    setViewportWidth(360);
    show(SLOTS, `${PLANT}?tab=verlauf&page=2`);
    expect(await screen.findByRole("tab", { name: "Verlauf", selected: true })).toBeTruthy();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });

  it("US-QS-32 · SG-NAV-09 a plant that does not exist keeps its address with ?page=verlauf and says why: the state names the cause, nothing is silent", async () => {
    setViewportWidth(360);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({ error: { code: "specimen.not_found", text: "x" } }, { status: 404 }),
      ),
    );
    show(SLOTS, [{ pathname: "/collection/plant/unbekannt", search: "?page=verlauf" }]);
    expect(await screen.findByRole("heading", { level: 1 })).toBeTruthy();
    expect(address()).toBe("/collection/plant/unbekannt?page=verlauf");
    vi.unstubAllGlobals();
  });

  it("US-QS-32 the system Back after the page pushed from the plant returns to it", async () => {
    setViewportWidth(360);
    show(SLOTS, [
      LIST,
      { pathname: PLANT, search: "?tab=verlauf" },
      { pathname: PLANT, search: "?tab=verlauf&page=verlauf", state: pushedFrom(PLANT) },
    ]);
    expect(await screen.findByText("Kurve und Messungen der Pflanze")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Browser zurück" }));
    expect(address()).toBe(`${PLANT}?tab=verlauf`);
  });
});
