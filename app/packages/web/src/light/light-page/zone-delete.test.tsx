// @vitest-environment jsdom
import {
  act,
  cleanup,
  render as plainRender,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { plain } from "@/shared/testing/plain-text";
import { installResizeObserver } from "@/shared/testing/resize-observer-mock";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { LayerHost } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { LightPage } from "./light-page";
import { expectInactiveOffline, goOffline, goOnline } from "@/shared/testing/network-state";

// The zone form holds the daylight switch (US-LIC-06): a Radix switch in a `<form>` measures its hidden input.
installResizeObserver();

// US-LIC-05: delete a light zone from its sheet at once, with the undo; a zone in use is refused at the first tap and the
// refusal names who uses it, each with a link (owner decision Q-122, issues 1952, 2072, 2745).
const address = { search: "" };
function Address() {
  address.search = useLocation().search;
  return null;
}
const render = (ui: React.ReactElement) =>
  plainRender(
    <MemoryRouter>
      <Address />
      <AnnouncerProvider>
        <LayerHost>{ui}</LayerHost>
      </AnnouncerProvider>
    </MemoryRouter>,
  );
const page = () => (
  <main id="inhalt">
    <LightPage api="http://api" token={async () => "tok"} />
  </main>
);

/** What the shared live region says (DS-69). */
const said = () =>
  plain(document.querySelector(".sr-only[aria-live=polite]")?.textContent?.trim() ?? "");
const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

const zone1 = {
  id: "z1",
  name: "Zone 1",
  luxCeiling: 5000,
  ppfd: 100,
  sortOrder: 1,
  daylight: false,
};
// Zone 2 is a daylight zone (US-LIC-06): the undo of its delete must bring the mark back.
const zone2 = {
  id: "z2",
  name: "Zone 2",
  luxCeiling: 15000,
  ppfd: 300,
  sortOrder: 2,
  daylight: true,
};
const bad = { id: "s1", name: "Bad", lightZoneId: "z2", kind: "indoor" as const };

interface Server {
  zones: {
    id: string;
    name: string;
    luxCeiling: number;
    ppfd: number | null;
    sortOrder: number;
    daylight: boolean;
  }[];
  /** The answer of `DELETE /light-zones/z2`: `null` deletes it, else the refusal. */
  refuse: { status: number; error: Record<string, unknown> } | null;
  /** The answer of `GET /light-zones/z2/users` (issue 1917): the users, or `null` for a failed read. */
  users: unknown[] | null;
}

type Answer = (body: unknown) => Promise<Response>;

/** The routes of the fake server: the writes land in `server` and show on the next read, as with the API. */
function routesOf(server: Server): Record<string, Answer> {
  return {
    "GET /light-zones": () => response(200, { zones: server.zones }),
    "GET /light-zones/z2/users": () =>
      server.users
        ? response(200, { users: server.users })
        : response(500, { error: { code: "input.invalid", text: "raw" } }),
    "GET /locations": () => response(200, { locations: [bad] }),
    "GET /hints": () => response(200, { hints: [] }),
    "GET /specimens/light-overview": () => response(200, { rows: [] }),
    "DELETE /light-zones/z2": () => {
      if (server.refuse) return response(server.refuse.status, { error: server.refuse.error });
      server.zones = server.zones.filter((z) => z.id !== "z2");
      return response(200, { id: "z2" });
    },
    "POST /light-zones": (body) => {
      server.zones.push({ ...(body as Omit<Server["zones"][number], "id">), id: "z9" });
      server.zones.sort((a, b) => a.sortOrder - b.sortOrder);
      return response(201, { id: "z9" });
    },
  };
}

function fakeServer(start: Partial<Server> = {}) {
  const server: Server = { zones: [zone1, zone2], refuse: null, users: [], ...start };
  const calls: { method: string; path: string; body: unknown }[] = [];
  const routes = routesOf(server);
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const path = new URL(String(url)).pathname;
      const method = init?.method ?? "GET";
      const body = init?.body ? (JSON.parse(String(init.body)) as unknown) : undefined;
      calls.push({ method, path, body });
      const answer = routes[`${method} ${path}`];
      return answer
        ? answer(body)
        : response(404, { error: { code: "input.invalid", text: "raw" } });
    }),
  );
  return { server, calls };
}

