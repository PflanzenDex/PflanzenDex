// @vitest-environment jsdom
import { act, cleanup, render as plainRender, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { plain } from "@/shared/testing/plain-text";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { LayerHost } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { LightPage } from "./light-page";
import { expectInactiveOffline, goOffline, goOnline } from "@/shared/testing/network-state";

// US-LIC-05: delete a location from its sheet, the refusal with the count of plants, the line of the zone (Q-122, Q-126, Q-139).
const render = (ui: React.ReactElement) =>
  plainRender(
    <MemoryRouter>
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
const zone2 = {
  id: "z2",
  name: "Zone 2",
  luxCeiling: 15000,
  ppfd: 300,
  sortOrder: 2,
  daylight: false,
};
const bad = { id: "s1", name: "Bad", lightZoneId: "z1", kind: "indoor" as const };
const plant = (n: number) => ({ kind: "specimen", id: `p${n}`, name: `Pflanze ${n}` });
const plants = (count: number) => Array.from({ length: count }, (_, i) => plant(i + 1));

interface Server {
  locations: { id: string; name: string; lightZoneId: string | null; kind: string }[];
  /** What stands at the location `s1`, as `GET /locations/s1/users` reports it. */
  users: unknown[];
  /** The answer of `DELETE /locations/s1`: `null` deletes it, else the refusal. */
  refuse: { status: number; error: Record<string, unknown> } | null;
  usersFail: boolean;
  /** The archived plants that lose the location with the delete, as `DELETE /locations/s1` names them (US-LIC-05). */
  released: unknown[];
  /** `POST /specimens/reattach-location` fails with a server error while this is set. */
  reattachFails: boolean;
}

type Answer = (body: unknown) => Promise<Response>;

/** The routes of the fake server: the writes land in `server` and show on the next read, as with the API. */
function routesOf(server: Server): Record<string, Answer> {
  const gone = () => {
    server.locations = server.locations.filter((l) => l.id !== "s1");
    return response(200, { id: "s1", released: server.released });
  };
  return {
    "GET /light-zones": () => response(200, { zones: [zone1, zone2] }),
    "GET /locations": () => response(200, { locations: server.locations }),
    "GET /hints": () => response(200, { hints: [] }),
    "GET /specimens/light-overview": () => response(200, { rows: [] }),
    "GET /locations/s1/users": () =>
      server.usersFail
        ? response(500, { error: { code: "internal", text: "raw" } })
        : response(200, { users: server.users }),
    "DELETE /locations/s1": () =>
      server.refuse ? response(server.refuse.status, { error: server.refuse.error }) : gone(),
    "PUT /locations/s1": (body) => {
      server.locations = [{ ...bad, ...(body as object) }];
      return response(200, {});
    },
    "POST /specimens/reattach-location": (body) =>
      server.reattachFails
        ? response(500, { error: { code: "internal", text: "raw" } })
        : response(200, { reattached: (body as { specimenIds: string[] }).specimenIds }),
    "POST /locations": (body) => {
      server.locations.push({
        id: "s9",
        ...(body as { name: string; lightZoneId: null; kind: string }),
      });
      return response(201, { id: "s9" });
    },
  };
}

function fakeServer(start: Partial<Server> = {}) {
  const server: Server = {
    locations: [bad],
    users: [],
    refuse: null,
    usersFail: false,
    released: [],
    reattachFails: false,
    ...start,
  };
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

const openSheet = async (name = /^Bad\b/) => {
  await userEvent.click(await screen.findByRole("button", { name }));
  return screen.findByRole("button", { name: "Standort löschen" });
};
const reasonOf = (error: Record<string, unknown>) => ({
  status: 409,
  error: { code: "location.in_use", text: "raw server text", ...error },
});

describe("US-LIC-05 the button 'Standort löschen' in the sheet of a location", () => {
  it("US-LIC-05 · SG-BTN-03 is a red plain button, the last control of the sheet, 24 px under the fields and apart from the bar of the form", async () => {
    fakeServer();
    render(page());
    const remove = await openSheet();
    expect(remove.className.split(/\s+/)).toContain("text-destructive");
    expect(remove.className.split(/\s+/).some((c) => /^bg-/.test(c))).toBe(false);
    const section = remove.parentElement as HTMLElement;
    // The section gap of a sheet is 24 px (`gap-6`, SG-SHAPE-07); the form comes first, the button last.
    expect(section.className.split(/\s+/)).toContain("gap-6");
    const form = screen.getByRole("form", { name: "Bad ändern" });
    expect(section.contains(form)).toBe(true);
    expect(form.contains(remove)).toBe(false);
    expect(form.compareDocumentPosition(remove)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    const buttons = section.querySelectorAll("button");
    expect(buttons.item(buttons.length - 1)).toBe(remove);
  });

  it("US-LIC-05 · SG-SHEET-06 · SG-FEED-03 an empty location is deleted at once, with no dialog: the sheet closes and its row says 'Gelöscht · Rückgängig'", async () => {
    const { calls } = fakeServer();
    render(page());
    await userEvent.click(await openSheet());
    await waitFor(() => expect(said()).toBe("Standort „Bad“ gelöscht."));
    expect(calls.filter((c) => c.method === "DELETE")).toHaveLength(1);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    // The row of the location stays in its place as the undo row for the window; it is not a button of the sheet any more.
    expect(screen.queryByRole("button", { name: /^Bad\b/ })).toBeNull();
    const undo = await screen.findByRole("button", { name: "Rückgängig: Standort „Bad“" });
    expect(plain(undo.parentElement?.textContent)).toBe("Gelöscht · Rückgängig");
    // No toast repeats the result (SG-FEED-01).
    expect(
      screen.queryAllByText("Standort „Bad“ gelöscht.").filter((e) => !e.hasAttribute("aria-live")),
    ).toEqual([]);
  });

  it("US-LIC-05 · SG-BASE-01 after the delete the focus lands on the heading of the list view, and 'Rückgängig' is a stop of the keyboard", async () => {
    fakeServer();
    render(page());
    await userEvent.click(await openSheet());
    const undo = await screen.findByRole("button", { name: "Rückgängig: Standort „Bad“" });
    const heading = screen.getByRole("heading", { level: 1, name: "Standorte und Lichtzonen" });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    for (let i = 0; i < 12 && document.activeElement !== undo; i++) await userEvent.tab();
    expect(document.activeElement).toBe(undo);
  });

  it("US-LIC-05 · SG-FEED-03 'Rückgängig' sets up the location again with its name, zone and kind", async () => {
    const { calls } = fakeServer({
      locations: [{ id: "s1", name: "Bad", lightZoneId: "z2", kind: "outdoor" }],
    });
    render(page());
    await userEvent.click(await openSheet());
    await userEvent.click(
      await screen.findByRole("button", { name: "Rückgängig: Standort „Bad“" }),
    );
    expect(await screen.findByRole("button", { name: /^Bad\b/ })).toBeTruthy();
    expect(calls.find((c) => c.method === "POST" && c.path === "/locations")?.body).toEqual({
      name: "Bad",
      lightZoneId: "z2",
      kind: "outdoor",
    });
    expect(screen.queryByRole("button", { name: /^Rückgängig/ })).toBeNull();
    expect(said()).toBe("Standort „Bad“ ist wieder da.");
  });

  it("US-LIC-05 · SG-FEED-03 the undo stays 8 s, then the row is gone", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      fakeServer();
      render(page());
      await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(await openSheet());
      await screen.findByRole("button", { name: "Rückgängig: Standort „Bad“" });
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
    const undo = await screen.findByRole("button", { name: "Rückgängig: Standort „Bad“" });
    const post = vi.mocked(fetch).getMockImplementation();
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (url, init) =>
        init?.method === "POST"
          ? response(409, { error: { code: "location.name_taken", text: "raw server text" } })
          : (post as typeof fetch)(url, init),
      ),
    );
    await userEvent.click(undo);
    expect(await screen.findByText("Einen Standort mit diesem Namen gibt es schon.")).toBeTruthy();
    expect(server.locations).toHaveLength(0);
  });

  it("US-LIC-05 · P-10 a location with 6 plants is refused at the button: nothing is deleted, the sheet stays open and the text names the count", async () => {
    fakeServer({ refuse: reasonOf({ data: plants(6) }), users: plants(6) });
    render(page());
    await userEvent.click(await openSheet());
    const alert = await screen.findByRole("alert");
    expect(plain(alert.textContent)).toBe("Hier stehen noch 6 Pflanzen. Stelle sie zuerst um.");
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Standort löschen" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Rückgängig/ })).toBeNull();
    expect(said()).not.toMatch(/gelöscht/);
  });

  it("US-LIC-05 · P-10 the refusal comes into view, so a short phone does not leave it below the sheet", async () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    try {
      fakeServer({ refuse: reasonOf({ data: plants(2) }), users: plants(2) });
      render(page());
      await userEvent.click(await openSheet());
      const alert = await screen.findByRole("alert");
      expect(scroll.mock.contexts.some((el) => (el as Element).contains(alert))).toBe(true);
    } finally {
      delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
    }
  });

  it("US-LIC-05 a location with one plant says it in the singular", async () => {
    fakeServer({ refuse: reasonOf({ data: plants(1) }), users: plants(1) });
    render(page());
    await userEvent.click(await openSheet());
    expect(plain((await screen.findByRole("alert")).textContent)).toBe(
      "Hier steht noch 1 Pflanze. Stelle sie zuerst um.",
    );
  });

  it("US-LIC-05 a location that a sensor uses keeps the generic text of the code and names the user (P-10)", async () => {
    fakeServer({
      refuse: reasonOf({ data: [{ kind: "equipment", id: "q1", name: "Feuchte" }] }),
    });
    render(page());
    await userEvent.click(await openSheet());
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Dieser Standort wird noch genutzt");
    expect(alert.textContent).not.toMatch(/Hier ste/);
    expect(alert.textContent).toContain("Feuchte");
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("US-LIC-05 a refusal of the database alone (no list, e.g. a care profile) keeps the generic text", async () => {
    fakeServer({ refuse: reasonOf({}) });
    render(page());
    await userEvent.click(await openSheet());
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Dieser Standort wird noch genutzt",
    );
  });

  it("US-LIC-05 a location of another account or gone already answers as not found: the text shows, nothing is held", async () => {
    fakeServer({ refuse: { status: 404, error: { code: "location.not_found", text: "raw" } } });
    render(page());
    await userEvent.click(await openSheet());
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Rückgängig/ })).toBeNull();
  });
});

