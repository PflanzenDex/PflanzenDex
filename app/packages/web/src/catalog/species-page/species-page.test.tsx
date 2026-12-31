// @vitest-environment jsdom
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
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
import { ERROR_TEXTS, type Species } from "@pflanzendex/core";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "@/shared/data";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { pushedState } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { SEARCH_KEY } from "../species-hooks";
import { SpeciesPage } from "./species-page";
import { delayLoads } from "@/shared/ui/skeleton.loading-contract";
import { discardInput } from "@/shared/patterns/responsive/unsaved-input-dialog/unsaved-input-dialog.test-helpers";

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const species = {
  id: "a1",
  latinName: "Dracaena trifasciata",
  genus: "Dracaena",
  epithet: "trifasciata",
  cultivar: null,
  germanName: "Bogenhanf",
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
} as Species;

function fakeServer(opts: { species?: unknown[]; proposal?: () => Promise<Response> } = {}) {
  const query: string[] = [];
  const fetchFn = vi.fn<typeof fetch>(async (url, init) => {
    const u = new URL(String(url));
    if (init?.method === "POST") return opts.proposal ? opts.proposal() : response(201, species);
    if (u.pathname === "/species") {
      query.push(u.searchParams.get("q") ?? "");
      return response(200, { species: opts.species ?? [] });
    }
    return response(200, species);
  });
  vi.stubGlobal("fetch", fetchFn);
  return { query };
}

type PageProps = Partial<Parameters<typeof SpeciesPage>[0]>;
const base = { api: "http://api", token: async () => "tok", onChoose: vi.fn() };

/** The route of a species page in its tab (US-QS-32): the id is the parameter of the address, as the app's route reads it. */
function ProfileRoute(props: { tab: "collection" | "discover"; extra: PageProps }) {
  const { pageId } = useParams();
  return <SpeciesPage {...base} {...props.extra} openId={pageId ?? null} tab={props.tab} />;
}

/** Shows where the router is, so a test reads the address a click leads to (and how it got there). */
let go: NavigateFunction = () => undefined;
function Address() {
  go = useNavigate();
  const l = useLocation();
  return <p data-testid="address">{`${l.pathname}${l.search} ${useNavigationType()}`}</p>;
}

/**
 * The catalog at `/discover` and the species page of each tab, as the app wires them: a hit opens the page at its address,
 * and a page given by `openId` starts there. `entries` replaces the history of the router.
 */
const pageAt = (entries: InitialEntry[], extra: PageProps = {}, index?: number) => (
  <MemoryRouter initialEntries={entries} {...(index === undefined ? {} : { initialIndex: index })}>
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
      <Route path="/collection" element={<p>Sammlung der Arten</p>} />
    </Routes>
    <Address />
  </MemoryRouter>
);

const page = (extra: PageProps = {}) =>
  extra.openId
    ? pageAt([`/discover/species/${extra.openId}`], extra)
    : pageAt(["/discover?view=catalog"], extra);
const hit = { ...species, hit: null };

beforeAll(() => {
  Element.prototype.setPointerCapture ??= () => undefined;
  Element.prototype.releasePointerCapture ??= () => undefined;
});
beforeEach(() => setViewportWidth(360));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/**
 * Both steps of the proposal layer (US-QS-21): the name and the growth measure on step 1, then the two texts on step 2.
 * The Latin name is typed first.
 */
async function toStepTwo(etiolation = "x", success = "y") {
  await userEvent.type(screen.getByLabelText(/Lateinischer Name/), "Dracaena trifasciata");
  await userEvent.selectOptions(screen.getByLabelText(/Wachstumsmaß/), "height");
  await userEvent.click(screen.getByRole("button", { name: "Weiter" }));
  await screen.findByText(/Schritt 2 von 2/);
  await userEvent.type(screen.getByLabelText(/Vergeilungsanzeichen/), etiolation);
  await userEvent.type(screen.getByLabelText(/Erfolgskriterien/), success);
}

async function fillProposal(etiolation: string, success: string) {
  await toStepTwo(etiolation, success);
  await userEvent.selectOptions(await screen.findByLabelText(/Schwierigkeit/), "1");
  await userEvent.selectOptions(screen.getByLabelText(/Standard-Lichtzone/), "2");
  await userEvent.type(screen.getByLabelText(/Lichtbedarf/), "15000");
}

