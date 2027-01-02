// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  MemoryRouter,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useNavigationType,
  useParams,
  type InitialEntry,
  type NavigateFunction,
} from "react-router";
import type { Species } from "@pflanzendex/core";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { RouteFocus } from "@/shared/platform/routing/route-focus/route-focus";
import { CARE_PROFILE_PAGE } from "@/shared/patterns/navigation/navigation/navigation";
import { BESIDE_FLAGS, pushedState } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { walkState } from "@/shared/patterns/navigation/walk/walk-order";
import { LayerHost } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { swipeSideways } from "@/shared/patterns/elements/side-swipe/side-swipe.test-helpers";
import { discardInput } from "@/shared/patterns/responsive/unsaved-input-dialog/unsaved-input-dialog.test-helpers";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { SpeciesPage } from "./species-page";
import type { SpeciesPageProps } from "./species-page.props";

// US-QS-34: the neighbours of the species page, walked in the order of the list that opened it. Its tabs stay tap only, and
// the page of my care profile has no neighbours.

beforeAll(() => {
  Element.prototype.setPointerCapture ??= () => undefined;
  Element.prototype.releasePointerCapture ??= () => undefined;
});
beforeEach(() => {
  setViewportWidth(360);
  vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const of = (id: string, latinName: string, germanName: string) =>
  ({
    id,
    latinName,
    germanName,
    genus: latinName.split(" ")[0],
    epithet: latinName.split(" ")[1],
    cultivar: null,
    englishName: null,
    synonyms: [],
    familyGerman: null,
    familyLatin: null,
    difficulty: 1,
    standardLevel: 2,
    lightDemandLux: 15000,
    softLeaf: false,
    dormancyFrom: null,
    dormancyUntil: null,
    locationHint: null,
    growthMeasure: "height",
    etiolationSigns: "Blätter kippen.",
    wateringHint: null,
    substrate: null,
    pruning: null,
    growthHacks: null,
    successCriteria: "Aufrecht.",
    botanicalStory: null,
    source: null,
    reviewStatus: "reviewed",
    createdBy: "user",
    own: false,
    version: 1,
  }) as Species;

const ALL = [
  of("a1", "Dracaena trifasciata", "Bogenhanf"),
  of("a2", "Pilea peperomioides", "Ufopflanze"),
  of("a3", "Monstera deliciosa", "Fensterblatt"),
];
const ORDER = ["a1", "a2", "a3"];

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

/** The catalog; `read` answers the read of one species by its own way. */
function server(read?: (id: string) => Promise<Response> | undefined) {
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url) => {
      const path = new URL(String(url)).pathname;
      if (path === "/species")
        return response(200, { species: ALL.map((s) => ({ ...s, hit: null })) });
      const id = path.split("/").at(-1) ?? "";
      const own = read?.(id);
      if (own) return own;
      const found = ALL.find((s) => s.id === id);
      return found
        ? response(200, found)
        : response(404, { error: { code: "species.not_found", text: "-" } });
    }),
  );
}

const base = { api: "http://api", token: async () => "tok", onChoose: vi.fn() };
type Extra = Partial<SpeciesPageProps>;

/** The page of the address, as the app wires it: the same element for every id. */
function ProfileRoute(props: { tab: "collection" | "discover"; extra: Extra }) {
  const { pageId } = useParams();
  return <SpeciesPage {...base} {...props.extra} openId={pageId ?? null} tab={props.tab} />;
}

let go: NavigateFunction = () => undefined;
function Where() {
  go = useNavigate();
  const { pathname, search } = useLocation();
  const type = useNavigationType();
  return (
    <>
      <span data-testid="address">{`${pathname}${search}`}</span>
      <span data-testid="step">{type}</span>
    </>
  );
}

function show(at: InitialEntry[], extra: Extra = {}) {
  return render(
    <MemoryRouter initialEntries={at} initialIndex={at.length - 1}>
      <AnnouncerProvider>
        <LayerHost>
          <main id="inhalt">
            <RouteFocus titleOf={() => "Entdecken"} />
            <Routes>
              <Route path="/discover" element={<SpeciesPage {...base} {...extra} />} />
              <Route
                path="/discover/species/:pageId"
                element={<ProfileRoute tab="discover" extra={extra} />}
              />
              <Route
                path="/collection/species/:pageId"
                element={<ProfileRoute tab="collection" extra={extra} />}
              />
            </Routes>
          </main>
        </LayerHost>
      </AnnouncerProvider>
      <Where />
    </MemoryRouter>,
  );
}

