// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ERROR_TEXTS } from "@pflanzendex/core";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { useAnnounce } from "@/shared/platform/announcer/context";
import { plain } from "@/shared/testing/plain-text";
import { drainOutbox } from "@/shared/testing/test-setup/drain-outbox";
import { TreatmentsPage } from "./treatments-page";
import { OpenTreatments } from "../open-treatments/open-treatments";
import { delayLoads } from "@/shared/ui/skeleton.loading-contract";
import { swipeSideways } from "@/shared/patterns/elements/side-swipe/side-swipe.test-helpers";
import { filledIn, hasOwnBorder, isTinted } from "@/shared/ui/button.roles";

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const specimen = (id: string, name: string, status = "plant") => ({ id, name, status });
const token = async () => "tok";

type Posted = { body: Record<string, unknown>; key: string | undefined };

function fakeServer(
  specimens: unknown[],
  save?: () => Promise<Response>,
  open: () => Promise<Response> = () => response(200, { treatments: [] }),
  more: (path: string, init?: RequestInit) => Promise<Response> | undefined = () => undefined,
): { posts: Posted[]; fetchFn: ReturnType<typeof vi.fn<typeof fetch>> } {
  const posts: Posted[] = [];
  const fetchFn = vi.fn<typeof fetch>(async (url, init) => {
    const path = new URL(String(url)).pathname;
    const other = more(path, init);
    if (other) return other;
    if (path === "/specimens/treatable") return response(200, { specimens });
    if (path === "/treatments/done") return response(200, { treatments: [] });
    if (path === "/treatments" && (init?.method ?? "GET") === "GET") return open();
    if (path === "/treatments" && init?.method === "POST") {
      posts.push({
        body: JSON.parse(String(init.body)) as Record<string, unknown>,
        key: (init.headers as Record<string, string>)["Idempotency-Key"],
      });
      return save ? save() : response(201, { treatments: [{}, {}, {}] });
    }
    return response(404, {});
  });
  vi.stubGlobal("fetch", fetchFn);
  return { posts, fetchFn };
}
/** The section of the open treatments, once its lists are there: one list per section of due items (SG-LIST-10). */
async function openList() {
  await screen.findAllByRole("grid", { name: "Offene Behandlungen" });
  return screen.getByRole("region", { name: "Offene Behandlungen" });
}
const show = () =>
  render(
    <MemoryRouter>
      <TreatmentsPage api="http://api" token={token} />
    </MemoryRouter>,
  );

afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  // The buffer is shared by the whole file: a write this test left in it is dropped, not sent by the next test (US-QS-10).
  await drainOutbox();
});