describe("US-BES-01 Seite Arten", () => {
  it('empty catalog: says what to do and offers "Art vorschlagen" (P-09)', async () => {
    fakeServer();
    render(page());
    expect(await screen.findByText("Der gemeinsame Katalog ist noch leer")).toBeTruthy();
    expect(screen.getByText(/Schlage die erste Art vor/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Art vorschlagen" })).toBeTruthy();
  });

  it("searches after typing with the search text and opens the profile from which the species is chosen", async () => {
    const { query } = fakeServer({ species: [hit] });
    const onChoose = vi.fn();
    render(page({ onChoose }));
    await userEvent.click(await screen.findByRole("button", { name: /Dracaena trifasciata/ }));
    expect(await screen.findByRole("heading", { name: "Bogenhanf" })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Pflanze anlegen" }));
    expect(onChoose).toHaveBeenCalledWith(expect.objectContaining({ id: "a1" }));
    expect(query[0]).toBe("");
  });

  it("the search passes the typed text to the API", async () => {
    const { query } = fakeServer({ species: [hit] });
    render(page());
    await userEvent.type(await screen.findByLabelText("Lateinischer oder deutscher Name"), "Bogen");
    await vi.waitFor(() => expect(query).toContain("Bogen"), { timeout: 2000 });
  });

  it("without sign-in the search shows the error text instead of an empty list (P-10)", async () => {
    fakeServer();
    render(page({ token: async () => undefined }));
    expect((await screen.findByRole("alert")).textContent).toContain(
      ERROR_TEXTS["access.not_signed_in"],
    );
  });

  it("US-BES-01 · DS-48 a failed search offers to try again and then lists the hits (DS-26, P-09)", async () => {
    let failing = true;
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () =>
        failing
          ? response(500, { error: { code: "input.invalid", text: "roher Servertext" } })
          : response(200, { species: [hit] }),
      ),
    );
    render(page());
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).not.toContain("roher Servertext");
    failing = false;
    await userEvent.click(screen.getByRole("button", { name: "Erneut versuchen" }));
    expect(await screen.findByRole("button", { name: /Dracaena trifasciata/ })).toBeTruthy();
  });

  it("US-BES-01 · DS-48 the search shows a skeleton with one status while it loads", async () => {
    fakeServer({ species: [hit] });
    delayLoads();
    render(page());
    expect((await screen.findByRole("status")).textContent).toContain("Suche läuft");
    expect(await screen.findByRole("button", { name: /Dracaena trifasciata/ })).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("a profile that cannot be loaded shows the error and the way back to the search", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (url) =>
        new URL(String(url)).pathname === "/species"
          ? response(200, { species: [hit] })
          : response(404, { error: { code: "species.not_found", text: "Art nicht gefunden." } }),
      ),
    );
    render(page());
    await userEvent.click(await screen.findByRole("button", { name: /Dracaena trifasciata/ }));
    expect((await screen.findByRole("alert")).textContent).toContain(
      ERROR_TEXTS["species.not_found"],
    );
    // The next step is a link to the parent of the page, not a silent fallback to the search (SG-NAV-09, US-QS-32).
    await userEvent.click(screen.getByRole("link", { name: "Zurück zu Entdecken" }));
    expect(await screen.findByRole("heading", { name: "Katalog" })).toBeTruthy();
    expect(screen.getByTestId("address").textContent).toBe("/discover?view=catalog REPLACE");
  });

  it("US-QS-32 · SG-COLOR-04 a saved proposal says in one neutral line that only the keeper sees it until it is reviewed, with no amber and no Prüfliste", async () => {
    fakeServer();
    render(page());
    await userEvent.click(await screen.findByRole("button", { name: "Art vorschlagen" }));
    await screen.findByRole("dialog", { name: "Art vorschlagen" });
    await fillProposal("Blätter kippen.", "Aufrecht.");
    await userEvent.click(screen.getByRole("button", { name: "Vorschlag sichern" }));
    const result = await screen.findByRole("status");
    expect(result.textContent).toBe("Vorschlag gesichert. Nur du siehst ihn, bis er geprüft ist.");
    expect(result.className).not.toMatch(/warning/);
    expect(result.className).toContain("border-border");
    expect(result.textContent).not.toContain("Prüfliste");
    expect(await screen.findByRole("heading", { name: "Bogenhanf" })).toBeTruthy();
    // The page replaced the entry of the proposal layer, so the chevron goes back to the catalog, not to the form (US-QS-32).
    await userEvent.click(screen.getByRole("button", { name: "Zurück zu Entdecken" }));
    expect(await screen.findByRole("heading", { name: "Katalog" })).toBeTruthy();
    expect(screen.queryByText(/Vorschlag gesichert/)).toBeNull();
    expect(screen.getByTestId("address").textContent).toBe("/discover?view=catalog POP");
  });

  it("US-LIC-01 the form asks for the soft-leaf flag and explains its effect on the zone derivation", async () => {
    fakeServer();
    render(page());
    await userEvent.click(await screen.findByRole("button", { name: "Art vorschlagen" }));
    await screen.findByRole("dialog", { name: "Art vorschlagen" });
    await toStepTwo();
    const field = screen.getByLabelText(/Weichblättrige C3-Pflanze/) as HTMLSelectElement;
    expect(field.value).toBe("");
    expect(field.required).toBe(false);
    expect(field.getAttribute("aria-describedby")).toBeTruthy();
    expect(screen.getByText(/nie automatisch in die stärkere Zone/)).toBeTruthy();
  });

  it("a duplicate offers the existing species and opens it", async () => {
    fakeServer({
      proposal: () =>
        response(409, {
          error: {
            code: "species.duplicate",
            text: "Diese Art gibt es schon.",
            details: [{ field: "latinName", code: "species.duplicate" }],
            data: { existing: species },
          },
        }),
    });
    render(page());
    await userEvent.click(await screen.findByRole("button", { name: "Art vorschlagen" }));
    await screen.findByRole("dialog", { name: "Art vorschlagen" });
    await fillProposal("x", "y");
    await userEvent.click(screen.getByRole("button", { name: "Vorschlag sichern" }));
    const message = await screen.findByRole("alert");
    expect(message.textContent).toContain(ERROR_TEXTS["species.duplicate"]);
    const name = screen.getByLabelText(/Lateinischer Name/);
    expect(name.getAttribute("aria-describedby")).toContain(message.id);
    expect(name.getAttribute("aria-invalid")).toBe("true");
    // US-QS-32 · SG-TYPE-08: German name first, the scientific one in italics.
    const existing = screen.getByRole("button", {
      name: "Vorhandene Art ansehen: Bogenhanf (Dracaena trifasciata)",
    });
    expect(existing.querySelector("i")?.textContent).toBe("Dracaena trifasciata");
    await userEvent.click(existing);
    // Leaving drops the typed proposal, so it asks first (US-QS-32, SG-FORM-06).
    await discardInput();
    expect(await screen.findByRole("heading", { name: "Bogenhanf" })).toBeTruthy();
  });

  it("US-QS-03 · P-10 a key conflict of a proposal offers 'Hinweis schließen', which clears the notice, keeps the input and frees the key", async () => {
    fakeServer({
      proposal: () =>
        response(409, { error: { code: "idempotency.key_conflict", text: "raw server text" } }),
    });
    render(page());
    await userEvent.click(await screen.findByRole("button", { name: "Art vorschlagen" }));
    await screen.findByRole("dialog", { name: "Art vorschlagen" });
    await fillProposal("x", "y");
    await userEvent.click(screen.getByRole("button", { name: "Vorschlag sichern" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Deine erste Eingabe ist gesichert.");
    await userEvent.click(within(alert).getByRole("button", { name: "Hinweis schließen" }));
    expect(screen.queryByRole("alert")).toBeNull();
    expect((screen.getByLabelText(/Vergeilungsanzeichen/) as HTMLTextAreaElement).value).toBe("x");
    await userEvent.click(screen.getByRole("button", { name: "Vorschlag sichern" }));
    await screen.findByRole("alert");
    const keys = vi
      .mocked(fetch)
      .mock.calls.filter(([, init]) => init?.method === "POST")
      .map(([, init]) => (init?.headers as Record<string, string>)["Idempotency-Key"]);
    expect(keys).toHaveLength(2);
    expect(keys[1]).not.toBe(keys[0]);
  }, 20_000);

  it("US-BES-01 · DS-48 an invalid submission focuses the first invalid field and links its German message", async () => {
    fakeServer();
    render(page());
    await userEvent.click(await screen.findByRole("button", { name: "Art vorschlagen" }));
    await screen.findByRole("dialog", { name: "Art vorschlagen" });
    await userEvent.click(screen.getByRole("button", { name: "Weiter" }));
    const name = screen.getByLabelText(/Lateinischer Name/);
    await vi.waitFor(() => expect(document.activeElement).toBe(name));
    const message = screen.getByText("Gib den lateinischen Namen an.");
    expect(name.getAttribute("aria-describedby")).toContain(message.id);
    expect(screen.getByLabelText(/Wachstumsmaß/).getAttribute("aria-invalid")).toBe("true");
    // The first step does not let go until its fields are valid; the optional light fields have not been shown yet.
    expect(screen.queryByLabelText(/Schwierigkeit/)).toBeNull();
  });

  it("US-BES-01 · DS-48 a lux value outside the allowed range is refused before sending", async () => {
    fakeServer();
    render(page());
    await userEvent.click(await screen.findByRole("button", { name: "Art vorschlagen" }));
    await screen.findByRole("dialog", { name: "Art vorschlagen" });
    await toStepTwo();
    await userEvent.type(screen.getByLabelText(/Lichtbedarf/), "0");
    await userEvent.click(screen.getByRole("button", { name: "Vorschlag sichern" }));
    // P-08 (#1003): an empty difficulty stays unknown and is not an error.
    expect(screen.getByLabelText(/Schwierigkeit/).getAttribute("aria-invalid")).not.toBe("true");
    expect(await screen.findByText(/ganze Zahl zwischen 1 und 200.000/)).toBeTruthy();
    expect(vi.mocked(fetch).mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
  });
});

describe("US-QS-14 · US-QS-15 the species route is a page with one page header", () => {
  it("US-QS-14 the profile opened from outside has exactly one h1, and its back control sits in that page header", async () => {
    fakeServer();
    render(page({ openId: "a1" }));
    await screen.findByRole("heading", { level: 1, name: "Bogenhanf" });
    const title = screen.getByRole("heading", { level: 1 });
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    const header = title.closest("[data-page-header]") as HTMLElement | null;
    expect(header).not.toBeNull();
    expect(
      within(header as HTMLElement).getByRole("button", { name: "Zurück zu Entdecken" }),
    ).toBeTruthy();
  });
});

describe("US-POK-09 open a species profile from outside", () => {
  it("US-POK-09 with openId the page starts on the profile of that species", async () => {
    fakeServer();
    render(page({ openId: "a1" }));
    expect(await screen.findByRole("heading", { name: "Bogenhanf" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Zurück zu Entdecken" })).toBeTruthy();
  });
});

describe("US-BES-09 · US-QS-32 my care profile is a page under the species (SG-SHEET-01, SG-NAV-04)", () => {
  /** What the app wires below the page: the id of the species and the way out of its form. */
  const section = (id: string, onCancel: () => void) => (
    <button type="button" onClick={onCancel}>{`Profilformular ${id}`}</button>
  );
  const careTab = async () => userEvent.click(await screen.findByRole("tab", { name: "Pflege" }));
  /** "Pflegeprofil bearbeiten" stands on the tab "Pflege" (issue 1985). */
  const opener = async () => {
    await careTab();
    return screen.findByRole("link", { name: "Pflegeprofil bearbeiten" });
  };
  const address = () => screen.getByTestId("address").textContent;
  const carePage = () => screen.findByRole("heading", { level: 1, name: "Mein Pflegeprofil" });
  const back = () => screen.getByRole("button", { name: "Zurück zu Bogenhanf" });

  it("US-BES-09 'Pflegeprofil bearbeiten' pushes a page with its one h1 and the section of the species, no dialog", async () => {
    fakeServer();
    render(page({ openId: "a1", profileSection: section }));
    expect(screen.queryByText("Profilformular a1")).toBeNull();
    await userEvent.click(await opener());
    expect(await carePage()).toBeTruthy();
    expect(screen.getByRole("button", { name: "Profilformular a1" })).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(address()).toBe("/discover/species/a1?tab=care&page=care-profile PUSH");
  });

  it("US-QS-32 the chevron names the species and leads one entry back to its tab 'Pflege' (SG-HEAD-04, SG-NAV-05)", async () => {
    fakeServer();
    render(page({ openId: "a1", profileSection: section }));
    await userEvent.click(await opener());
    await carePage();
    await userEvent.click(await screen.findByRole("button", { name: "Zurück zu Bogenhanf" }));
    expect((await screen.findByRole("tab", { name: "Pflege" })).getAttribute("aria-selected")).toBe(
      "true",
    );
    expect(address()).toBe("/discover/species/a1?tab=care POP");
  });

  it("US-QS-32 'Abbrechen' of the form is the same way back as the chevron", async () => {
    fakeServer();
    render(page({ openId: "a1", profileSection: section }));
    await userEvent.click(await opener());
    await userEvent.click(await screen.findByRole("button", { name: "Profilformular a1" }));
    expect(address()).toBe("/discover/species/a1?tab=care POP");
  });

  it("US-QS-32 a direct link goes back by replacing the page with the species on the tab 'Pflege'", async () => {
    fakeServer();
    render(
      pageAt(["/collection/species/a1?page=care-profile&field=lichtbedarf"], {
        profileSection: section,
      }),
    );
    await carePage();
    await screen.findByRole("button", { name: "Zurück zu Bogenhanf" });
    await userEvent.click(back());
    expect(address()).toBe("/collection/species/a1?tab=care REPLACE");
  });

  it("US-QS-32 Q-98 the old address ?sheet=care leads to the page by replace and keeps the other parameters", async () => {
    fakeServer();
    render(
      pageAt(["/discover/species/a1?sheet=care&field=lichtbedarf"], {
        profileSection: section,
      }),
    );
    expect(await carePage()).toBeTruthy();
    expect(address()).toBe(
      "/discover/species/a1?field=lichtbedarf&page=care-profile&tab=care REPLACE",
    );
  });

  it("US-QS-32 the chosen tab of the species stays in the address and replaces its entry (SG-NAV-05)", async () => {
    fakeServer();
    render(page({ openId: "a1" }));
    await userEvent.click(await screen.findByRole("tab", { name: "Herkunft" }));
    expect(address()).toBe("/discover/species/a1?tab=origin REPLACE");
    await userEvent.click(screen.getByRole("tab", { name: "Steckbrief" }));
    expect(address()).toBe("/discover/species/a1 REPLACE");
  });

  it("US-BES-09 DS-59 beside its list the page has the pane's title bar and an h2", async () => {
    setViewportWidth(1280);
    fakeServer();
    render(
      pageAt(["/collection/species/a1?page=care-profile"], {
        embedded: true,
        profileSection: section,
      }),
    );
    const heading = await screen.findByRole("heading", { level: 2, name: "Mein Pflegeprofil" });
    expect(heading.closest("[data-pane-bar]")).not.toBeNull();
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
  });

  it("P-10 a species that cannot be read says so on the page, with the way back to the list", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () =>
        response(404, { error: { code: "species.not_found", text: "x" } }),
      ),
    );
    render(pageAt(["/discover/species/a1?page=care-profile"], { profileSection: section }));
    expect(await screen.findByText("Die Art konnte nicht geladen werden")).toBeTruthy();
    expect(screen.queryByText("Profilformular a1")).toBeNull();
    expect(screen.getByRole("link", { name: "Zurück zu Entdecken" })).toBeTruthy();
  });

  it("NFR-13 the opener of my care profile grows with its label: a minimum height instead of a fixed one (issue 1217)", async () => {
    fakeServer();
    render(page({ openId: "a1", profileSection: () => null }));
    const link = await opener();
    expect(link.className).toContain("min-h-[44px]");
    expect(link.className).not.toMatch(/(^| )h-\d/);
  });

  it("US-QS-15 SG-SHAPE-08 no card around the profile on a page of its own: no card surface and no padding of its own above its tabs, so the content starts at the page margin (issue 3071)", async () => {
    fakeServer();
    render(page({ openId: "a1", profileSection: () => null }));
    const tabs = await screen.findByRole("tablist");
    for (let node = tabs.parentElement; node; node = node.parentElement) {
      expect(node.className).not.toMatch(/(^| )(bg-card|rounded-2xl|border-border)( |$)/);
      expect(node.className).not.toMatch(/(^| |:)p[xylrse]?-/);
    }
  });
});

describe("US-BES-01 the page starts with the search", () => {
  it("the page starts with the search and loads, without inventing anything", async () => {
    fakeServer();
    delayLoads();
    render(page());
    expect(screen.getByRole("heading", { name: "Katalog" })).toBeTruthy();
    expect((await screen.findByRole("status")).textContent).toContain("Suche läuft");
  });
});

/**
 * Answers every search by hand (US-QS-07): a request waits in `asked` until its `answer` is called, so a test can hold
 * the answer of a new term and look at the screen meanwhile.
 */
function manualSearch() {
  const asked: { term: string; answer: (hits: unknown[]) => void }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>((url) => {
      const u = new URL(String(url));
      if (u.pathname !== "/species") return response(200, species);
      return new Promise<Response>((resolve) => {
        asked.push({
          term: u.searchParams.get("q") ?? "",
          answer: (hits) =>
            resolve(new Response(JSON.stringify({ species: hits }), { status: 200 })),
        });
      });
    }),
  );
  return asked;
}
const other = { ...species, id: "a2", latinName: "Sansevieria cylindrica", hit: null };

describe("US-QS-07 the catalog search keeps its status until the new hits are there", () => {
  it("US-QS-07 while the new term is answered the status shows and the old hits stay on screen; the answer ends the status", async () => {
    const asked = manualSearch();
    render(page());
    await vi.waitFor(() => expect(asked).toHaveLength(1));
    asked[0]?.answer([hit]);
    await screen.findByRole("button", { name: /Dracaena trifasciata/ });
    await userEvent.type(screen.getByLabelText("Lateinischer oder deutscher Name"), "Zylinder");
    await vi.waitFor(() => expect(asked.map((a) => a.term)).toContain("Zylinder"));
    expect(screen.getByRole("status").textContent).toContain("Suche läuft");
    expect(screen.getByRole("button", { name: /Dracaena trifasciata/ })).toBeTruthy();
    asked.find((a) => a.term === "Zylinder")?.answer([other]);
    expect(await screen.findByRole("button", { name: /Sansevieria cylindrica/ })).toBeTruthy();
    // The search status holds for the hold after the new hits arrived (US-QS-14, D5, issue 1772).
    await vi.waitFor(() => expect(screen.queryByRole("status")).toBeNull());
  });

  it("US-QS-07 a background refetch of the term on screen shows no status", async () => {
    const client = createQueryClient();
    const asked = manualSearch();
    function WithClient({ children }: { children: ReactNode }) {
      return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    }
    render(page(), { wrapper: WithClient });
    await vi.waitFor(() => expect(asked).toHaveLength(1));
    asked[0]?.answer([hit]);
    await screen.findByRole("button", { name: /Dracaena trifasciata/ });
    await act(async () => {
      void client.invalidateQueries({ queryKey: SEARCH_KEY });
    });
    await vi.waitFor(() => expect(asked).toHaveLength(2));
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getByRole("button", { name: /Dracaena trifasciata/ })).toBeTruthy();
    asked[1]?.answer([hit]);
  });
});

describe("US-QS-21 the proposal opens as a layer", () => {
  const at = (path: string) => pageAt([path], { embedded: true });

  it("US-QS-21 'Art vorschlagen' opens the layer named in the address with one primary action; Escape closes it", async () => {
    fakeServer({ species: [hit] });
    render(at("/discover?view=catalog"));
    await userEvent.click(await screen.findByRole("button", { name: "Art vorschlagen" }));
    const layer = await screen.findByRole("dialog", { name: "Art vorschlagen" });
    expect(screen.getByTestId("address").textContent).toContain("sheet=propose");
    const filled = within(layer)
      .getAllByRole("button")
      .filter((b) => b.className.includes("bg-primary"));
    expect(filled.map((b) => b.textContent)).toEqual(["Weiter"]);
    await userEvent.keyboard("{Escape}");
    await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("US-QS-24 step 2 keeps the optional light and details behind Mehr Angaben, the save sits in the bar with Abbrechen and Zurück is a plain button under the fields, and no heading repeats the layer title", async () => {
    fakeServer({ species: [hit] });
    render(at("/discover?view=catalog&sheet=propose"));
    const layer = await screen.findByRole("dialog", { name: "Art vorschlagen" });
    await toStepTwo();
    expect(
      within(layer)
        .getAllByRole("heading")
        .map((h) => h.textContent),
    ).toEqual(["Art vorschlagen"]);
    const more = within(layer).getByText("Mehr Angaben").closest("details") as HTMLDetailsElement;
    expect(more.open).toBe(false);
    expect(more.contains(within(layer).getByLabelText(/Schwierigkeit/))).toBe(true);
    expect(more.contains(within(layer).getByLabelText(/Lichtbedarf/))).toBe(true);
    expect(more.contains(within(layer).getByLabelText(/Vergeilungsanzeichen/))).toBe(false);
    const save = within(layer).getByRole("button", { name: "Vorschlag sichern" });
    const cancel = within(layer).getByRole("button", { name: "Abbrechen" });
    expect(cancel.compareDocumentPosition(save) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    // One top bar holds both (SG-SHEET-04): Abbrechen in its leading cell, the confirming action in its trailing cell.
    expect(cancel.closest("[data-top-bar]")).not.toBeNull();
    expect(cancel.closest("[data-top-bar]")).toBe(save.closest("[data-top-bar]"));
    expect(layer.querySelector("[class*='sticky'][class*='bottom-0']")).toBeNull();
    // "Zurück" to step 1 is not part of the bar (SG-SHEET-04) and not sticky.
    const back = within(layer).getByRole("button", { name: "Zurück" });
    expect(back.parentElement).not.toBe(save.parentElement);
  });

  it("US-QS-21 a link with ?sheet=propose opens the layer, and saving leaves it for the new profile", async () => {
    fakeServer();
    render(at("/discover?view=catalog&sheet=propose"));
    await screen.findByRole("dialog", { name: "Art vorschlagen" });
    await fillProposal("x", "y");
    await userEvent.click(screen.getByRole("button", { name: "Vorschlag sichern" }));
    expect(await screen.findByRole("heading", { name: "Bogenhanf" })).toBeTruthy();
    // The layer closes over the guard of the typed input, then the profile is pushed: one step back is the catalog.
    await vi.waitFor(() =>
      expect(screen.getByTestId("address").textContent).toBe("/discover/species/a1 PUSH"),
    );
    await act(async () => void go(-1));
    expect(screen.getByTestId("address").textContent).toBe("/discover?view=catalog POP");
    expect(screen.queryByRole("dialog")).toBeNull();
  }, 20_000);

  it("US-QS-21 a refusal by code shows its German text in the layer (FR-QG-11)", async () => {
    fakeServer({
      proposal: () =>
        response(409, {
          error: { code: "species.duplicate", text: "roh", data: { existing: species } },
        }),
    });
    render(at("/discover?view=catalog&sheet=propose"));
    await screen.findByRole("dialog", { name: "Art vorschlagen" });
    await fillProposal("x", "y");
    await userEvent.click(screen.getByRole("button", { name: "Vorschlag sichern" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(ERROR_TEXTS["species.duplicate"]);
    expect(alert.textContent).not.toContain("roh");
  }, 20_000);
});

describe("US-QS-21 propose in two steps", () => {
  it("US-QS-21 step 1 asks for the name and the growth, step 2 for the two texts and the optional light, and saves; Zurück keeps the entries", async () => {
    fakeServer();
    render(page());
    await userEvent.click(await screen.findByRole("button", { name: "Art vorschlagen" }));
    await screen.findByRole("dialog", { name: "Art vorschlagen" });
    expect(screen.getByText(/Schritt 1 von 2/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Vorschlag sichern" })).toBeNull();
    await toStepTwo();
    expect(await screen.findByText(/Schritt 2 von 2/)).toBeTruthy();
    expect(screen.queryByLabelText(/Lateinischer Name/)).toBeNull();
    expect(screen.getByRole("button", { name: "Vorschlag sichern" })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Zurück" }));
    expect(((await screen.findByLabelText(/Lateinischer Name/)) as HTMLInputElement).value).toBe(
      "Dracaena trifasciata",
    );
  });

  it("US-QS-21 the visibility notice is one sentence of at most 60 characters, so it stays within two lines at 360 px", async () => {
    fakeServer();
    render(page());
    await userEvent.click(await screen.findByRole("button", { name: "Art vorschlagen" }));
    const layer = await screen.findByRole("dialog", { name: "Art vorschlagen" });
    const notice = within(layer).getByText(/Nur du siehst die Art/);
    expect((notice.textContent ?? "").split(/[.;] /).length).toBeLessThanOrEqual(1);
    expect((notice.textContent ?? "").length).toBeLessThanOrEqual(60);
  });

  it("US-QS-32 · SG-COLOR-04 the visibility hint of the sheet is a neutral line: no warning token, no border, no Prüfliste", async () => {
    fakeServer();
    render(page());
    await userEvent.click(await screen.findByRole("button", { name: "Art vorschlagen" }));
    const layer = await screen.findByRole("dialog", { name: "Art vorschlagen" });
    const notice = within(layer).getByText("Nur du siehst die Art, bis sie geprüft ist.");
    expect(notice.className).toContain("text-muted-foreground");
    expect(notice.className).not.toMatch(/warning|border/);
    expect(within(layer).queryByText(/Prüfliste/)).toBeNull();
  });

  it("US-QS-21 a refusal of a step-1 field on step 2 brings step 1 back with the message on the field", async () => {
    fakeServer({
      proposal: () =>
        response(409, {
          error: {
            code: "species.duplicate",
            text: "roh",
            details: [{ field: "latinName", code: "species.duplicate" }],
            data: { existing: species },
          },
        }),
    });
    render(page());
    await userEvent.click(await screen.findByRole("button", { name: "Art vorschlagen" }));
    await screen.findByRole("dialog", { name: "Art vorschlagen" });
    await toStepTwo();
    await userEvent.click(screen.getByRole("button", { name: "Vorschlag sichern" }));
    const name = await screen.findByLabelText(/Lateinischer Name/);
    expect(name.getAttribute("aria-invalid")).toBe("true");
  }, 20_000);
});

describe("US-QS-15 · US-QS-21 the quick filters are an option of the page (issue 2587)", () => {
  it("US-QS-15 · US-QS-21 without quickFilters, as the collection's hand-over renders it, the page shows no chips and the layer no such checkbox", async () => {
    fakeServer({ species: [hit] });
    render(page());
    expect(await screen.findByText("Dracaena trifasciata")).toBeTruthy();
    expect(screen.queryByRole("group", { name: "Schnellfilter" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Noch nicht gefangen" })).toBeNull();
  });

  it("US-QS-15 · US-QS-21 with quickFilters the chips show; Noch nicht gefangen is a filter of the server, so the browser hides no hit itself (FR-BES-24)", async () => {
    fakeServer({ species: [hit, { ...hit, id: "b2", latinName: "Ficus lyrata" }] });
    render(page({ quickFilters: true }));
    expect(await screen.findByText("Dracaena trifasciata")).toBeTruthy();
    expect(screen.getByRole("group", { name: "Schnellfilter" })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Noch nicht gefangen" }));
    expect(await screen.findByText("Ficus lyrata")).toBeTruthy();
    expect(screen.getByText("Dracaena trifasciata")).toBeTruthy();
  });
});

const notFound = () =>
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url) =>
      new URL(String(url)).pathname === "/species"
        ? response(200, { species: [hit] })
        : response(404, { error: { code: "species.not_found", text: "Art nicht gefunden." } }),
    ),
  );

describe("US-QS-32 · SG-NAV-09 · SG-STATE-01 a species page that cannot be read says so under a heading", () => {
  it("US-QS-32 a page of its own has the title of the error as its one h1, and the link to the parent below it", async () => {
    notFound();
    render(page({ openId: "unbekannt" }));
    const title = await screen.findByRole("heading", {
      name: "Die Art konnte nicht geladen werden",
    });
    expect(title.tagName).toBe("H1");
    expect(screen.getByRole("link", { name: "Zurück zu Entdecken" })).toBeTruthy();
  });

  it("US-QS-32 in the pane beside a list (embedded) the list's page owns the h1, so the title is an h2", async () => {
    notFound();
    render(page({ openId: "unbekannt", embedded: true }));
    const title = await screen.findByRole("heading", {
      name: "Die Art konnte nicht geladen werden",
    });
    expect(title.tagName).toBe("H2");
  });
});

describe("US-QS-32 · SG-NAV-04 · SG-NAV-08 the species page is a page pushed in the stack of its tab", () => {
  it("US-QS-32 a hit of the catalog opens the species page at its own address, pushed: Back and the chevron return to the catalog", async () => {
    fakeServer({ species: [hit] });
    render(page());
    await userEvent.click(await screen.findByRole("button", { name: /Dracaena trifasciata/ }));
    expect(await screen.findByRole("heading", { level: 1, name: "Bogenhanf" })).toBeTruthy();
    expect(screen.getByTestId("address").textContent).toBe("/discover/species/a1 PUSH");
    // The search is gone from the page: it is no longer a view inside the profile address (SG-NAV-09).
    expect(screen.queryByRole("heading", { name: "Katalog" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Zurück zu Entdecken" }));
    expect(await screen.findByRole("heading", { name: "Katalog" })).toBeTruthy();
    expect(screen.getByTestId("address").textContent).toBe("/discover?view=catalog POP");
  });

  it("US-VAR-03 the address of a merged entry moves to the entry that took it over, in place of the old one (P-10)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (url) => {
        const id = new URL(String(url)).pathname.split("/").at(-1);
        return response(200, { ...species, ...(id === "old" ? { mergedFrom: "old" } : {}) });
      }),
    );
    render(page({ openId: "old" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Bogenhanf" })).toBeTruthy();
    expect(screen.getByTestId("address").textContent).toBe("/discover/species/a1 REPLACE");
  });

  it("US-QS-32 · SG-NAV-02 the search text lives in the address by replace, so Back from the page shows the same search", async () => {
    fakeServer({ species: [hit] });
    render(page());
    await userEvent.type(await screen.findByLabelText("Lateinischer oder deutscher Name"), "Bogen");
    await vi.waitFor(
      () =>
        expect(screen.getByTestId("address").textContent).toBe(
          "/discover?view=catalog&q=Bogen REPLACE",
        ),
      { timeout: 2000 },
    );
    await userEvent.click(await screen.findByRole("button", { name: /Dracaena trifasciata/ }));
    await screen.findByRole("heading", { level: 1, name: "Bogenhanf" });
    await userEvent.click(screen.getByRole("button", { name: "Zurück zu Entdecken" }));
    expect(
      ((await screen.findByLabelText("Lateinischer oder deutscher Name")) as HTMLInputElement)
        .value,
    ).toBe("Bogen");
  });

  it("US-QS-32 the search starts with the text of the address, and a link with a start text takes it when the address has none", async () => {
    const { query } = fakeServer({ species: [hit] });
    render(pageAt(["/discover?view=catalog&q=Dra"]));
    expect(
      ((await screen.findByLabelText("Lateinischer oder deutscher Name")) as HTMLInputElement)
        .value,
    ).toBe("Dra");
    await vi.waitFor(() => expect(query).toContain("Dra"), { timeout: 2000 });
    cleanup();
    render(pageAt(["/discover?view=catalog"], { initialSearch: "Ficus" }));
    expect(
      ((await screen.findByLabelText("Lateinischer oder deutscher Name")) as HTMLInputElement)
        .value,
    ).toBe("Ficus");
  });

  it("US-QS-32 the page of the Sammlung names its parent in the chevron, and the app pushed it: the chevron goes one entry back", async () => {
    fakeServer();
    render(
      pageAt(
        [
          "/collection?view=species&sort=difficulty",
          { pathname: "/collection/species/a1", state: pushedState() },
        ],
        {},
        1,
      ),
    );
    await screen.findByRole("heading", { level: 1, name: "Bogenhanf" });
    expect(screen.queryByRole("button", { name: "Zurück zu Entdecken" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Zurück zur Sammlung" }));
    expect(await screen.findByText("Sammlung der Arten")).toBeTruthy();
    expect(screen.getByTestId("address").textContent).toBe(
      "/collection?view=species&sort=difficulty POP",
    );
  });

  it("US-QS-32 a direct link has nothing of the app below it: the chevron replaces the page by the place of its tab", async () => {
    fakeServer();
    render(pageAt(["/collection/species/a1"]));
    await userEvent.click(await screen.findByRole("button", { name: "Zurück zur Sammlung" }));
    expect(await screen.findByText("Sammlung der Arten")).toBeTruthy();
    expect(screen.getByTestId("address").textContent).toBe("/collection?view=species REPLACE");
  });

  it("US-QS-32 · SG-NAV-09 a species that does not exist shows its empty state with a link to the tab it was opened from, never the search", async () => {
    notFound();
    render(pageAt(["/collection/species/gone"]));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(ERROR_TEXTS["species.not_found"]);
    expect(screen.queryByRole("heading", { name: "Katalog" })).toBeNull();
    const link = within(alert).getByRole("link", { name: "Zurück zur Sammlung" });
    expect(link.getAttribute("href")).toBe("/collection?view=species");
    cleanup();
    notFound();
    render(pageAt(["/discover/species/gone"]));
    const other = await screen.findByRole("alert");
    expect(
      within(other).getByRole("link", { name: "Zurück zu Entdecken" }).getAttribute("href"),
    ).toBe("/discover?view=catalog");
  });

  it("US-QS-32 the saved-proposal line comes with the page the proposal opened, not with any page of the same species", async () => {
    fakeServer();
    render(pageAt(["/discover/species/a1"]));
    await screen.findByRole("heading", { level: 1, name: "Bogenhanf" });
    expect(screen.queryByText(/Vorschlag gesichert/)).toBeNull();
  });
});

describe("US-QS-32 · SG-HEAD-04 · DS-59 the species page in the side pane has its own title bar", () => {
  beforeEach(() => setViewportWidth(1280));

  const bar = () => document.querySelector<HTMLElement>("[data-pane-bar]");
  const body = () => document.querySelector<HTMLElement>("[data-pane-body]");

  it("US-QS-32 the bar at the top of the pane holds the way back to the tab and the German name as the one heading; the scientific one stands once, below the bar", async () => {
    fakeServer();
    render(pageAt(["/collection/species/a1"], { embedded: true }));
    const title = await screen.findByRole("heading", { level: 2, name: "Bogenhanf" });
    expect(bar()?.contains(title)).toBe(true);
    expect(
      within(bar() as HTMLElement).getByRole("button", { name: "Zurück zur Sammlung" }),
    ).toBeTruthy();
    expect(bar()?.nextElementSibling).toBe(body());
    expect(screen.getByText("Dracaena trifasciata").classList.contains("italic")).toBe(true);
    expect(bar()?.textContent).not.toContain("Dracaena trifasciata");
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
  });

  it("US-QS-32 the card around the page does not scroll and has no padding of its own: the bar stays on top, and only the region below it scrolls", async () => {
    fakeServer();
    render(pageAt(["/collection/species/a1"], { embedded: true }));
    await screen.findByRole("heading", { level: 2, name: "Bogenhanf" });
    const card = (bar() as HTMLElement).closest(".rounded-2xl") as HTMLElement;
    expect(card.className).toContain("overflow-hidden");
    expect(card.className).not.toMatch(/(^| )(p|px|py)-/);
    expect(card.className).not.toContain("md:p-7");
    expect(body()?.className).toContain("overflow-y-auto");
    expect(body()?.hasAttribute("data-scroll-region")).toBe(true);
  });

  it("US-QS-32 the way back of the bar goes where the chevron of the page goes", async () => {
    fakeServer();
    render(
      pageAt(
        [
          "/collection?view=species&sort=difficulty",
          { pathname: "/collection/species/a1", state: pushedState() },
        ],
        { embedded: true },
        1,
      ),
    );
    await userEvent.click(
      within(
        (await screen.findByRole("heading", { level: 2, name: "Bogenhanf" })).closest(
          "[data-pane-bar]",
        ) as HTMLElement,
      ).getByRole("button", { name: "Zurück zur Sammlung" }),
    );
    expect(await screen.findByText("Sammlung der Arten")).toBeTruthy();
    expect(screen.getByTestId("address").textContent).toBe(
      "/collection?view=species&sort=difficulty POP",
    );
  });

  it("US-QS-32 the line of a saved proposal stands first in the region under the bar, never above it", async () => {
    fakeServer();
    render(
      pageAt([{ pathname: "/discover/species/a1", state: { proposalSaved: true } }], {
        embedded: true,
      }),
    );
    const note = await screen.findByText(/Vorschlag gesichert/);
    expect(body()?.firstElementChild?.firstElementChild).toBe(note);
    expect(bar()?.contains(note)).toBe(false);
  });

  it("US-QS-32 · SG-STATE-02 while the profile loads the skeleton has the shape of the bar and the region, so nothing moves when it arrives", async () => {
    fakeServer();
    delayLoads();
    render(pageAt(["/collection/species/a1"], { embedded: true }));
    await screen.findByRole("status");
    expect(bar()).not.toBeNull();
    expect(bar()?.nextElementSibling).toBe(body());
    expect(screen.queryByRole("heading")).toBeNull();
    await screen.findByRole("heading", { level: 2, name: "Bogenhanf" });
    expect(bar()?.nextElementSibling).toBe(body());
  });

  it("US-QS-32 a page of its own (below 1024 px, not embedded) has the page header in its flow, with no pane bar", async () => {
    setViewportWidth(360);
    fakeServer();
    render(pageAt(["/collection/species/a1"]));
    await screen.findByRole("heading", { level: 1, name: "Bogenhanf" });
    expect(bar()).toBeNull();
    expect(body()).toBeNull();
  });
});

describe("US-QS-32 · SG-HEAD-02 issue 2962 the line of a saved proposal in the pane does not wait for the profile", () => {
  beforeEach(() => setViewportWidth(1280));

  it("US-QS-32 while the profile loads the line already stands first in the region under the bar, and it stays there", async () => {
    fakeServer();
    delayLoads();
    render(
      pageAt([{ pathname: "/discover/species/a1", state: { proposalSaved: true } }], {
        embedded: true,
      }),
    );
    const early = await screen.findByText(/Vorschlag gesichert/);
    expect(screen.queryByRole("heading")).toBeNull();
    const body = () => document.querySelector<HTMLElement>("[data-pane-body]");
    expect(body()?.firstElementChild?.firstElementChild).toBe(early);
    await screen.findByRole("heading", { level: 2, name: "Bogenhanf" });
    expect(body()?.firstElementChild?.firstElementChild).toBe(
      screen.getByText(/Vorschlag gesichert/),
    );
    expect(screen.getAllByText(/Vorschlag gesichert/)).toHaveLength(1);
  });
});