const LIST = "/discover?view=catalog";
const species = (id: string, search = "") => `/discover/species/${id}${search}`;
const opened = (id: string, search = "", order: readonly string[] = ORDER): InitialEntry => ({
  pathname: `/discover/species/${id}`,
  search,
  state: walkState(order, pushedState()),
});

const address = () => screen.getByTestId("address").textContent;
const step = () => screen.getByTestId("step").textContent;
const heading = (name: string, level = 1) => screen.findByRole("heading", { level, name });
const next = () => screen.getByRole("button", { name: "Nächste Art" });
const previous = () => screen.getByRole("button", { name: "Vorherige Art" });
const atEnd = (control: HTMLElement) => control.getAttribute("aria-disabled") === "true";
const noControls = () => {
  expect(screen.queryByRole("button", { name: "Nächste Art" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Vorherige Art" })).toBeNull();
};
const said = () =>
  [...document.querySelectorAll('[aria-live="polite"]')].map((node) => node.textContent).join(" ");
const selected = (name: string) => screen.getByRole("tab", { name }).getAttribute("aria-selected");

describe("US-QS-34 the neighbours of the species page", () => {
  it("US-QS-34 a species opened from a list steps to the previous and next one in the order of that list", async () => {
    server();
    show([LIST, opened("a2")]);
    await heading("Ufopflanze");
    await userEvent.click(next());
    await heading("Fensterblatt");
    expect(address()).toBe(species("a3"));
    expect(step()).toBe("REPLACE");
    await userEvent.click(previous());
    await heading("Ufopflanze");
    await userEvent.click(previous());
    await heading("Bogenhanf");
    expect(address()).toBe(species("a1"));
  });

  it("US-QS-34 at the first and at the last species the step stays in its place, shown inactive", async () => {
    server();
    show([LIST, opened("a1")]);
    await heading("Bogenhanf");
    expect(atEnd(previous())).toBe(true);
    expect(atEnd(next())).toBe(false);
    await userEvent.click(previous());
    expect(address()).toBe(species("a1"));
    await userEvent.click(next());
    await heading("Ufopflanze");
    await userEvent.click(next());
    await heading("Fensterblatt");
    expect(atEnd(next())).toBe(true);
    expect(atEnd(previous())).toBe(false);
  });

  it("US-QS-34 a species that no list opened has no controls, and a swipe does nothing", async () => {
    server();
    show([species("a2")]);
    const title = await heading("Ufopflanze");
    noControls();
    swipeSideways(title);
    expect(address()).toBe(species("a2"));
  });

  it("US-QS-34 the search hit list passes its order; after steps one Back returns to it with the focus on the last row", async () => {
    server();
    show([LIST]);
    await userEvent.click(await screen.findByRole("button", { name: /Bogenhanf/ }));
    await heading("Bogenhanf");
    await userEvent.click(next());
    await heading("Ufopflanze");
    await userEvent.click(next());
    await heading("Fensterblatt");
    await userEvent.click(screen.getByRole("button", { name: "Zurück zu Entdecken" }));
    await screen.findByRole("heading", { name: "Katalog" });
    expect(address()).toBe(LIST);
    const row = await screen.findByRole("button", { name: /Fensterblatt/ });
    await waitFor(() => expect(document.activeElement).toBe(row));
  });

  it("US-QS-34 a swipe steps and keeps the chosen tab; a tab is chosen by tap only", async () => {
    server();
    show([LIST, opened("a1", "?tab=care")]);
    await heading("Bogenhanf");
    swipeSideways(screen.getByRole("tabpanel"));
    await heading("Ufopflanze");
    expect(address()).toBe(species("a2", "?tab=care"));
    expect(selected("Pflege")).toBe("true");
    swipeSideways(screen.getByRole("tabpanel"), "right");
    await heading("Bogenhanf");
    expect(selected("Pflege")).toBe("true");
  });

  it("US-QS-34 the control that stepped keeps the focus, and the new species is announced", async () => {
    server();
    show([LIST, opened("a1")]);
    await heading("Bogenhanf");
    await userEvent.click(next());
    await heading("Ufopflanze");
    await waitFor(() => expect(said()).toContain("Ufopflanze"));
    await waitFor(() => expect(document.activeElement).toBe(next()));
  });

  it("US-QS-34 a neighbour without a German name is announced by its scientific name", async () => {
    server((id) =>
      id === "a2"
        ? response(200, { ...of("a2", "Pilea peperomioides", ""), germanName: null })
        : undefined,
    );
    show([LIST, opened("a1")]);
    await heading("Bogenhanf");
    await userEvent.click(next());
    await heading("Pilea peperomioides");
    await waitFor(() => expect(said()).toContain("Pilea peperomioides"));
  });

  it("US-QS-34 while the neighbour is read, the controls stay where they are", async () => {
    let answer: (r: Response) => void = () => undefined;
    server((id) => (id === "a2" ? new Promise<Response>((done) => (answer = done)) : undefined));
    show([LIST, opened("a1")]);
    await heading("Bogenhanf");
    await userEvent.click(next());
    await heading("Art");
    expect(next()).toBeTruthy();
    expect(previous()).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(next()));
    await act(async () => answer(await response(200, ALL[1])));
    await heading("Ufopflanze");
    await waitFor(() => expect(document.activeElement).toBe(next()));
  });

  it("US-QS-34 a neighbour that cannot be read says so and the walk goes on", async () => {
    server((id) =>
      id === "a2" ? response(404, { error: { code: "species.not_found", text: "-" } }) : undefined,
    );
    show([LIST, opened("a1")]);
    await heading("Bogenhanf");
    await userEvent.click(next());
    await screen.findByRole("alert");
    await userEvent.click(next());
    await heading("Fensterblatt");
  });

  it("US-QS-34 beside its list the step keeps the parts of that list in the address", async () => {
    setViewportWidth(1280);
    server();
    const search = "?view=species&q=blatt";
    show(
      [
        {
          pathname: "/collection/species/a1",
          search,
          state: walkState(ORDER, pushedState(BESIDE_FLAGS)),
        },
      ],
      { embedded: true },
    );
    await heading("Bogenhanf", 2);
    await userEvent.click(next());
    await heading("Ufopflanze", 2);
    expect(address()).toBe(`/collection/species/a2${search}`);
  });

  it("US-QS-34 the page of my care profile has no neighbours", async () => {
    server();
    const search = `?tab=care&page=${CARE_PROFILE_PAGE}`;
    show([LIST, opened("a2", search)], { profileSection: () => <p>Mein Profil</p> });
    const title = await heading("Mein Pflegeprofil");
    noControls();
    swipeSideways(title);
    expect(address()).toBe(species("a2", search));
  });

  it("US-QS-34 an existing species that a proposal opens belongs to no list and has no controls", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (url, init) => {
        if (init?.method === "POST")
          return response(409, {
            error: {
              code: "species.duplicate",
              text: "-",
              details: [{ field: "latinName", code: "species.duplicate" }],
              data: { existing: ALL[0] },
            },
          });
        const path = new URL(String(url)).pathname;
        return path === "/species" ? response(200, { species: [] }) : response(200, ALL[0]);
      }),
    );
    show([LIST]);
    await userEvent.click(await screen.findByRole("button", { name: "Art vorschlagen" }));
    await screen.findByRole("dialog", { name: "Art vorschlagen" });
    await userEvent.type(screen.getByLabelText(/Lateinischer Name/), "Dracaena trifasciata");
    await userEvent.selectOptions(screen.getByLabelText(/Wachstumsmaß/), "height");
    await userEvent.click(screen.getByRole("button", { name: "Weiter" }));
    await screen.findByText(/Schritt 2 von 2/);
    await userEvent.type(screen.getByLabelText(/Vergeilungsanzeichen/), "x");
    await userEvent.type(screen.getByLabelText(/Erfolgskriterien/), "y");
    await userEvent.selectOptions(await screen.findByLabelText(/Schwierigkeit/), "1");
    await userEvent.selectOptions(screen.getByLabelText(/Standard-Lichtzone/), "2");
    await userEvent.type(screen.getByLabelText(/Lichtbedarf/), "15000");
    await userEvent.click(screen.getByRole("button", { name: "Vorschlag sichern" }));
    await userEvent.click(await screen.findByRole("button", { name: /Vorhandene Art ansehen/ }));
    await discardInput();
    await heading("Bogenhanf");
    noControls();
    act(() => void go(-1));
    await screen.findByRole("heading", { name: "Katalog" });
  });
});
