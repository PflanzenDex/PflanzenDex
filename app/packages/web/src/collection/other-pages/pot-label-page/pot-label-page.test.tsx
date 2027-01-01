// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { defaultReminderSettings, ERROR_TEXTS, type Specimen } from "@pflanzendex/core";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FeaturesProvider } from "@/shared/data";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { plain } from "@/shared/testing/plain-text";
import { PotLabelPage } from "./pot-label-page";
import { expectOneLoadingStatus } from "@/shared/ui/skeleton.loading-contract";
import table from "./pot-label-page.de.json";
import { PotLabelSkeleton } from "./pot-label-page.skeleton";
import { filledIn, hasOwnBorder, isPlain, isTinted } from "@/shared/ui/button.roles";
import { hasErrorMark } from "@/shared/testing/refusal-mark";

const json = (status: number, body: unknown) => Response.json(body, { status });
const TOKEN = async () => "tok";
const API = "http://api";

const specimen = (over: Partial<Specimen> = {}): Specimen => ({
  id: "e1",
  speciesId: "s1",
  name: "Aloe vera",
  marker: null,
  locationId: null,
  status: "plant",
  caughtAt: null,
  createdAt: null,
  archivedAt: null,
  archivedReason: null,
  measurements: [],
  treatments: [],
  ...over,
});

const measurementView = {
  specimenId: "e1",
  growthMeasure: "height",
  etiolationSigns: null,
  measurements: [],
  last: null,
  lastRating: null,
  growth: { count: 0, ratePerYear: null, trend: null, signal: null },
};

/** What the state lines and the due rules read for the plant `e1`, without an entry anywhere. */
const NOTHING_LOGGED: Record<string, unknown> = {
  "/specimens/e1/watering": { lastWateredOn: null },
  "/specimens/e1/fertilizing": { lastFertilizedOn: null },
  "/specimens/e1/measurements": measurementView,
  "/watering/due": { due: [] },
  "/reminders/settings": defaultReminderSettings(),
};

type Call = { method: string; path: string; body: unknown };
/** Answers by "METHOD path"; a request without a route answers the unknown-plant refusal. Every call is recorded. */
function server(routes: Record<string, () => Response>): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const u = new URL(String(url));
      const method = init?.method ?? "GET";
      calls.push({
        method,
        path: u.pathname,
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      });
      // The label reads the state of each action too (US-BES-17, Q-136): nothing is logged or due unless a test says so.
      const state = method === "GET" ? NOTHING_LOGGED[u.pathname] : undefined;
      const make =
        routes[`${method} ${u.pathname}`] ?? (state ? () => json(200, state) : undefined);
      return make ? make() : json(404, { error: { code: "specimen.not_found", text: "x" } });
    }),
  );
  return calls;
}

function Address() {
  const at = useLocation();
  return <p data-testid="address">{`${at.pathname}${at.search}`}</p>;
}

const show = (id = "e1", on = true) =>
  render(
    <AnnouncerProvider>
      <MemoryRouter initialEntries={[`/label/${id}`]}>
        <FeaturesProvider features={{ pot_labels: on }}>
          <Routes>
            <Route path="/label/:id" element={<PotLabelPage api={API} token={TOKEN} />} />
            <Route path="/collection" element={<Address />} />
            <Route path="/collection/plant/:id" element={<Address />} />
          </Routes>
        </FeaturesProvider>
      </MemoryRouter>
    </AnnouncerProvider>,
  );

/** The step system Back takes (the back button of the phone): a button of the page would sit behind the open sheet. */
const system = { back: () => {} };

/** The address the router shows. */
function Where() {
  const at = useLocation();
  const navigate = useNavigate();
  system.back = () => void navigate(-1);
  return <p data-testid="where">{`${at.pathname}${at.search}`}</p>;
}

/** The label opened at the last of `entries`, with the plants below it as the list shows them. */
const showWithHistory = (entries: string[]) =>
  render(
    <AnnouncerProvider>
      <MemoryRouter initialEntries={entries} initialIndex={entries.length - 1}>
        <FeaturesProvider features={{ pot_labels: true }}>
          <Where />
          <Routes>
            <Route path="/label/:id" element={<PotLabelPage api={API} token={TOKEN} />} />
            <Route path="/collection" element={<p>Pflanzenliste</p>} />
          </Routes>
        </FeaturesProvider>
      </MemoryRouter>
    </AnnouncerProvider>,
  );