describe("US-BEH-01 Seite Behandlung planen", () => {
  it("US-BEH-01 · DS-52 while loading, skeletons mirror the page and one status says what loads", async () => {
    fakeServer([specimen("e1", "Bogenhanf")]);
    delayLoads();
    const { container } = show();
    expect(await screen.findAllByRole("status")).toHaveLength(1);
    expect(container.querySelectorAll('[aria-hidden="true"].animate-pulse').length).toBeGreaterThan(
      1,
    );
  });

  it("US-QS-14 · DS-56 the pending body of the page of Heute has one status that says what loads", async () => {
    fakeServer([specimen("e1", "Bogenhanf")]);
    delayLoads();
    render(
      <MemoryRouter>
        <TreatmentsPage api="http://api" token={token} host />
      </MemoryRouter>,
    );
    const status = await screen.findByRole("status");
    expect(status.textContent).toContain("Offene Behandlungen werden geladen");
    expect(screen.getAllByRole("status")).toHaveLength(1);
  });

  it("US-BEH-01 · DS-48 an invalid form focuses the first invalid field and links its message", async () => {
    fakeServer([specimen("e1", "Bogenhanf")]);
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole("button", { name: "Behandlung sichern" }));
    const first = screen.getByRole("checkbox", { name: "Bogenhanf" });
    await vi.waitFor(() => expect(document.activeElement).toBe(first));
    expect(first.getAttribute("aria-invalid")).toBe("true");
    const reason = screen.getByLabelText("Grund");
    const alert = screen.getAllByRole("alert").find((a) => a.textContent?.includes("Grund"));
    expect(alert).toBeTruthy();
    expect(reason.getAttribute("aria-describedby")).toContain(alert?.id ?? "none");
  });

  it("US-BEH-01 · DS-49 the refusal shows the German text of its code, never the raw server text", async () => {
    fakeServer([specimen("e1", "Bogenhanf")], () =>
      response(409, { error: { code: "specimen.archived", text: "RAW SERVER TEXT" } }),
    );
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole("checkbox", { name: "Bogenhanf" }));
    await user.type(screen.getByLabelText("Grund"), "Wollläuse");
    await user.click(screen.getByRole("button", { name: "Behandlung sichern" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(ERROR_TEXTS["specimen.archived"]);
    expect(alert.textContent).not.toContain("RAW SERVER TEXT");
  });

  it("US-BEH-01 lists all active specimens, also cuttings, and says what to do without any (P-09, FR-BEH-04)", async () => {
    fakeServer([specimen("e1", "Bogenhanf"), specimen("e2", "Aloe", "cutting")]);
    delayLoads();
    show();
    expect((await screen.findByRole("status")).textContent).toContain("werden geladen");
    expect(await screen.findByRole("checkbox", { name: "Bogenhanf" })).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: "Aloe" })).toBeTruthy();
    cleanup();
    fakeServer([]);
    show();
    expect(await screen.findByText("Du hast noch keine Pflanze.")).toBeTruthy();
    const links = screen.getAllByRole("link", { name: "Pflanze anlegen" });
    // Issue 2233: one step, once on the screen; the empty open list does not repeat the planning's.
    expect(links).toHaveLength(1);
    expect(links[0]?.getAttribute("href")).toBe("/collection?view=plants&sheet=new-plant");
  });

  it("US-BEH-01 saves one treatment with several specimens, reason, agent and date, with an Idempotency-Key", async () => {
    const { posts } = fakeServer([specimen("e1", "Bogenhanf"), specimen("e2", "Aloe")]);
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole("checkbox", { name: "Bogenhanf" }));
    await user.click(screen.getByRole("checkbox", { name: "Aloe" }));
    await user.type(screen.getByLabelText("Grund"), " Wollläuse ");
    await user.type(screen.getByLabelText("Mittel (optional)"), "Neemöl");
    await user.clear(screen.getByLabelText("Datum"));
    await user.type(screen.getByLabelText("Datum"), "2026-10-10");
    await user.click(screen.getByRole("button", { name: "Behandlung sichern" }));
    expect((await screen.findByRole("status")).textContent).toContain("geplant");
    expect(posts).toHaveLength(1);
    expect(posts[0]?.key).toBeTruthy();
    expect(posts[0]?.body).toEqual({
      specimenIds: ["e1", "e2"],
      reason: "Wollläuse",
      agent: "Neemöl",
      date: "2026-10-10",
    });
  });

  it("US-BEH-01 without reason, date or specimen nothing is sent and the form says why", async () => {
    const { posts } = fakeServer([specimen("e1", "Bogenhanf")]);
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole("button", { name: "Behandlung sichern" }));
    const alerts = await screen.findAllByRole("alert");
    expect(alerts.map((a) => a.textContent).join(" ")).toContain("Pflanze");
    await user.click(screen.getByRole("checkbox", { name: "Bogenhanf" }));
    await user.click(screen.getByRole("button", { name: "Behandlung sichern" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Grund");
    await user.type(screen.getByLabelText("Grund"), "Wollläuse");
    await user.clear(screen.getByLabelText("Datum"));
    await user.click(screen.getByRole("button", { name: "Behandlung sichern" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Datum");
    expect(posts).toHaveLength(0);
  });

  it('US-BEH-01 "Kur planen" offers 3 dates at 7 days and sends them as count and interval', async () => {
    const { posts } = fakeServer([specimen("e1", "Bogenhanf")]);
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole("checkbox", { name: "Bogenhanf" }));
    await user.type(screen.getByLabelText("Grund"), "Wollläuse");
    await user.clear(screen.getByLabelText("Datum"));
    await user.type(screen.getByLabelText("Datum"), "2026-10-10");
    await user.click(screen.getByRole("checkbox", { name: "Kur planen (mehrere Termine)" }));
    expect((screen.getByLabelText("Anzahl der Termine") as HTMLInputElement).value).toBe("3");
    expect((screen.getByLabelText("Abstand") as HTMLInputElement).value).toBe("7");
    await user.click(screen.getByRole("button", { name: "Kur planen" }));
    expect((await screen.findByRole("status")).textContent).toContain("3 Termine");
    // Only fields the server knows: a write with an unknown field is refused (issue 2089).
    expect(posts[0]?.body).toEqual({
      specimenIds: ["e1"],
      reason: "Wollläuse",
      date: "2026-10-10",
      count: 3,
      intervalDays: 7,
    });
  });

  it("US-BEH-01 a refusal of the server stays visible with its text and keeps the input (P-10)", async () => {
    fakeServer([specimen("e1", "Bogenhanf")], () =>
      response(409, {
        error: { code: "specimen.archived", text: "Diese Pflanze ist archiviert." },
      }),
    );
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole("checkbox", { name: "Bogenhanf" }));
    await user.type(screen.getByLabelText("Grund"), "Wollläuse");
    await user.click(screen.getByRole("button", { name: "Behandlung sichern" }));
    expect((await screen.findByRole("alert")).textContent).toContain("archiviert");
    expect((screen.getByLabelText("Grund") as HTMLInputElement).value).toBe("Wollläuse");
    // Only a key conflict has the control that frees its key (US-QS-03).
    expect(screen.queryByRole("button", { name: "Hinweis schließen" })).toBeNull();
  });

  it("US-QS-03 · P-10 a key conflict of the plan offers 'Hinweis schließen', which clears the notice, keeps the input and frees the key", async () => {
    const { posts } = fakeServer([specimen("e1", "Bogenhanf")], () =>
      response(409, { error: { code: "idempotency.key_conflict", text: "RAW SERVER TEXT" } }),
    );
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole("checkbox", { name: "Bogenhanf" }));
    await user.type(screen.getByLabelText("Grund"), "Wollläuse");
    await user.click(screen.getByRole("button", { name: "Behandlung sichern" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Deine erste Eingabe ist gesichert.");
    await user.click(within(alert).getByRole("button", { name: "Hinweis schließen" }));
    expect(screen.queryByRole("alert")).toBeNull();
    expect((screen.getByLabelText("Grund") as HTMLInputElement).value).toBe("Wollläuse");
    await user.click(screen.getByRole("button", { name: "Behandlung sichern" }));
    await screen.findByRole("alert");
    expect(posts).toHaveLength(2);
    expect(posts[1]?.key).not.toBe(posts[0]?.key);
  });
});

const due = (
  id: string,
  specimenName: string,
  dueAt: string,
  kind: string,
  text: string,
  agent: string | null = null,
) => ({
  id,
  specimenId: `s-${id}`,
  specimenName,
  reason: `Grund ${id}`,
  agent,
  dueAt,
  status: { kind, days: 1, text },
});

describe("US-BEH-02 offene Behandlungen", () => {
  it("US-BEH-02 · US-QS-18 shows plant, reason, agent or a dash and the due state in the order of the server", async () => {
    fakeServer([specimen("e1", "Bogenhanf")], undefined, () =>
      response(200, {
        treatments: [
          due("a", "Aloe", "2026-10-01", "overdue", "überfällig seit 2 Tagen", "Neemöl"),
          due("b", "Bogenhanf", "2026-10-03", "today", "heute fällig"),
          due("c", "Efeu", "2026-10-20", "later", "20.10.2026"),
        ],
      }),
    );
    show();
    const list = await openList();
    const items = within(list).getAllByRole("row");
    expect(items).toHaveLength(3);
    expect(items[0]?.textContent).toContain("Aloe");
    expect(items[0]?.textContent).toContain("Grund a");
    expect(items[0]?.textContent).toContain("Neemöl");
    expect(items[0]?.textContent).not.toContain("01.10.2026");
    expect(items[0]?.textContent).toContain("2\u00a0Tage überfällig");
    expect(items[1]?.textContent).toContain("kein Mittel");
    expect(items[1]?.textContent).toContain("heute fällig");
    expect(items[2]?.textContent).toContain("20.10.2026");
  });

  it("US-QS-14 · US-QS-18 the status chip is a soft box, not a pill, so a wrapped status text keeps a calm shape", async () => {
    fakeServer([specimen("e1", "Bogenhanf")], undefined, () =>
      response(200, {
        treatments: [due("a", "Aloe", "2026-10-01", "overdue", "überfällig seit 13 Tagen")],
      }),
    );
    show();
    const chip = await screen.findByText("13 Tage überfällig");
    expect(chip.className).toContain("rounded-control");
    expect(chip.className).not.toContain("rounded-full");
  });

  it('US-BEH-02 without open treatments it says "Keine offenen Behandlungen" and what to do next (P-09)', async () => {
    fakeServer([specimen("e1", "Bogenhanf")]);
    show();
    expect(await screen.findByText(/^Keine offenen Behandlungen\.$/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Behandlung planen" })).toBeTruthy();
  });

  it("US-BEH-02 · DS-26 the empty list offers an action that moves to the form", async () => {
    fakeServer([specimen("e1", "Bogenhanf")]);
    const user = userEvent.setup();
    show();
    await screen.findByText(/^Keine offenen Behandlungen\.$/);
    await user.click(await screen.findByRole("button", { name: "Behandlung planen" }));
    expect(document.activeElement).toBe(await screen.findByRole("checkbox", { name: "Bogenhanf" }));
  });

  it("US-BEH-02 says what to do next when something is overdue (P-09)", async () => {
    fakeServer([specimen("e1", "Bogenhanf")], undefined, () =>
      response(200, {
        treatments: [
          due("a", "Aloe", "2026-10-01", "overdue", "überfällig seit 2 Tagen"),
          due("b", "Efeu", "2026-10-02", "overdue", "überfällig seit 1 Tag"),
          due("c", "Efeu", "2026-10-03", "today", "heute fällig"),
        ],
      }),
    );
    show();
    expect(await screen.findByText(/2 Termine sind überfällig, 1 ist heute fällig/)).toBeTruthy();
  });

  it("US-BEH-02 asks with the time zone of the device and shows a load error with a reload", async () => {
    const { fetchFn } = fakeServer([specimen("e1", "Bogenhanf")], undefined, () =>
      response(500, { error: { code: "server.error", text: "Fehler." } }),
    );
    show();
    expect(await screen.findByRole("button", { name: "Erneut versuchen" })).toBeTruthy();
    const asked = fetchFn.mock.calls.map(([url]) => String(url));
    expect(asked.some((u) => u.includes("/treatments?timeZone="))).toBe(true);
  });

  it("US-BEH-02 reloads the list after planning, so the new date shows at once", async () => {
    let state: unknown[] = [];
    fakeServer(
      [specimen("e1", "Bogenhanf")],
      async () => {
        state = [due("n", "Bogenhanf", "2026-10-10", "later", "10.10.2026")];
        return response(201, { treatments: [{}] });
      },
      () => response(200, { treatments: state }),
    );
    const user = userEvent.setup();
    show();
    await screen.findByText(/^Keine offenen Behandlungen\.$/);
    await user.click(await screen.findByRole("checkbox", { name: "Bogenhanf" }));
    await user.type(screen.getByLabelText("Grund"), "Wollläuse");
    await user.click(screen.getByRole("button", { name: "Behandlung sichern" }));
    expect(await openList()).toBeTruthy();
    expect(screen.queryByText(/^Keine offenen Behandlungen\.$/)).toBeNull();
  });
});

type Tick = { path: string; body: Record<string, unknown>; key: string | undefined };

/** A server with open treatments that the "complete" call removes; `history` is what the route of all done treatments answers. */
function doneServer(
  complete: (id: string) => Promise<Response> | undefined = () => undefined,
  history: unknown[] = [],
) {
  let rows = [
    due("a", "Aloe", "2026-10-01", "overdue", "überfällig seit 2 Tagen"),
    due("b", "Bogenhanf", "2026-10-03", "today", "heute fällig"),
  ];
  const ticks: Tick[] = [];
  const server = fakeServer(
    [specimen("s-a", "Aloe"), specimen("s-b", "Bogenhanf")],
    undefined,
    () => response(200, { treatments: rows }),
    (path, init) => {
      const m = /^\/treatments\/([^/]+)\/complete$/.exec(path);
      if (m && init?.method === "POST") {
        const id = m[1] as string;
        ticks.push({
          path,
          body: JSON.parse(String(init.body)) as Record<string, unknown>,
          key: (init.headers as Record<string, string>)["Idempotency-Key"],
        });
        const refused = complete(id);
        if (refused) return refused;
        rows = rows.filter((r) => r.id !== id);
        return response(200, {
          treatment: { id, done: true, doneAt: "2026-10-03" },
          changed: true,
        });
      }
      if (path === "/treatments/done") return response(200, { treatments: history });
      return undefined;
    },
  );
  return { ...server, ticks };
}

const doneEntry = (
  id: string,
  doneAt: string,
  agent: string | null = null,
  plant: [string, string] = ["s-a", "Aloe"],
) => ({
  id,
  specimenId: plant[0],
  specimenName: plant[1],
  reason: `Grund ${id}`,
  agent,
  dueAt: "2026-10-01",
  done: true,
  doneAt,
  courseId: null,
});

describe("US-BEH-03 Behandlung abhaken", () => {
  it("US-QS-32 · US-BEH-03 · US-QS-18 every open row has a round check, with no text, that names the row for screen readers", async () => {
    doneServer();
    show();
    const list = await openList();
    const buttons = within(list).getAllByRole("button");
    expect(buttons.map((b) => b.textContent)).toEqual(["", ""]);
    expect(buttons[0]?.getAttribute("aria-label")).toBe("Grund a bei Aloe als erledigt abhaken");
  });

  it("US-BEH-03 a tap sends the id with the device's time zone and an Idempotency-Key; the row stays in its place as 'Erledigt · Rückgängig'", async () => {
    const { ticks } = doneServer();
    const user = userEvent.setup();
    show();
    await user.click(
      await screen.findByRole("button", { name: "Grund a bei Aloe als erledigt abhaken" }),
    );
    const undo = await screen.findByRole("button", { name: "Rückgängig: Grund a bei Aloe" });
    expect(undo.closest("p")?.textContent).toBe("Erledigt · Rückgängig");
    expect(ticks).toHaveLength(1);
    expect(ticks[0]?.path).toBe("/treatments/a/complete");
    expect(ticks[0]?.body).toEqual({ timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone });
    expect(ticks[0]?.key).toBeTruthy();
    const list = screen.getByRole("region", { name: "Offene Behandlungen" });
    expect(within(list).getAllByRole("row")).toHaveLength(2);
    expect(within(list).getByText("Aloe")).toBeTruthy();
  });

  it("US-BEH-03 after the last one is done the list says there are none once the 8 s undo window has ended (P-09)", async () => {
    doneServer();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      show();
      fireEvent.click(
        await screen.findByRole("button", { name: "Grund a bei Aloe als erledigt abhaken" }),
      );
      fireEvent.click(
        await screen.findByRole("button", { name: "Grund b bei Bogenhanf als erledigt abhaken" }),
      );
      await screen.findByRole("button", { name: "Rückgängig: Grund b bei Bogenhanf" });
      expect(screen.queryByText(/^Keine offenen Behandlungen\.$/)).toBeNull();
      act(() => vi.advanceTimersByTime(8000));
      expect(await screen.findByText(/^Keine offenen Behandlungen\.$/)).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it("US-BEH-03 a double tap sends one request", async () => {
    const { ticks } = doneServer();
    const user = userEvent.setup();
    show();
    const button = await screen.findByRole("button", {
      name: "Grund a bei Aloe als erledigt abhaken",
    });
    await user.dblClick(button);
    await screen.findByRole("button", { name: "Rückgängig: Grund a bei Aloe" });
    expect(ticks).toHaveLength(1);
  });

  it("US-BEH-03 a refusal stays visible with its text and the row stays open (P-10)", async () => {
    doneServer(() =>
      response(409, {
        error: { code: "specimen.archived", text: "Diese Pflanze ist archiviert." },
      }),
    );
    const user = userEvent.setup();
    show();
    await user.click(
      await screen.findByRole("button", { name: "Grund a bei Aloe als erledigt abhaken" }),
    );
    expect((await screen.findByRole("alert")).textContent).toContain("archiviert");
    expect(screen.queryByText(/als erledigt eingetragen/)).toBeNull();
    expect(
      screen.getByRole("button", { name: "Grund a bei Aloe als erledigt abhaken" }),
    ).toBeTruthy();
  });

  it("US-BEH-03 an unknown treatment (done elsewhere and removed) is reported, the list reloads", async () => {
    doneServer(() =>
      response(404, {
        error: { code: "treatment.not_found", text: "Diese Behandlung gibt es nicht." },
      }),
    );
    const user = userEvent.setup();
    show();
    await user.click(
      await screen.findByRole("button", { name: "Grund a bei Aloe als erledigt abhaken" }),
    );
    expect((await screen.findByRole("alert")).textContent).toContain("gibt es nicht");
  });
});

describe("US-BEH-03 Verlauf aller Pflanzen", () => {
  it("US-BEH-03 lists the done treatments of every plant at once, latest first, with the plant and the done date", async () => {
    doneServer(undefined, [
      doneEntry("x", "2026-10-03", "Neemöl"),
      doneEntry("y", "2026-09-20", null, ["s-b", "Bogenhanf"]),
    ]);
    show();
    const list = await screen.findByRole("list", { name: "Erledigte Behandlungen" });
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(items[0]?.textContent).toContain("Grund x");
    expect(items[0]?.textContent).toContain("Pflanze: Aloe");
    expect(items[0]?.textContent).toContain("Mittel: Neemöl");
    expect(items[0]?.textContent).toContain("Erledigt am: 03.10.2026");
    expect(items[1]?.textContent).toContain("Pflanze: Bogenhanf");
    expect(items[1]?.textContent).toContain("Mittel: —");
  });

  it("US-BEH-03 a done row is an object row: the reason is its title and, as no treatment holds a photo yet, the thumbnail is the drawn placeholder", async () => {
    doneServer(undefined, [doneEntry("x", "2026-10-03", "Neemöl")]);
    show();
    const list = await screen.findByRole("list", { name: "Erledigte Behandlungen" });
    const row = within(list).getByText("Grund x").closest("[data-object-row]") as HTMLElement;
    expect(row).toBeTruthy();
    expect(row.querySelector("img")).toBeNull();
    expect(row.querySelector('svg[focusable="false"]')).toBeTruthy();
    expect(within(row).queryByRole("button")).toBeNull();
    expect(within(row).queryByRole("link")).toBeNull();
  });

  it("US-BEH-03 · F-0101 the filter by plant has a visible label, shows from two plants and narrows the list; it can be cleared", async () => {
    doneServer(undefined, [
      doneEntry("x", "2026-10-03"),
      doneEntry("y", "2026-09-20", null, ["s-b", "Bogenhanf"]),
    ]);
    const user = userEvent.setup();
    show();
    await user.selectOptions(await screen.findByLabelText("Pflanze"), "s-b");
    const list = screen.getByRole("list", { name: "Erledigte Behandlungen" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(1);
    expect(within(list).getByText(/Pflanze: Bogenhanf/)).toBeTruthy();
    await user.selectOptions(screen.getByLabelText("Pflanze"), "");
    expect(
      within(screen.getByRole("list", { name: "Erledigte Behandlungen" })).getAllByRole("listitem"),
    ).toHaveLength(2);
  });

  it("US-BEH-03 · F-0101 one plant with done treatments needs no filter", async () => {
    doneServer(undefined, [doneEntry("x", "2026-10-03")]);
    show();
    await screen.findByRole("list", { name: "Erledigte Behandlungen" });
    expect(screen.queryByLabelText("Pflanze")).toBeNull();
  });

  it("US-BEH-03 · SG-STATE-01 without a done treatment the view says so in one line", async () => {
    doneServer(undefined, []);
    show();
    expect(await screen.findByText("Noch keine Behandlung erledigt.")).toBeTruthy();
    expect(screen.queryByRole("list", { name: "Erledigte Behandlungen" })).toBeNull();
  });

  it("US-BEH-03 ticking off reloads the shown history", async () => {
    const entries: unknown[] = [];
    doneServer(undefined, entries);
    const user = userEvent.setup();
    show();
    await screen.findByText("Noch keine Behandlung erledigt.");
    entries.push(doneEntry("z", "2026-10-03"));
    await user.click(
      await screen.findByRole("button", { name: "Grund a bei Aloe als erledigt abhaken" }),
    );
    expect(await screen.findByRole("list", { name: "Erledigte Behandlungen" })).toBeTruthy();
  });
});

describe("US-QS-10 Behandlung abhaken wird angesagt", () => {
  const tickButton = () =>
    screen.findByRole("button", { name: "Grund a bei Aloe als erledigt abhaken" });
  // The shell shows the note in its banner (`navigation.test.tsx`); here a probe reads it from the announcer's context.
  const NoteProbe = () => <p data-testid="note">{useAnnounce()?.note}</p>;
  const withAnnouncer = () =>
    render(
      <MemoryRouter>
        <AnnouncerProvider>
          <NoteProbe />
          <TreatmentsPage api="http://api" token={token} />
        </AnnouncerProvider>
      </MemoryRouter>,
    );
  const heard = () => document.querySelector("[aria-live=polite]")?.textContent?.trim();

  it("US-QS-10 the result of ticking off is said by the live region; the undo row takes the focus the button had, and nothing else does", async () => {
    doneServer();
    const user = userEvent.setup();
    withAnnouncer();
    await user.click(await tickButton());
    await waitFor(() => expect(heard()).toBe("„Aloe“: „Grund a“ als erledigt eingetragen."));
    const undo = await screen.findByRole("button", { name: "Rückgängig: Grund a bei Aloe" });
    expect(document.activeElement).toBe(undo);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("US-QS-10 offline a tick-off is buffered, the row is hidden, the state is text and announced, and it is delivered once when online", async () => {
    // The buffer sends a write under the account it was made under (US-QS-07): the device is signed in as one.
    window.localStorage.setItem(
      "oidc.user:http://localhost:18081/realms/pflanzendex:pflanzendex-web",
      JSON.stringify({ access_token: "tok", profile: { sub: "keeper-a" } }),
    );
    const state = vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
    const { ticks } = doneServer();
    const user = userEvent.setup();
    withAnnouncer();
    await user.click(await tickButton());
    expect(ticks).toHaveLength(0);
    await waitFor(() =>
      expect(heard()).toMatch(/^Du bist offline\. Wird gesendet, sobald du wieder online bist: /),
    );
    expect(screen.getByTestId("note").textContent).toMatch(/^Du bist offline\. Wird gesendet, /);
    expect(
      screen.queryByRole("button", { name: "Grund a bei Aloe als erledigt abhaken" }),
    ).toBeNull();
    state.mockReturnValue(true);
    act(() => void window.dispatchEvent(new Event("online")));
    await waitFor(() => expect(heard()).toMatch(/^Nachträglich gesendet: /));
    expect(ticks).toHaveLength(1);
    expect(ticks[0]?.path).toBe("/treatments/a/complete");
  });
});

describe("US-QS-14 · US-BEH-02 the treatments as a section of Heute (host)", () => {
  beforeAll(() => {
    // jsdom has neither: the responsive modal reads the media query, the sheet captures the pointer.
    Element.prototype.setPointerCapture ??= () => undefined;
    window.matchMedia ??= ((query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
      onchange: null,
    })) as unknown as typeof window.matchMedia;
  });
  const showHost = (onPlan = vi.fn()) =>
    render(
      <MemoryRouter>
        <TreatmentsPage api="http://api" token={token} host onPlan={onPlan} />
      </MemoryRouter>,
    );

  it("US-QS-14 · SG-LIST-10 has no h1 and no title of its own (the page names it); its list title is level 2, its sections 3 and its plants 4", async () => {
    doneServer();
    const user = userEvent.setup();
    showHost();
    await openList();
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
    expect(screen.getByRole("heading", { level: 2, name: "Offene Behandlungen" })).toBeTruthy();
    // Due items are sections of one list (SG-LIST-10): the sections are one level below the title, the plants one below them.
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual([
      "Überfällig · 1\u00a0Termin",
      "Heute · 1\u00a0Termin",
    ]);
    expect(screen.getByRole("heading", { level: 4, name: "Aloe" })).toBeTruthy();
    // The history is the other part of the segment "Offen | Erledigt" (US-QS-18, A-05).
    await user.click(screen.getByRole("button", { name: "Erledigt" }));
    expect(screen.getByRole("heading", { level: 2, name: "Erledigte Behandlungen" })).toBeTruthy();
  });

  it("US-QS-14 · US-BEH-02 an overdue row shows its status text from the data as a chip", async () => {
    doneServer();
    showHost();
    const list = await openList();
    expect(within(list).getByText("2 Tage überfällig").className).toContain("rounded-control");
  });

  it("US-QS-32 · issue 2233 the empty layer shows Behandlung planen once: the empty line has no second one", async () => {
    fakeServer([specimen("e1", "Bogenhanf")]);
    showHost();
    expect(await screen.findByText(/^Keine offenen Behandlungen\.$/)).toBeTruthy();
    expect(await screen.findAllByRole("button", { name: "Behandlung planen" })).toHaveLength(1);
  });

  it("US-QS-32 · issue 2233 the empty layer without a plant names Pflanze anlegen once", async () => {
    fakeServer([]);
    showHost();
    expect(await screen.findByText(/^Keine offenen Behandlungen\.$/)).toBeTruthy();
    expect(await screen.findAllByRole("link", { name: "Pflanze anlegen" })).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Behandlung planen" })).toBeNull();
  });

  it("US-QS-14 · US-BEH-01 · A-04 the host has no form: Behandlung planen hands over to the planning layer", async () => {
    doneServer();
    const onPlan = vi.fn();
    showHost(onPlan);
    await openList();
    expect(screen.queryByRole("button", { name: "Behandlung sichern" })).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Behandlung planen" }));
    expect(onPlan).toHaveBeenCalledTimes(1);
  });

  it("US-QS-32 · SG-BTN-01 the host's Behandlung planen is a tinted button without a border, and the section has no filled button", async () => {
    doneServer();
    const { container } = showHost();
    await openList();
    const plan = screen.getByRole("button", { name: "Behandlung planen" });
    expect(isTinted(plan)).toBe(true);
    expect(hasOwnBorder(plan)).toBe(false);
    expect(filledIn(container)).toEqual([]);
  });

  it("US-QS-34 · SG-TOUCH-07 a sideways swipe below the switch moves between Offen and Erledigt; a row to tick off keeps its swipe", async () => {
    doneServer();
    showHost();
    const list = await openList();
    const chosen = (name: string) =>
      screen.getByRole("button", { name }).getAttribute("aria-pressed") === "true";
    swipeSideways(within(list).getByText("2 Tage überfällig"));
    expect(chosen("Offen")).toBe(true);
    swipeSideways(screen.getByRole("button", { name: "Behandlung planen" }));
    expect(chosen("Erledigt")).toBe(true);
    swipeSideways(
      screen.getByRole("heading", { level: 2, name: "Erledigte Behandlungen" }),
      "right",
    );
    expect(chosen("Offen")).toBe(true);
  });
});

describe("US-QS-15 the open treatments fit a layer", () => {
  it("US-QS-15 · US-BEH-03 · US-QS-18 a row is compact: reason and agent in one line, the chip, and a round check that names the plant", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              treatments: [
                {
                  id: "a",
                  specimenName: "Aloe",
                  reason: "Läuse",
                  agent: "Neemöl",
                  dueAt: "2026-10-01",
                  status: { kind: "overdue", text: "überfällig seit 2 Tagen" },
                },
              ],
            }),
            { status: 200 },
          ),
      ),
    );
    render(
      <MemoryRouter>
        <OpenTreatments
          api="http://api"
          token={async () => "tok"}
          next={{ label: "Zur Sammlung", href: "/collection" }}
          host
        />
      </MemoryRouter>,
    );
    // The line is split in parts that stay whole (US-QS-15): it reads the same as one text.
    expect(
      await screen.findByText(
        (_, el) =>
          !!el?.querySelector("[data-meta-part]") && plain(el.textContent) === "Läuse · Neemöl",
      ),
    ).toBeTruthy();
    expect(screen.getByText("2 Tage überfällig")).toBeTruthy();
    // One heading, no sentence above the list (US-QS-15).
    expect(screen.queryByText(/Behandle diese Pflanzen zuerst/)).toBeNull();
    const done = screen.getByRole("button", { name: "Läuse bei Aloe als erledigt abhaken" });
    expect(isTinted(done)).toBe(false);
    expect(hasOwnBorder(done)).toBe(false);
  });
});

describe("US-QS-32 the undo belongs to the tick-off that completed the treatment", () => {
  it("US-QS-32 a tap on a treatment another device already ticked off holds nothing: no undo row", async () => {
    const { ticks } = doneServer(() =>
      response(200, { treatment: { id: "a", done: true, doneAt: "2026-10-02" }, changed: false }),
    );
    const user = userEvent.setup();
    show();
    await user.click(
      await screen.findByRole("button", { name: "Grund a bei Aloe als erledigt abhaken" }),
    );
    await vi.waitFor(() => expect(ticks).toHaveLength(1));
    await act(() => new Promise((done) => setTimeout(done, 30)));
    expect(screen.queryByRole("button", { name: /^Rückgängig/ })).toBeNull();
  });

  it("US-QS-32 a second tap while a tick-off is in flight does not move the undo to the other row", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((done) => {
      release = done;
    });
    const { ticks } = doneServer(async () => {
      await gate;
      return response(200, {
        treatment: { id: "a", done: true, doneAt: "2026-10-03" },
        changed: true,
      });
    });
    show();
    fireEvent.click(
      await screen.findByRole("button", { name: "Grund a bei Aloe als erledigt abhaken" }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Grund b bei Bogenhanf als erledigt abhaken" }),
    );
    release();
    await screen.findByRole("button", { name: "Rückgängig: Grund a bei Aloe" });
    expect(screen.queryByRole("button", { name: "Rückgängig: Grund b bei Bogenhanf" })).toBeNull();
    expect(ticks).toHaveLength(1);
  });
});