describe("US-LIC-05 archived plants do not block a delete, and the undo gives the location back to them (owner decision 2026-12-13)", () => {
  const archived = [
    { kind: "specimen", id: "a1", name: "Alter Efeu" },
    { kind: "specimen", id: "a2", name: "Alte Calathea" },
  ];
  const undoOf = () => screen.findByRole("button", { name: "Rückgängig: Standort „Bad“" });
  const posts = (calls: { method: string; path: string; body: unknown }[], path: string) =>
    calls.filter((c) => c.method === "POST" && c.path === path);

  it("US-LIC-05 a location with only archived plants is deleted at once, like an empty one: no dialog, no count", async () => {
    const { calls } = fakeServer({ released: archived });
    render(page());
    await userEvent.click(await openSheet());
    await waitFor(() => expect(said()).toBe("Standort „Bad“ gelöscht."));
    expect(calls.filter((c) => c.method === "DELETE")).toHaveLength(1);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(await undoOf()).toBeTruthy();
  });

  it("US-LIC-05 'Rückgängig' sets the location up again, then gives it to the archived plants that lost it", async () => {
    const { calls } = fakeServer({ released: archived });
    render(page());
    await userEvent.click(await openSheet());
    await userEvent.click(await undoOf());
    expect(await screen.findByRole("button", { name: /^Bad\b/ })).toBeTruthy();
    // The new location has a new id (`s9`): the plants get that one.
    expect(posts(calls, "/specimens/reattach-location").map((c) => c.body)).toEqual([
      { locationId: "s9", specimenIds: ["a1", "a2"] },
    ]);
    const order = calls.filter((c) => c.method === "POST").map((c) => c.path);
    expect(order).toEqual(["/locations", "/specimens/reattach-location"]);
    expect(screen.queryByRole("button", { name: /^Rückgängig/ })).toBeNull();
    expect(said()).toBe("Standort „Bad“ ist wieder da.");
  });

  it("US-LIC-05 an undo of a location without archived plants asks for no second step", async () => {
    const { calls } = fakeServer();
    render(page());
    await userEvent.click(await openSheet());
    await userEvent.click(await undoOf());
    expect(await screen.findByRole("button", { name: /^Bad\b/ })).toBeTruthy();
    expect(posts(calls, "/specimens/reattach-location")).toEqual([]);
  });

  it("US-LIC-05 · P-10 a second step that fails is said at the row; the retry does not set the location up twice", async () => {
    const { server, calls } = fakeServer({ released: archived, reattachFails: true });
    render(page());
    await userEvent.click(await openSheet());
    await userEvent.click(await undoOf());
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Es ist ein Fehler aufgetreten.");
    // The row keeps its undo, so the keeper can try again.
    const again = await undoOf();
    expect(posts(calls, "/locations")).toHaveLength(1);
    server.reattachFails = false;
    await userEvent.click(again);
    await waitFor(() => expect(screen.queryByRole("button", { name: /^Rückgängig/ })).toBeNull());
    expect(posts(calls, "/locations")).toHaveLength(1);
    expect(posts(calls, "/specimens/reattach-location")).toHaveLength(2);
    expect(server.locations.filter((l) => l.name === "Bad")).toHaveLength(1);
    expect(screen.getByRole("button", { name: /^Bad\b/ })).toBeTruthy();
  });

  it("US-LIC-05 the refusal still counts active plants only: the count is what the server names", async () => {
    fakeServer({ refuse: reasonOf({ data: plants(2) }), users: plants(2), released: archived });
    render(page());
    await userEvent.click(await openSheet());
    expect(plain((await screen.findByRole("alert")).textContent)).toBe(
      "Hier stehen noch 2 Pflanzen. Stelle sie zuerst um.",
    );
  });
});

