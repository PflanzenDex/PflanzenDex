// @vitest-environment jsdom
import { cleanup, render as plainRender, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation, type InitialEntry } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { pushedState } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { delayLoads } from "@/shared/ui/skeleton.loading-contract";
import { swipeSideways } from "@/shared/patterns/elements/side-swipe/side-swipe.test-helpers";
import { installResizeObserver } from "@/shared/testing/resize-observer-mock";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { LightReferencePage } from "./light-reference-page";

installResizeObserver();

const PATH = "/collection/light-reference";
const PLACES = "/collection?view=plants&manage=locations";
const TITLE = "Lichtbedarf und Einstufung";
const BACK = "Zurück zu Standorte und Lichtzonen";
const SIGNED_OUT = "Du bist nicht angemeldet. Melde dich an.";

const zone = {
  id: "z1",
  name: "Zone 2",
  luxCeiling: 15000,
  ppfd: 300,
  sortOrder: 2,
  daylight: false,
};
const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

/** The fake server of the three reads of the page; `overview` and `zones` replace their answers. */
function fakeServer(
  answers: { overview?: () => Promise<Response>; zones?: () => Promise<Response> } = {},
) {
  const routes: Record<string, () => Promise<Response>> = {
    "/light-zones": answers.zones ?? (() => response(200, { zones: [zone] })),
    "/specimens/light-overview": answers.overview ?? (() => response(200, { rows: [] })),
    "/light-zones/derivation": () =>
      response(200, { kind: "zone", zone, level: 2, reason: "standard" }),
  };
  const calls: { method: string; url: string }[] = [];
  const fetchFn = vi.fn<typeof fetch>(async (url, init) => {
    const path = new URL(String(url)).pathname;
    calls.push({ method: init?.method ?? "GET", url: path });
    return (routes[path] ?? (() => response(404, {})))();
  });
  vi.stubGlobal("fetch", fetchFn);
  return { fetchFn, calls };
}

const shown = { address: "" };
function Address() {
  const { pathname, search } = useLocation();
  shown.address = `${pathname}${search}`;
  return null;
}

const render = (
  token: () => Promise<string | undefined> = async () => "tok",
  entries: InitialEntry[] = [PATH],
) =>
  plainRender(
    <MemoryRouter initialEntries={entries} initialIndex={entries.length - 1}>
      <Address />
      <AnnouncerProvider>
        <LightReferencePage api="http://api" token={token} />
      </AnnouncerProvider>
    </MemoryRouter>,
  );