// A phone first (P-11): the layer is a sheet (a dialog) there.
beforeEach(() => setViewportWidth(390));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const openSheet = async () => {
  await userEvent.click(await screen.findByRole("button", { name: /^Zone 2\b/ }));
  return screen.findByRole("button", { name: "Lichtzone löschen" });
};
const inUse = (data: unknown[]) => ({
  status: 409,
  error: { code: "light_zone.in_use", text: "raw server text", data },
});
const UNDO = { name: "Rückgängig: Lichtzone „Zone 2“" };

describe("US-LIC-05 the button 'Lichtzone löschen' in the sheet of a zone", () => {
  it("US-LIC-05 · SG-BTN-03 is a red plain button, the last control of the sheet, 24 px under the fields and apart from the bar of the form", async () => {
    fakeServer();
    render(page());
    const remove = await openSheet();
    expect(remove.className.split(/\s+/)).toContain("text-destructive");
    expect(remove.className.split(/\s+/).some((c) => /^bg-/.test(c))).toBe(false);
    const section = remove.parentElement as HTMLElement;
    // The section gap of a sheet is 24 px (`gap-6`, SG-SHAPE-07); the form comes first, the button last.
    expect(section.className.split(/\s+/)).toContain("gap-6");
    const form = screen.getByRole("form", { name: "Zone 2 ändern" });
    expect(section.contains(form)).toBe(true);
    expect(form.contains(remove)).toBe(false);
    expect(form.compareDocumentPosition(remove)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    const buttons = section.querySelectorAll("button");
    expect(buttons.item(buttons.length - 1)).toBe(remove);
  });

  it("US-LIC-05 · SG-SHEET-06 · SG-FEED-03 an unused zone is deleted at once, with no question: the sheet closes and its row says 'Gelöscht · Rückgängig'", async () => {
    const { calls } = fakeServer();
    render(page());
    await userEvent.click(await openSheet());
    await waitFor(() => expect(said()).toBe("Lichtzone „Zone 2“ gelöscht."));
    expect(calls.filter((c) => c.method === "DELETE")).toHaveLength(1);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    // No second tap, no "Abbrechen": the question is gone (Q-122).
    expect(screen.queryByRole("button", { name: /Abbrechen/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /^„Zone 2“ löschen/ })).toBeNull();
    // The row of the zone stays in its place as the undo row for the window; it is not a button that opens the sheet any more.
    expect(screen.queryByRole("button", { name: /^Zone 2\b/ })).toBeNull();
    const undo = await screen.findByRole("button", UNDO);
    expect(plain(undo.parentElement?.textContent)).toBe("Gelöscht · Rückgängig");
    // No toast repeats the result (SG-FEED-01).
    expect(
      screen
        .queryAllByText("Lichtzone „Zone 2“ gelöscht.")
        .filter((e) => !e.hasAttribute("aria-live")),
    ).toEqual([]);
  });

  it("US-LIC-05 · SG-BASE-01 after the delete the focus lands on the heading of the list view, and 'Rückgängig' is a stop of the keyboard", async () => {
    fakeServer();
    render(page());
    await userEvent.click(await openSheet());
    const undo = await screen.findByRole("button", UNDO);
    const heading = screen.getByRole("heading", { level: 1, name: "Standorte und Lichtzonen" });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    for (let i = 0; i < 12 && document.activeElement !== undo; i++) await userEvent.tab();
    expect(document.activeElement).toBe(undo);
  });

  it("US-LIC-05 · US-LIC-06 · SG-FEED-03 'Rückgängig' sets the zone up again with its name, limits, place and daylight mark", async () => {
    const { calls } = fakeServer();
    render(page());
    await userEvent.click(await openSheet());
    await userEvent.click(await screen.findByRole("button", UNDO));
    expect(await screen.findByRole("button", { name: /^Zone 2\b/ })).toBeTruthy();
    expect(calls.find((c) => c.method === "POST" && c.path === "/light-zones")?.body).toEqual({
      name: "Zone 2",
      luxCeiling: 15000,
      ppfd: 300,
      sortOrder: 2,
      daylight: true,
    });
    expect(screen.queryByRole("button", { name: /^Rückgängig/ })).toBeNull();
    expect(said()).toBe("Lichtzone „Zone 2“ ist wieder da.");
  });

  it("US-LIC-05 · SG-FEED-03 the undo stays 8 s, then the row is gone", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      fakeServer();
      render(page());
      await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(await openSheet());
      await screen.findByRole("button", UNDO);
      await act(async () => void vi.advanceTimersByTime(7_000));
      expect(screen.queryByRole("button", { name: /^Rückgängig/ })).not.toBeNull();
      await act(async () => void vi.advanceTimersByTime(1_500));
      expect(screen.queryByRole("button", { name: /^Rückgängig/ })).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("US-LIC-05 · SG-FEED-03 an undo that is refused (name taken) says why and keeps nothing hidden (P-10)", async () => {
    const { server } = fakeServer();
    render(page());
    await userEvent.click(await openSheet());
    const undo = await screen.findByRole("button", UNDO);
    const post = vi.mocked(fetch).getMockImplementation();
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (url, init) =>
        init?.method === "POST"
          ? response(409, { error: { code: "light_zone.name_taken", text: "raw server text" } })
          : (post as typeof fetch)(url, init),
      ),
    );
    await userEvent.click(undo);
    expect(await screen.findByText("Eine Lichtzone mit diesem Namen gibt es schon.")).toBeTruthy();
    expect(server.zones.map((z) => z.id)).toEqual(["z1"]);
  });
});