describe("US-LIC-05 · Q-139 the line under 'Lichtzone' and the result of a zone change", () => {
  const zoneField = () => screen.getByRole("combobox", { name: "Lichtzone" });
  const describedBy = (el: HTMLElement) =>
    (el.getAttribute("aria-describedby") ?? "")
      .split(" ")
      .map((id) => plain(document.getElementById(id)?.textContent))
      .join(" ");

  it("US-LIC-05 a location with 6 plants shows 'Gilt für 6 Pflanzen in „Bad“.' under the field", async () => {
    fakeServer({ users: plants(6) });
    render(page());
    await openSheet();
    await waitFor(() =>
      expect(describedBy(zoneField())).toContain("Gilt für 6 Pflanzen in „Bad“."),
    );
    // The line about "Keine Lichtzone" appears only while that choice is made (issue 1953).
    expect(describedBy(zoneField())).not.toContain("Ohne Lichtzone");
    await userEvent.selectOptions(zoneField(), "");
    expect(describedBy(zoneField())).toContain("Ohne Lichtzone fehlen die Hinweise zum Licht.");
  });

  it("US-LIC-05 one plant reads in the singular", async () => {
    fakeServer({ users: plants(1) });
    render(page());
    await openSheet();
    await waitFor(() => expect(describedBy(zoneField())).toContain("Gilt für 1 Pflanze in „Bad“."));
  });

  it("US-LIC-05 without plants the line is absent; sensors are no plants", async () => {
    fakeServer({ users: [{ kind: "equipment", id: "q1", name: "Feuchte" }] });
    render(page());
    await openSheet();
    await waitFor(() =>
      expect(vi.mocked(fetch)).toHaveBeenCalledWith(
        "http://api/locations/s1/users",
        expect.anything(),
      ),
    );
    await act(async () => undefined);
    expect(describedBy(zoneField())).not.toContain("Gilt für");
  });

  it("US-LIC-05 a read of the users that fails leaves the sheet as it was: no line, no error (the delete decides)", async () => {
    fakeServer({ usersFail: true });
    render(page());
    await openSheet();
    await act(async () => undefined);
    expect(describedBy(zoneField())).not.toContain("Gilt für");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("US-LIC-05 after a save that changes the zone the row says how many plants moved, and the live region says it once", async () => {
    fakeServer({ users: plants(6) });
    render(page());
    await openSheet();
    await waitFor(() => expect(describedBy(zoneField())).toContain("Gilt für 6 Pflanzen"));
    await userEvent.selectOptions(zoneField(), "z2");
    await userEvent.click(screen.getByRole("button", { name: "Sichern" }));
    const line = await screen.findByText("6 Pflanzen stehen jetzt in „Zone 2“.");
    expect(line.closest("li")?.textContent).toContain("Bad");
    expect(said()).toBe("Standort gesichert. 6 Pflanzen stehen jetzt in „Zone 2“.");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("US-LIC-05 moving to no zone says so; one plant reads in the singular", async () => {
    fakeServer({ users: plants(1) });
    render(page());
    await openSheet();
    await waitFor(() => expect(describedBy(zoneField())).toContain("Gilt für 1 Pflanze"));
    await userEvent.selectOptions(zoneField(), "");
    await userEvent.click(screen.getByRole("button", { name: "Sichern" }));
    expect(await screen.findByText("1 Pflanze hat jetzt keine Lichtzone.")).toBeTruthy();
  });

  it("US-LIC-05 a save that keeps the zone, or a location without plants, says only 'Standort gesichert.'", async () => {
    fakeServer({ users: plants(6) });
    render(page());
    await openSheet();
    await waitFor(() => expect(describedBy(zoneField())).toContain("Gilt für 6 Pflanzen"));
    await userEvent.clear(screen.getByRole("textbox", { name: "Name" }));
    await userEvent.type(screen.getByRole("textbox", { name: "Name" }), "Gästebad");
    await userEvent.click(screen.getByRole("button", { name: "Sichern" }));
    await waitFor(() => expect(said()).toBe("Standort gesichert."));
    expect(screen.queryByText(/stehen jetzt in/)).toBeNull();
    cleanup();

    fakeServer({ users: [] });
    render(page());
    await openSheet();
    await act(async () => undefined);
    await userEvent.selectOptions(zoneField(), "z2");
    await userEvent.click(screen.getByRole("button", { name: "Sichern" }));
    await waitFor(() => expect(said()).toBe("Standort gesichert."));
    expect(screen.queryByText(/stehen jetzt in/)).toBeNull();
  });
});

describe("US-QS-30 'Standort löschen' and its undo write at once (US-LIC-05)", () => {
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
    const undo = await screen.findByRole("button", { name: /^Rückgängig/ });
    goOffline();
    expectInactiveOffline(undo);
    await userEvent.click(undo);
    expect(calls.filter((c) => c.method === "POST")).toEqual([]);
  });
});