/** The one h1 of the page and its way back: both stand in every state of the page (SG-HEAD-04, US-QS-32). */
function expectFrame() {
  expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(TITLE);
  expect(screen.getByRole("button", { name: BACK })).toBeTruthy();
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
beforeEach(() => setViewportWidth(360));

describe("US-QS-34 the page Lichtbedarf und Einstufung", () => {
  it("US-QS-34 · SG-TOUCH-07 a sideways swipe below the switch of the parts opens the next part", async () => {
    fakeServer();
    render();
    const parts = await screen.findByRole("group", { name: "Teil der Lichtangaben" });
    const chosen = () => within(parts).getByRole("button", { pressed: true }).textContent;
    const first = chosen();
    swipeSideways(parts.parentElement as HTMLElement);
    expect(chosen()).not.toBe(first);
    swipeSideways(parts.parentElement as HTMLElement, "right");
    expect(chosen()).toBe(first);
  });
});

describe("US-QS-32 · US-LIC-06 the page Lichtbedarf und Einstufung", () => {
  it("US-QS-32 has its one h1 and the back chevron while it loads", async () => {
    fakeServer();
    delayLoads();
    render();
    expect((await screen.findByRole("status")).textContent).toContain("werden geladen");
    expectFrame();
    expect(await screen.findByRole("heading", { name: "Lichtbedarf" })).toBeTruthy();
    expectFrame();
  });

  it("US-QS-32 keeps its one h1 and the back chevron when the load fails, and offers the retry (P-10)", async () => {
    fakeServer({
      zones: () => response(500, { error: { code: "server.error", text: "raw server text" } }),
    });
    render();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Es ist ein Fehler aufgetreten");
    expect(alert.textContent).not.toContain("raw server text");
    expectFrame();
    fakeServer();
    await userEvent.click(screen.getByRole("button", { name: "Erneut versuchen" }));
    expect(await screen.findByRole("heading", { name: "Lichtbedarf" })).toBeTruthy();
  });

  it('US-QS-32 without sign-in: error text with "Erneut versuchen", no call to the API (P-09)', async () => {
    const { fetchFn } = fakeServer();
    render(async () => undefined);
    expect((await screen.findByRole("alert")).textContent).toContain(SIGNED_OUT);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("US-QS-32 · SG-NAV-04 Back returns to the locations the page was opened from", async () => {
    fakeServer();
    render(undefined, [`${PLACES}&list=locations`, { pathname: PATH, state: pushedState() }]);
    await userEvent.click(screen.getByRole("button", { name: BACK }));
    expect(shown.address).toBe(`${PLACES}&list=locations`);
  });

  it("US-QS-32 · SG-NAV-04 opened by its address, Back leads to the locations", async () => {
    fakeServer();
    render();
    await userEvent.click(screen.getByRole("button", { name: BACK }));
    expect(shown.address).toBe(PLACES);
  });
});

describe("US-LIC-03 · US-LIC-04 the parts of the page", () => {
  it("US-LIC-04 the page shows the classification rules with the zone table of the account", async () => {
    // From 768 px the warnings stand under one heading; on a phone the list groups them in several parts.
    setViewportWidth(1024);
    fakeServer();
    render();
    await userEvent.click(await screen.findByRole("button", { name: "Regeln" }));
    expect(await screen.findByRole("heading", { name: "Einstufungsregeln" })).toBeTruthy();
    // US-QS-32: the zones are one grouped list, a labelled region with one row per zone.
    expect(screen.getByRole("region", { name: "Deine Lichtzonen" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Deine Lichtzonen", level: 3 })).toBeTruthy();
    // US-QS-15: the parts of the page are one scroll list, so the last one is there without a page turn.
    expect(screen.queryByRole("button", { name: "Weiter" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Warnzeichen" })).toBeTruthy();
  });

  it("US-LIC-03 a failing overview request keeps the rules usable and offers a retry", async () => {
    const failing = () => response(500, { error: { code: "server.error", text: "raw" } });
    const { fetchFn } = fakeServer({ overview: failing });
    render();
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Es ist ein Fehler aufgetreten",
    );
    await userEvent.click(screen.getByRole("button", { name: "Regeln" }));
    expect(screen.getByRole("heading", { name: "Einstufungsregeln" })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Übersicht" }));
    fetchFn.mockImplementation(async (url) =>
      new URL(String(url)).pathname === "/specimens/light-overview"
        ? response(200, { rows: [] })
        : response(200, { zones: [zone] }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Erneut versuchen" }));
    expect(await screen.findByText(/Noch keine Art: lege zuerst eine Pflanze an\./)).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("US-QS-15 · US-QS-19 shows one part at a time; its lists are scroll content, never pages (issue 1155)", async () => {
    const row = (id: string) => ({
      speciesId: id,
      speciesName: `Art ${id}`,
      lightDemandLux: 15000,
      position: null,
      zone,
    });
    fakeServer({ overview: () => response(200, { rows: [row("a"), row("b"), row("c")] }) });
    render();
    expect(
      (await screen.findByRole("button", { name: "Übersicht" })).getAttribute("aria-pressed"),
    ).toBe("true");
    // The species are the scroll content of the page (US-QS-15): no page of its own, no marker of a paging list.
    const list = screen.getByRole("grid", { name: "Lichtbedarf der Arten" });
    expect(list.hasAttribute("data-page-fit")).toBe(false);
    expect(screen.queryByRole("button", { name: "Weiter" })).toBeNull();
    for (const name of ["Art a", "Art b", "Art c"])
      expect(within(list).getByText(name)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Regeln" }));
    expect(screen.queryByText("Art c")).toBeNull();
    expect(screen.getByRole("heading", { name: "Einstufungsregeln" })).toBeTruthy();
  });
});

describe("US-LIC-01 determine the zone of a species on the page", () => {
  const derive = async () => {
    await userEvent.click(await screen.findByRole("button", { name: "Lichtbedarf" }));
    await userEvent.type(screen.getByLabelText("Lichtbedarf der Art"), "15000");
    await userEvent.click(screen.getByRole("button", { name: "Zone ermitteln" }));
  };

  it("queries the derivation of the API and shows zone and reason", async () => {
    const { calls } = fakeServer();
    render();
    await derive();
    expect(await screen.findByText("Lichtzone: Zone 2")).toBeTruthy();
    const get = calls.find((a) => a.url === "/light-zones/derivation");
    expect(get?.method).toBe("GET");
  });

  it("without sign-in while determining: error text instead of a call to the API", async () => {
    fakeServer();
    let signedIn = true;
    render(async () => (signedIn ? "tok" : undefined));
    await userEvent.click(await screen.findByRole("button", { name: "Lichtbedarf" }));
    signedIn = false;
    await userEvent.type(screen.getByLabelText("Lichtbedarf der Art"), "15000");
    await userEvent.click(screen.getByRole("button", { name: "Zone ermitteln" }));
    expect((await screen.findAllByText(SIGNED_OUT)).length).toBeGreaterThan(0);
  });
});