describe("US-LIC-05 a zone in use is refused at the first tap and the refusal names who uses it (Q-122, issue 2072)", () => {
  const users = [
    { kind: "location", id: "s1", name: "Bad" },
    { kind: "specimen", id: "p1", name: "Efeu" },
    { kind: "specimen", id: "p2", name: "Calathea" },
  ];

  it("US-LIC-05 · P-10 the refusal says how many locations and plants use the zone and what to do, without any question before it", async () => {
    const { calls } = fakeServer({ refuse: inUse(users) });
    render(page());
    await userEvent.click(await openSheet());
    const alert = await screen.findByRole("alert");
    expect(plain(alert.textContent)).toBe(
      "Noch 1 Standort und 2 Pflanzen nutzen „Zone 2“. Ordne zuerst alles einer anderen Lichtzone zu.",
    );
    // One tap, one call: nothing asked first, nothing deleted, the sheet stays open.
    expect(calls.filter((c) => c.method === "DELETE")).toHaveLength(1);
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Lichtzone löschen" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Rückgängig/ })).toBeNull();
    expect(said()).not.toMatch(/gelöscht/);
  });

  it("US-LIC-05 · P-10 every user is a named row: a plant opens its page, a location is named without a second sheet (SG-SHEET-03)", async () => {
    fakeServer({ refuse: inUse(users) });
    render(page());
    await userEvent.click(await openSheet());
    await screen.findByRole("alert");
    const dialog = screen.getByRole("dialog");
    const plant = within(dialog).getByRole("link", { name: /Efeu/ });
    expect(plant.getAttribute("href")).toBe("/collection/plant/p1");
    expect(
      within(dialog)
        .getByRole("link", { name: /Calathea/ })
        .getAttribute("href"),
    ).toBe("/collection/plant/p2");
    expect(within(dialog).getByText("Bad")).toBeTruthy();
    expect(within(dialog).queryByRole("button", { name: /^Bad\b/ })).toBeNull();
    expect(within(dialog).queryByRole("link", { name: /^Bad\b/ })).toBeNull();
    expect(address.search).toBe("?sheet=zone-z2");
  });

  it("US-LIC-05 · P-10 the refusal comes into view, so a short phone does not leave it below the sheet", async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    try {
      fakeServer({ refuse: inUse(users) });
      render(page());
      await userEvent.click(await openSheet());
      const alert = await screen.findByRole("alert");
      expect(scroll.mock.contexts.some((el) => (el as Element).contains(alert))).toBe(true);
    } finally {
      delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
    }
  });

  it("US-LIC-05 a zone that one location uses says it in the singular", async () => {
    fakeServer({ refuse: inUse([users[0]]) });
    render(page());
    await userEvent.click(await openSheet());
    expect(plain((await screen.findByRole("alert")).textContent)).toBe(
      "Noch 1 Standort nutzt „Zone 2“. Ordne zuerst alles einer anderen Lichtzone zu.",
    );
  });

  it("US-LIC-05 a lamp or a wish that uses the zone is named in a row without a link and counted as another entry", async () => {
    fakeServer({
      refuse: inUse([
        { kind: "equipment", id: "q1", name: "Growlight" },
        { kind: "wish", id: "w1", name: "Monstera" },
      ]),
    });
    render(page());
    await userEvent.click(await openSheet());
    const alert = await screen.findByRole("alert");
    expect(plain(alert.textContent)).toContain("Noch 2 weitere Einträge nutzen „Zone 2“.");
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Growlight")).toBeTruthy();
    expect(within(dialog).getByText("Lampe")).toBeTruthy();
    expect(within(dialog).queryByRole("link", { name: /Growlight/ })).toBeNull();
  });

  it("US-LIC-05 a refusal of the database alone (no list) keeps the generic text of the code", async () => {
    fakeServer({ refuse: inUse([]) });
    render(page());
    await userEvent.click(await openSheet());
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Diese Lichtzone wird noch genutzt",
    );
  });

  it("US-LIC-05 · SG-BASE-01 a refused delete keeps the focus where it was: no move to the heading", async () => {
    fakeServer({ refuse: inUse(users) });
    render(page());
    const remove = await openSheet();
    await userEvent.click(remove);
    await screen.findByRole("alert");
    // The open layer hides the page behind it from the accessibility tree, so the heading is asked for with `hidden`.
    const heading = screen.getByRole("heading", {
      level: 1,
      name: "Standorte und Lichtzonen",
      hidden: true,
    });
    expect(document.activeElement).not.toBe(heading);
  });

  it("US-LIC-05 a zone of another account or gone already answers as not found: the text shows, nothing is held", async () => {
    fakeServer({ refuse: { status: 404, error: { code: "light_zone.not_found", text: "raw" } } });
    render(page());
    await userEvent.click(await openSheet());
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Rückgängig/ })).toBeNull();
  });
});