const where = () => screen.getByTestId("where").textContent;
// Awaited, so React flushes what the Back renders inside the act scope; a sync act reported the work outside it (issue 1629).
const systemBack = () =>
  act(async () => {
    system.back();
    await Promise.resolve();
  });
// Leaves the typed field before a Back, as a tap elsewhere does: the blur runs the form's validation inside act, where
// React expects the update it makes. The guard asks about the typed value, not about the focus.
const leaveField = () => act(() => (document.activeElement as HTMLElement | null)?.blur());
const MEASURE_ADDRESS = "/label/e1?form=measure&plant=e1";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("US-BES-17 a scanned pot label opens the plant with quick actions", () => {
  it("US-BES-17 an own active plant shows its name, the large actions Gießen eintragen and Messen, and a link to its normal view", async () => {
    server({ "GET /specimens/e1": () => json(200, specimen()) });
    show();
    expect(await screen.findByRole("heading", { level: 1, name: "Aloe vera" })).toBeTruthy();
    const water = screen.getByRole("button", { name: "Gießen eintragen" });
    const measure = screen.getByRole("button", { name: "Messen" });
    expect(water.className).toContain("min-h-[48px]");
    expect(measure.className).toContain("min-h-[48px]");
    const link = screen.getByRole("link", { name: "Zur Pflanze" });
    expect(link.getAttribute("href")).toBe("/collection/plant/e1");
  });

  it("US-BES-17 Gießen eintragen writes the watering once for today and confirms it", async () => {
    const calls = server({
      "GET /specimens/e1": () => json(200, specimen()),
      "POST /watering": () => json(200, { date: "2026-11-06", specimens: ["e1"], created: 1 }),
    });
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole("button", { name: "Gießen eintragen" }));
    expect((await screen.findByRole("status")).textContent).toBe("Heute als gegossen eingetragen.");
    const writes = calls.filter((c) => c.method === "POST");
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject({ path: "/watering", body: { specimenIds: ["e1"] } });
    expect(writes[0]?.body).toHaveProperty("timeZone");
  });

  it("US-QS-15 · issue 1650 Gießen eintragen keeps the focus while and after the watering is written", async () => {
    const calls = server({
      "GET /specimens/e1": () => json(200, specimen()),
      "POST /watering": () => json(200, { date: "2026-11-06", specimens: ["e1"], created: 1 }),
    });
    const user = userEvent.setup();
    show();
    const water = await screen.findByRole("button", { name: "Gießen eintragen" });
    await user.click(water);
    expect(water).not.toHaveProperty("disabled", true);
    await screen.findByRole("status");
    expect(document.activeElement).toBe(water);
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(1);
  });

  it("US-BES-17 · US-QS-32 · SG-STATE-03 a refused watering shows the German text of its code under the error mark, never the raw server text (P-10)", async () => {
    server({
      "GET /specimens/e1": () => json(200, specimen()),
      "POST /watering": () =>
        json(409, { error: { code: "specimen.archived", text: "raw server text" } }),
    });
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole("button", { name: "Gießen eintragen" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(ERROR_TEXTS["specimen.archived"]);
    expect(hasErrorMark(alert)).toBe(true);
    expect(alert.textContent).not.toContain("raw server text");
  });

  it("US-BES-17 Messen opens the measurement form of that plant, with the same form as the collection", async () => {
    server({
      "GET /specimens/e1": () => json(200, specimen()),
      "GET /specimens/e1/measurements": () => json(200, measurementView),
    });
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole("button", { name: "Messen" }));
    expect(await screen.findByRole("heading", { name: "Messen" })).toBeTruthy();
    // The form waits for the measurement view (its skeleton shows until then).
    expect(await screen.findByLabelText(/Messwert/)).toBeTruthy();
    expect(await screen.findByRole("button", { name: "Messung sichern" })).toBeTruthy();
  });

  it("US-BES-17 SG-NAV-05 Messen has its own history entry above the label, and system Back returns to the label and drops the form (issue 1979)", async () => {
    server({
      "GET /specimens/e1": () => json(200, specimen()),
      "GET /specimens/e1/measurements": () => json(200, measurementView),
    });
    showWithHistory(["/label/e1"]);
    await userEvent.click(await screen.findByRole("button", { name: "Messen" }));
    expect(await screen.findByLabelText(/^Messwert/)).toBeTruthy();
    expect(where()).toBe(MEASURE_ADDRESS);
    await systemBack();
    expect(await screen.findByRole("button", { name: "Messen" })).toBeTruthy();
    expect(where()).toBe("/label/e1");
    expect(screen.queryByLabelText(/^Messwert/)).toBeNull();
  });

  it("US-BES-17 SG-NAV-05 Abbrechen and Escape return to the label like Back, without a question when nothing is typed (issue 1979)", async () => {
    server({
      "GET /specimens/e1": () => json(200, specimen()),
      "GET /specimens/e1/measurements": () => json(200, measurementView),
    });
    showWithHistory(["/label/e1"]);
    await userEvent.click(await screen.findByRole("button", { name: "Messen" }));
    await screen.findByLabelText(/^Messwert/);
    await userEvent.click(screen.getByRole("button", { name: "Abbrechen" }));
    expect(await screen.findByRole("button", { name: "Messen" })).toBeTruthy();
    expect(where()).toBe("/label/e1");
    await userEvent.click(screen.getByRole("button", { name: "Messen" }));
    await screen.findByLabelText(/^Messwert/);
    await userEvent.keyboard("{Escape}");
    expect(await screen.findByRole("button", { name: "Messen" })).toBeTruthy();
    expect(where()).toBe("/label/e1");
    expect(screen.queryByRole("dialog", { name: "Eingabe verwerfen?" })).toBeNull();
  });

  it("US-BES-17 SG-FORM-06 a typed value asks before Back leaves the form, and Weiter bearbeiten keeps it (issue 1979)", async () => {
    server({
      "GET /specimens/e1": () => json(200, specimen()),
      "GET /specimens/e1/measurements": () => json(200, measurementView),
    });
    showWithHistory(["/label/e1"]);
    await userEvent.click(await screen.findByRole("button", { name: "Messen" }));
    // No wait between the input and Back: the form's own changed state arms the guard (issue 3064).
    await userEvent.type(await screen.findByLabelText(/^Messwert/), "44");
    leaveField();
    await systemBack();
    const dialog = await screen.findByRole("dialog", { name: "Eingabe verwerfen?" });
    expect(where()).toBe(MEASURE_ADDRESS);
    await userEvent.click(within(dialog).getByRole("button", { name: "Weiter bearbeiten" }));
    expect((screen.getByLabelText(/^Messwert/) as HTMLInputElement).value).toBe("44");
    expect(screen.queryByRole("dialog", { name: "Eingabe verwerfen?" })).toBeNull();
    // Typed input and Back flush slowly in jsdom (about 5 s, as in the collection-area tests): a longer timeout, like theirs.
  }, 20_000);

  it("US-BES-17 SG-FORM-06 Abbrechen with a typed value asks the same question, and Eingabe verwerfen returns to the label (issue 1979)", async () => {
    server({
      "GET /specimens/e1": () => json(200, specimen()),
      "GET /specimens/e1/measurements": () => json(200, measurementView),
    });
    showWithHistory(["/label/e1"]);
    await userEvent.click(await screen.findByRole("button", { name: "Messen" }));
    await userEvent.type(await screen.findByLabelText(/^Messwert/), "44");
    await userEvent.click(screen.getByRole("button", { name: "Abbrechen" }));
    const dialog = await screen.findByRole("dialog", { name: "Eingabe verwerfen?" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Eingabe verwerfen" }));
    expect(await screen.findByRole("button", { name: "Messen" })).toBeTruthy();
    await waitFor(() => expect(where()).toBe("/label/e1"));
  });

  it("US-BES-17 SG-NAV-05 a reload at the form address shows the form; Back returns to the label, one more to the plants (issue 1979)", async () => {
    server({
      "GET /specimens/e1": () => json(200, specimen()),
      "GET /specimens/e1/measurements": () => json(200, measurementView),
    });
    showWithHistory([MEASURE_ADDRESS]);
    expect(await screen.findByLabelText(/^Messwert/)).toBeTruthy();
    await systemBack();
    expect(await screen.findByRole("button", { name: "Messen" })).toBeTruthy();
    expect(where()).toBe("/label/e1");
    await systemBack();
    expect(await screen.findByText("Pflanzenliste")).toBeTruthy();
  });

  it("US-BES-17 · US-QS-32 a saved measurement closes Messen and lands on the label, which shows the new value (#2838)", async () => {
    let saved = false;
    const last = { date: "2026-10-01", value: 44 };
    server({
      "GET /specimens/e1": () => json(200, specimen()),
      "GET /specimens/e1/measurements": () =>
        json(200, { ...measurementView, last: saved ? last : null }),
      "POST /specimens/e1/measurements": () => {
        saved = true;
        return json(201, { id: "m1", ...last });
      },
    });
    showWithHistory(["/collection", "/label/e1"]);
    await userEvent.click(await screen.findByRole("button", { name: "Messen" }));
    await userEvent.type(await screen.findByLabelText(/^Messwert/), "44");
    await userEvent.click(screen.getByRole("button", { name: "Messung sichern" }));
    await waitFor(() => expect(where()).toBe("/label/e1"));
    expect(screen.queryByLabelText(/^Messwert/)).toBeNull();
    expect(screen.queryByRole("dialog", { name: "Eingabe verwerfen?" })).toBeNull();
    await waitFor(() =>
      expect(plain(document.body.textContent)).toContain("Letzte Messung: 44 cm"),
    );
    // One Back then leaves the label: no guard entry and no form entry stay behind.
    await systemBack();
    expect(await screen.findByText("Pflanzenliste")).toBeTruthy();
  }, 20_000);

  it("US-BES-17 a foreign and an unknown label look exactly the same: the same not-found view, without the plant", async () => {
    server({});
    const { container: foreign } = show("fremd");
    expect(
      await screen.findByRole("heading", { level: 2, name: "Etikett ohne Pflanze" }),
    ).toBeTruthy();
    const foreignHtml = foreign.innerHTML;
    expect(screen.queryByRole("button", { name: "Gießen eintragen" })).toBeNull();
    cleanup();
    const { container: unknownLabel } = show("unbekannt");
    expect(
      await screen.findByRole("heading", { level: 2, name: "Etikett ohne Pflanze" }),
    ).toBeTruthy();
    expect(unknownLabel.innerHTML).toBe(foreignHtml);
    expect(within(unknownLabel).queryByText(/fremd|unbekannt/)).toBeNull();
  });

  it("US-QS-32 the not-found label says what it means in one line, with its own mark and the way on (SG-STATE-03, SG-COPY-06)", async () => {
    server({});
    const { container } = show("unbekannt");
    await screen.findByRole("heading", { level: 2, name: "Etikett ohne Pflanze" });
    expect(screen.getByText(table["notFoundCause"])).toBeTruthy();
    expect(table["notFoundCause"]).toBe(
      "Zu diesem Etikett gibt es in deinem Konto keine Pflanze. Vielleicht wurde sie gelöscht, oder das Etikett gehört zu einem anderen Konto.",
    );
    expect(container.querySelector("svg.lucide-tag")).not.toBeNull();
    expect(container.querySelector("svg.lucide-sprout")).toBeNull();
    expect(container.querySelector("svg.lucide-circle-alert")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("US-QS-32 the not-found label offers Pflanze anlegen filled and Zur Sammlung plain, and both lead on", async () => {
    server({});
    const user = userEvent.setup();
    show("unbekannt");
    const create = await screen.findByRole("button", { name: "Pflanze anlegen" });
    expect(create.className.split(/\s+/)).toContain("bg-primary");
    const plain = screen.getByRole("button", { name: "Zur Sammlung" });
    expect(plain.className.split(/\s+/)).toContain("text-primary");
    await user.click(create);
    expect((await screen.findByTestId("address")).textContent).toBe(
      "/collection?view=plants&sheet=new-plant",
    );
  });

  it("US-QS-32 Zur Sammlung on the not-found label leads to the collection", async () => {
    server({});
    const user = userEvent.setup();
    show("unbekannt");
    await user.click(await screen.findByRole("button", { name: "Zur Sammlung" }));
    expect((await screen.findByTestId("address")).textContent).toBe("/collection");
  });

  it("US-QS-32 the scanned label flows in the page (SG-LIST-02): no box of its own scrolls, also for the not-found view", async () => {
    server({});
    const { container } = show("unbekannt");
    await screen.findByRole("heading", { level: 2, name: "Etikett ohne Pflanze" });
    expect(container.querySelector("[data-scroll-region]")).toBeNull();
  });

  it("US-QS-32 an archived plant opens read-only: Archiviert am on top, its reason and catch date, and Pflanze wiederherstellen as its one tinted action", async () => {
    server({
      "GET /specimens/e1": () =>
        json(
          200,
          specimen({
            status: "archived",
            archivedAt: "2026-10-01",
            archivedReason: "verschenkt",
            caughtAt: "2026-03-04",
          }),
        ),
    });
    show();
    expect(await screen.findByRole("heading", { level: 1, name: "Aloe vera" })).toBeTruthy();
    expect(screen.getByText("Archiviert am 01.10.2026")).toBeTruthy();
    expect(screen.getByText("Grund: verschenkt")).toBeTruthy();
    expect(screen.getByText("Fangdatum: 04.03.2026")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Gießen eintragen" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Messen" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Zur Sammlung" })).toBeNull();
    const restore = screen.getByRole("button", { name: "Pflanze wiederherstellen" });
    expect(restore.className.split(/\s+/)).toContain("bg-accent");
    // The one action; the chevron back is navigation, not an action (SG-HEAD-04).
    expect(screen.getAllByRole("button", { name: /^(?!Zurück zur Sammlung)/ })).toHaveLength(1);
  });

  it("US-QS-32 an archived plant with no catch date says Fangdatum: unbekannt (P-08)", async () => {
    server({
      "GET /specimens/e1": () =>
        json(200, specimen({ status: "archived", archivedAt: "2026-10-01", archivedReason: "x" })),
    });
    show();
    expect(await screen.findByText("Fangdatum: unbekannt")).toBeTruthy();
  });

  it("US-QS-32 Pflanze wiederherstellen restores the plant, and the label then shows the active plant", async () => {
    let restored = false;
    const calls = server({
      "GET /specimens/e1": () =>
        restored
          ? json(200, specimen())
          : json(
              200,
              specimen({ status: "archived", archivedAt: "2026-10-01", archivedReason: "x" }),
            ),
      "POST /specimens/e1/restore": () => {
        restored = true;
        return json(200, specimen());
      },
    });
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole("button", { name: "Pflanze wiederherstellen" }));
    expect(await screen.findByRole("button", { name: "Gießen eintragen" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Pflanze wiederherstellen" })).toBeNull();
    await waitFor(() => expect(document.activeElement).not.toBe(document.body));
    expect(
      calls.filter((c) => c.method === "POST" && c.path === "/specimens/e1/restore"),
    ).toHaveLength(1);
  });

  it("US-QS-32 · SG-STATE-03 a refused restore shows the German text of its code under the error mark, never the raw server text (P-10)", async () => {
    server({
      "GET /specimens/e1": () =>
        json(200, specimen({ status: "archived", archivedAt: "2026-10-01", archivedReason: "x" })),
      "POST /specimens/e1/restore": () =>
        json(409, { error: { code: "specimen.not_found", text: "raw server text" } }),
    });
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole("button", { name: "Pflanze wiederherstellen" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(ERROR_TEXTS["specimen.not_found"]);
    expect(hasErrorMark(alert)).toBe(true);
    expect(alert.textContent).not.toContain("raw server text");
  });

  const archivedPlant = (archivedReason: string | null) =>
    specimen({ status: "archived", archivedAt: "2026-10-01", archivedReason });
  const liveText = () => document.querySelector('[aria-live="polite"]')?.textContent ?? "";

  it('US-BES-07 · #1977 an archived plant with no reason says "Grund unbekannt" and offers "Grund angeben", empty (P-08)', async () => {
    server({ "GET /specimens/e1": () => json(200, archivedPlant(null)) });
    show();
    expect(await screen.findByText("Grund unbekannt")).toBeTruthy();
    expect(screen.queryByText(/Grund: /)).toBeNull();
    const control = screen.getByLabelText("Grund angeben") as HTMLSelectElement;
    expect(control.tagName).toBe("SELECT");
    expect(control.value).toBe("");
    expect(Array.from(control.options).map((o) => o.textContent)).toEqual([
      "Grund wählen (optional)",
      "eingegangen",
      "abgegeben",
      "getauscht",
      "verschenkt",
      "verkauft",
      "anderer Grund",
    ]);
  });

  it("US-BES-07 · #1977 a chosen reason is saved at once through the operation, the page then shows it and the live region says it", async () => {
    let reason: string | null = null;
    const calls = server({
      "GET /specimens/e1": () => json(200, archivedPlant(reason)),
      "POST /specimens/e1/archive-reason": () => {
        reason = "getauscht";
        return json(200, archivedPlant(reason));
      },
    });
    const user = userEvent.setup();
    show();
    await user.selectOptions(await screen.findByLabelText("Grund angeben"), "getauscht");
    expect(await screen.findByText("Grund: getauscht")).toBeTruthy();
    expect(calls.filter((c) => c.method === "POST")).toEqual([
      { method: "POST", path: "/specimens/e1/archive-reason", body: { reason: "getauscht" } },
    ]);
    expect((screen.getByLabelText("Grund angeben") as HTMLSelectElement).value).toBe("getauscht");
    await vi.waitFor(() =>
      expect(liveText()).toContain("Grund für „Aloe vera“ gespeichert: getauscht."),
    );
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("US-BES-07 · #1977 the empty entry clears the reason again and the page says Grund unbekannt", async () => {
    let reason: string | null = "verkauft";
    const calls = server({
      "GET /specimens/e1": () => json(200, archivedPlant(reason)),
      "POST /specimens/e1/archive-reason": () => {
        reason = null;
        return json(200, archivedPlant(reason));
      },
    });
    const user = userEvent.setup();
    show();
    expect(await screen.findByText("Grund: verkauft")).toBeTruthy();
    await user.selectOptions(screen.getByLabelText("Grund angeben"), "Grund wählen (optional)");
    expect(await screen.findByText("Grund unbekannt")).toBeTruthy();
    expect(calls.filter((c) => c.method === "POST")[0]?.body).toEqual({ reason: null });
    await vi.waitFor(() => expect(liveText()).toContain("Grund für „Aloe vera“ entfernt."));
  });

  it("US-BES-07 · #1977 · P-10 a refused write shows the German text of its code under the select, and the stored reason stays", async () => {
    server({
      "GET /specimens/e1": () => json(200, archivedPlant("verkauft")),
      "POST /specimens/e1/archive-reason": () =>
        json(409, { error: { code: "specimen.not_archived", text: "raw server text" } }),
    });
    const user = userEvent.setup();
    show();
    await user.selectOptions(await screen.findByLabelText("Grund angeben"), "abgegeben");
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(ERROR_TEXTS["specimen.not_archived"]);
    expect(alert.textContent).not.toContain("raw server text");
    expect(screen.getByText("Grund: verkauft")).toBeTruthy();
    await vi.waitFor(() =>
      expect((screen.getByLabelText("Grund angeben") as HTMLSelectElement).value).toBe("verkauft"),
    );
    expect(liveText()).not.toContain("gespeichert");
  });

  it("US-BES-07 · #1977 a reason of free text is an entry of the select, not hidden (P-10)", async () => {
    server({ "GET /specimens/e1": () => json(200, archivedPlant("an die Nachbarin")) });
    show();
    const control = (await screen.findByLabelText("Grund angeben")) as HTMLSelectElement;
    expect(control.value).toBe("an die Nachbarin");
    expect(screen.getByText("Grund: an die Nachbarin")).toBeTruthy();
  });

  it("US-BES-17 with the keeper switch for pot labels off the scan opens the plant's normal view without quick actions (P-12)", async () => {
    const calls = server({ "GET /specimens/e1": () => json(200, specimen()) });
    show("e1", false);
    expect((await screen.findByTestId("address")).textContent).toBe("/collection/plant/e1");
    expect(calls.filter((c) => c.path === "/specimens/e1")).toHaveLength(0);
  });
});

describe("US-MON-09 Düngen eintragen on a scanned pot label", () => {
  it("US-MON-09 Düngen eintragen writes the fertilizing once for today in the keeper's zone and confirms it", async () => {
    const calls = server({
      "GET /specimens/e1": () => json(200, specimen()),
      "POST /fertilizing": () => json(200, { date: "2026-11-07", specimenId: "e1", created: 1 }),
    });
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole("button", { name: "Düngen eintragen" }));
    expect((await screen.findByRole("status")).textContent).toBe("Als gedüngt eingetragen.");
    const writes = calls.filter((c) => c.method === "POST");
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject({ path: "/fertilizing", body: { specimenId: "e1" } });
    expect(writes[0]?.body).toHaveProperty("timeZone");
  });

  it("US-MON-09 the label shows the date of the latest fertilizing", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-15T12:00:00Z"));
    server({
      "GET /specimens/e1": () => json(200, specimen()),
      "GET /specimens/e1/fertilizing": () => json(200, { lastFertilizedOn: "2026-11-02" }),
    });
    show();
    expect(await screen.findByText("Zuletzt gedüngt: 02.11.2026")).toBeTruthy();
  });

  it("US-QS-32 the label says 'Zuletzt gedüngt: heute' on the day of the fertilizing", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-02T12:00:00Z"));
    server({
      "GET /specimens/e1": () => json(200, specimen()),
      "GET /specimens/e1/fertilizing": () => json(200, { lastFertilizedOn: "2026-11-02" }),
    });
    show();
    expect(await screen.findByText("Zuletzt gedüngt: heute")).toBeTruthy();
  });

  it("US-QS-32 the label says 'Zuletzt gedüngt: vor 3 Tagen' within 7 days", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-05T12:00:00Z"));
    server({
      "GET /specimens/e1": () => json(200, specimen()),
      "GET /specimens/e1/fertilizing": () => json(200, { lastFertilizedOn: "2026-11-02" }),
    });
    show();
    expect(await screen.findByText("Zuletzt gedüngt: vor 3 Tagen")).toBeTruthy();
  });

  it("US-MON-09 the label says 'noch nie' while no fertilizing is logged (P-08, P-09)", async () => {
    server({
      "GET /specimens/e1": () => json(200, specimen()),
      "GET /specimens/e1/fertilizing": () => json(200, { lastFertilizedOn: null }),
    });
    show();
    expect(await screen.findByText("Zuletzt gedüngt: noch nie")).toBeTruthy();
  });

  it("US-MON-09 after Düngen eintragen the line shows the new date", async () => {
    let logged: string | null = null;
    server({
      "GET /specimens/e1": () => json(200, specimen()),
      "GET /specimens/e1/fertilizing": () => json(200, { lastFertilizedOn: logged }),
      "POST /fertilizing": () => {
        logged = "2026-11-07";
        return json(200, { date: "2026-11-07", specimenId: "e1", created: 1 });
      },
    });
    const user = userEvent.setup();
    show();
    expect(await screen.findByText("Zuletzt gedüngt: noch nie")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Düngen eintragen" }));
    expect(await screen.findByText("Zuletzt gedüngt: 07.11.2026")).toBeTruthy();
  });

  it("US-MON-09 a failed read shows its text and a retry, not a blank (P-10)", async () => {
    let reads = 0;
    server({
      "GET /specimens/e1": () => json(200, specimen()),
      "GET /specimens/e1/fertilizing": () => {
        reads += 1;
        return reads === 1
          ? json(503, { error: { code: "system.database_unavailable", text: "raw server text" } })
          : json(200, { lastFertilizedOn: "2026-11-02" });
      },
    });
    const user = userEvent.setup();
    show();
    expect(await screen.findByText(ERROR_TEXTS["system.database_unavailable"])).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Erneut versuchen" }));
    expect(await screen.findByText("Zuletzt gedüngt: 02.11.2026")).toBeTruthy();
  });

  it("US-MON-09 a refused Düngen eintragen shows the German text of its code, never the raw server text (P-10)", async () => {
    server({
      "GET /specimens/e1": () => json(200, specimen()),
      "POST /fertilizing": () =>
        json(409, { error: { code: "specimen.archived", text: "raw server text" } }),
    });
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole("button", { name: "Düngen eintragen" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(ERROR_TEXTS["specimen.archived"]);
    expect(alert.textContent).not.toContain("raw server text");
  });

  it("US-MON-09 an archived plant offers no Düngen eintragen and no fertilizing line (P-09, P-10)", async () => {
    server({
      "GET /specimens/e1": () =>
        json(
          200,
          specimen({ status: "archived", archivedAt: "2026-10-01", archivedReason: "verschenkt" }),
        ),
    });
    show();
    expect(await screen.findByRole("heading", { level: 1, name: "Aloe vera" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Düngen eintragen" })).toBeNull();
    expect(screen.queryByText(/Zuletzt gedüngt/)).toBeNull();
  });

  it("US-MON-09 with the keeper switch for pot labels off the scan logs nothing and shows no Düngen eintragen (P-12)", async () => {
    const calls = server({ "GET /specimens/e1": () => json(200, specimen()) });
    show("e1", false);
    expect(await screen.findByTestId("address")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Düngen eintragen" })).toBeNull();
    expect(calls.filter((c) => c.path.endsWith("/fertilizing"))).toHaveLength(0);
  });
});

describe("US-QS-14 issue 1697 · the pot label show their shaped skeleton once", () => {
  it("US-QS-14 issue 1697 · a slow load shows one status with the loading text, and nothing before the delay", () =>
    expectOneLoadingStatus(<PotLabelSkeleton label={table["loading"]} />, table["loading"]));

  it("US-QS-14 issue 1697 · the pending page has its header and the way back at once, above the shape of the three actions", () => {
    vi.stubGlobal("fetch", () => new Promise<Response>(() => {}));
    show();
    expect(screen.getByRole("heading", { level: 1, name: table["heading"] })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Zurück zu/ })).toBeTruthy();
    const status = screen.getByRole("status");
    expect(status.textContent).toContain(table["loading"]);
    expect(status.querySelectorAll('[data-skeleton="action"]')).toHaveLength(3);
    // The loaded page has no photo: the placeholder draws none.
    expect(status.querySelector(".h-40")).toBeNull();
  });

  it("US-QS-14 issue 1697 · DS-52 a state line of the pending label has the small text size of the loaded one", () => {
    vi.stubGlobal("fetch", () => new Promise<Response>(() => {}));
    show();
    const lines = screen
      .getByRole("status")
      .querySelectorAll('[data-skeleton="action"] + [data-skeleton-line]');
    expect([...lines].map((line) => line.classList.contains("text-sm"))).toEqual([
      true,
      true,
      true,
    ]);
  });
});

describe("US-QS-32 · SG-BTN-01 the pot label: no outline button (FX-39 sweep 4)", () => {
  it("US-QS-32 · SG-BTN-01 with nothing due no button is filled: 'Gießen eintragen' is tinted, the other two are plain", async () => {
    server({ "GET /specimens/e1": () => json(200, specimen()) });
    const { container } = show();
    const water = await screen.findByRole("button", { name: "Gießen eintragen" });
    const fertilize = screen.getByRole("button", { name: "Düngen eintragen" });
    const measure = screen.getByRole("button", { name: "Messen" });
    await screen.findByText("Letzte Messung: noch keine");
    expect(filledIn(container)).toEqual([]);
    expect(isTinted(water)).toBe(true);
    for (const button of [fertilize, measure]) expect(isPlain(button)).toBe(true);
    for (const button of [water, fertilize, measure]) expect(hasOwnBorder(button)).toBe(false);
  });
});

/** The text of the state line that stands with the button `name`: the pair of one action. */
const stateOf = (name: string) => {
  const pair = screen.getByRole("button", { name }).parentElement as HTMLElement;
  return pair.textContent?.replace(name, "").replace(/\u00a0/g, " ");
};
const filled = () => filledIn(document.body).map((b) => b.textContent);
const measuredOn = (date: string) => ({ ...measurementView, last: { id: "m1", date, value: 41 } });

describe("US-BES-17 Q-136 each action of the label says its state beside it", () => {
  const today = () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-01T12:00:00Z"));
  };

  it("US-BES-17 Q-136 an action without an entry says so, never an invented value (P-08)", async () => {
    server({ "GET /specimens/e1": () => json(200, specimen()) });
    show();
    await screen.findByText("Zuletzt gegossen: noch nie");
    await screen.findByText("Letzte Messung: noch keine");
    await screen.findByText("Zuletzt gedüngt: noch nie");
    expect(stateOf("Gießen eintragen")).toBe("Zuletzt gegossen: noch nie");
    expect(stateOf("Düngen eintragen")).toBe("Zuletzt gedüngt: noch nie");
    expect(stateOf("Messen")).toBe("Letzte Messung: noch keine");
    expect(filled()).toEqual([]);
  });

  it("US-BES-17 Q-136 the lines name the last watering, fertilizing and measurement", async () => {
    today();
    server({
      "GET /specimens/e1": () => json(200, specimen()),
      "GET /specimens/e1/watering": () => json(200, { lastWateredOn: "2026-11-28" }),
      "GET /specimens/e1/fertilizing": () => json(200, { lastFertilizedOn: "2026-11-30" }),
      "GET /specimens/e1/measurements": () => json(200, measuredOn("2026-11-09")),
    });
    show();
    await screen.findByText(/^Letzte Messung: 41/);
    await screen.findByText("Zuletzt gegossen: vor 3 Tagen");
    await screen.findByText("Zuletzt gedüngt: gestern");
    expect(stateOf("Messen")).toBe("Letzte Messung: 41 cm am 09.11.2026");
    expect(filled()).toEqual([]);
  });

  it("US-BES-17 SG-BTN-02 a due watering has the filled style, also when the measurement is due", async () => {
    today();
    server({
      "GET /specimens/e1": () => json(200, specimen()),
      "GET /watering/due": () => json(200, { due: [{ specimenId: "e1" }] }),
      "GET /specimens/e1/measurements": () => json(200, measuredOn("2026-10-01")),
    });
    show();
    await waitFor(() => expect(filled()).toEqual(["Gießen eintragen"]));
  });

  it("US-BES-17 SG-BTN-02 when only the measurement is older than the setting, Messen has the filled style", async () => {
    today();
    server({
      "GET /specimens/e1": () => json(200, specimen()),
      "GET /watering/due": () => json(200, { due: [{ specimenId: "another" }] }),
      "GET /specimens/e1/measurements": () => json(200, measuredOn("2026-10-01")),
    });
    show();
    await waitFor(() => expect(filled()).toEqual(["Messen"]));
    expect(isTinted(screen.getByRole("button", { name: "Gießen eintragen" }))).toBe(true);
  });
});