describe("US-LIC-05 · issue 1917 a zone in use has the delete off, and the reason stands there before any tap (SG-BTN-05)", () => {
  const users = [
    { kind: "location", id: "s1", name: "Bad" },
    { kind: "specimen", id: "p1", name: "Efeu" },
    { kind: "specimen", id: "p2", name: "Calathea" },
  ];

  it("US-LIC-05 the sheet reads who uses the zone when it opens and turns the button off with the reason next to it", async () => {
    const { calls } = fakeServer({ users });
    render(page());
    await userEvent.click(await screen.findByRole("button", { name: /^Zone 2\b/ }));
    const remove = await screen.findByRole("button", { name: "Lichtzone löschen" });
    await waitFor(() => expect((remove as HTMLButtonElement).disabled).toBe(true));
    const reason = within(screen.getByRole("dialog")).getByRole("status");
    expect(plain(reason.textContent)).toBe(
      "Noch 1 Standort und 2 Pflanzen nutzen „Zone 2“. Ordne zuerst alles einer anderen Lichtzone zu.",
    );
    expect(remove.getAttribute("aria-describedby")).toBe(reason.closest("[id]")?.id);
    expect(calls.filter((c) => c.path === "/light-zones/z2/users")).toHaveLength(1);
    expect(calls.filter((c) => c.method === "DELETE")).toHaveLength(0);
  });

  it("US-LIC-05 · P-10 every user is a named row before the tap: a plant links to its page, a location is named without a link", async () => {
    fakeServer({ users });
    render(page());
    await userEvent.click(await screen.findByRole("button", { name: /^Zone 2\b/ }));
    const dialog = await screen.findByRole("dialog");
    const plant = await within(dialog).findByRole("link", { name: /Efeu/ });
    expect(plant.getAttribute("href")).toBe("/collection/plant/p1");
    expect(within(dialog).getByText("Bad")).toBeTruthy();
    expect(within(dialog).queryByRole("link", { name: /^Bad\b/ })).toBeNull();
    // The reason is a notice, not an alarm: nothing is wrong yet (SG-FEED-01).
    expect(within(dialog).queryByRole("alert")).toBeNull();
  });

  it("US-LIC-05 a tap on the disabled button does nothing: no delete call, no refusal", async () => {
    const { calls } = fakeServer({ users });
    render(page());
    await userEvent.click(await screen.findByRole("button", { name: /^Zone 2\b/ }));
    const remove = await screen.findByRole("button", { name: "Lichtzone löschen" });
    await within(screen.getByRole("dialog")).findByRole("status");
    await userEvent.click(remove);
    expect(calls.filter((c) => c.method === "DELETE")).toHaveLength(0);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("US-LIC-05 · Q-122 an unused zone keeps the button on and is deleted at once, with no reason shown", async () => {
    const { calls } = fakeServer({ users: [] });
    render(page());
    const remove = await openSheet();
    await waitFor(() => expect(calls.some((c) => c.path === "/light-zones/z2/users")).toBe(true));
    expect((remove as HTMLButtonElement).disabled).toBe(false);
    expect(within(screen.getByRole("dialog")).queryByRole("status")).toBeNull();
    await userEvent.click(remove);
    await waitFor(() => expect(said()).toBe("Lichtzone „Zone 2“ gelöscht."));
    expect(calls.filter((c) => c.method === "DELETE")).toHaveLength(1);
  });

  it("US-LIC-05 · P-10 a failed read leaves the button on, and the refusal of the delete still names the users", async () => {
    const { calls } = fakeServer({ users: null, refuse: inUse(users) });
    render(page());
    const remove = await openSheet();
    await waitFor(() => expect(calls.some((c) => c.path === "/light-zones/z2/users")).toBe(true));
    expect((remove as HTMLButtonElement).disabled).toBe(false);
    await userEvent.click(remove);
    expect(plain((await screen.findByRole("alert")).textContent)).toBe(
      "Noch 1 Standort und 2 Pflanzen nutzen „Zone 2“. Ordne zuerst alles einer anderen Lichtzone zu.",
    );
  });

  it("US-LIC-05 · SG-BTN-05 the disabled plain button keeps its text neutral, not faded red", async () => {
    fakeServer({ users });
    render(page());
    await userEvent.click(await screen.findByRole("button", { name: /^Zone 2\b/ }));
    const remove = await screen.findByRole("button", { name: "Lichtzone löschen" });
    await waitFor(() => expect((remove as HTMLButtonElement).disabled).toBe(true));
    expect(remove.className.split(/\s+/)).toContain("disabled:text-muted-foreground");
  });
});

describe("US-QS-30 'Lichtzone löschen' and its undo write at once (US-LIC-05)", () => {
  afterEach(() => {
    goOnline();
    vi.restoreAllMocks();
  });

  it("US-QS-30 · offline both say why and send nothing; online both are active", async () => {
    const { calls } = fakeServer();
    render(page());
    const remove = await openSheet();
    goOffline();
    expectInactiveOffline(remove);
    await userEvent.click(remove);
    expect(calls.filter((c) => c.method === "DELETE")).toEqual([]);
    goOnline();
    await userEvent.click(remove);
    const undo = await screen.findByRole("button", UNDO);
    goOffline();
    expectInactiveOffline(undo);
    await userEvent.click(undo);
    expect(calls.filter((c) => c.method === "POST")).toEqual([]);
  });
});
