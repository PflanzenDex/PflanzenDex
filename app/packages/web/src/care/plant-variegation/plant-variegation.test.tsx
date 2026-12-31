// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  localToday,
  VARIEGATION_EVENT_TYPES,
  type VariegationEventRow,
  type VariegationView,
} from "@pflanzendex/core";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { currentTimeZone, FeaturesProvider } from "@/shared/data";
import { dateText } from "@/shared/lib/format";
import { expectInactiveOffline, goOffline, goOnline } from "@/shared/testing/network-state";
import { eventSchema } from "./event-form/event-schema";
import { PlantVariegation } from "./plant-variegation";

const json = (status: number, body: unknown) => Response.json(body, { status });
const TOKEN = async () => "tok";
const API = "http://api";
const EVENTS = "/specimens/e1/variegation-events";

const event = (n: number, extra: Partial<VariegationEventRow> = {}): VariegationEventRow => ({
  id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
  specimenId: "e1",
  date: `2026-10-${String(n).padStart(2, "0")}`,
  type: "half_moon_leaf",
  note: null,
  photo: null,
  createdAt: `2026-10-${String(n).padStart(2, "0")}T08:00:00.000000Z`,
  ...extra,
});
const view = (
  events: VariegationEventRow[],
  extra: Partial<VariegationView> = {},
): VariegationView => ({
  specimenId: "e1",
  variegated: true,
  keeperOff: false,
  events,
  warning: null,
  ...extra,
});

type Sent = { path: string; method: string; body: unknown; key: string | null };
/** Answers by "METHOD path"; a request without a route answers 404. Every write is recorded. */
function server(routes: Record<string, () => Response>): Sent[] {
  const sent: Sent[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const u = new URL(String(url));
      const method = init?.method ?? "GET";
      if (method !== "GET")
        sent.push({
          path: u.pathname + u.search,
          method,
          body: typeof init?.body === "string" ? JSON.parse(init.body) : init?.body,
          key: new Headers(init?.headers).get("Idempotency-Key"),
        });
      const make = routes[`${method} ${u.pathname}`];
      return make ? make() : json(404, { error: { code: "specimen.not_found", text: "x" } });
    }),
  );
  return sent;
}
/** A server with these events, read only as far as the test needs no write. */
const holding = (events: VariegationEventRow[], extra: Partial<VariegationView> = {}) =>
  server({ [`GET ${EVENTS}`]: () => json(200, view(events, extra)) });

const show = (on = true, readOnly = false) =>
  render(
    <MemoryRouter>
      <FeaturesProvider features={{ variegation: on }}>
        <PlantVariegation api={API} token={TOKEN} specimenId="e1" readOnly={readOnly} />
      </FeaturesProvider>
    </MemoryRouter>,
  );

const addButton = () => screen.findByRole("button", { name: "Ereignis eintragen" });
/** Opens the sheet of a new event and returns its form. */
async function openNew(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await addButton());
  return within(await screen.findByRole("form", { name: "Neues Ereignis" }));
}
const save = () => screen.getByRole("button", { name: "Ereignis sichern" });
const EDIT = `Ereignis bearbeiten: Halbmondblatt, ${dateText("2026-10-03")}`;
const REMOVE = `Ereignis entfernen: Halbmondblatt, ${dateText("2026-10-03")}`;

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => "blob:event");
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("US-VAR-07 the variegation events of a plant", () => {
  it("US-VAR-07 nothing logged yet is one line, and Ereignis eintragen above it is the next step (P-09)", async () => {
    holding([]);
    show();
    expect(await screen.findByText("Noch kein Ereignis eingetragen.")).toBeTruthy();
    expect(await addButton()).toBeTruthy();
  });

  it("US-VAR-07 the events list type, date and note, in the order of the server (newest first)", async () => {
    holding([
      event(9, { type: "all_white_leaf", note: "oben am Trieb" }),
      event(3, { type: "variegated_leaf" }),
    ]);
    show();
    const list = await screen.findByRole("grid", { name: "Panaschierungs-Ereignisse" });
    const rows = within(list).getAllByRole("row");
    expect(rows).toHaveLength(2);
    expect(rows[0]?.textContent).toContain("Ganz weißes Blatt");
    expect(rows[0]?.textContent).toContain(dateText("2026-10-09"));
    expect(rows[0]?.textContent).toContain("oben am Trieb");
    expect(rows[1]?.textContent).toContain("Panaschiertes Blatt");
    expect(rows[1]?.textContent).toContain(dateText("2026-10-03"));
  });

  it("US-VAR-07 the form offers the five types, and an event without a type is refused before anything is sent", async () => {
    const sent = holding([]);
    const user = userEvent.setup();
    show();
    const form = await openNew(user);
    const options = within(form.getByRole("combobox", { name: "Art" })).getAllByRole("option");
    expect(options.map((o) => o.textContent)).toEqual([
      "Bitte wählen",
      "Ganz grünes Blatt",
      "Ganz weißes Blatt",
      "Halbmondblatt",
      "Rückschnitt bis zum Knoten",
      "Panaschiertes Blatt",
    ]);
    expect(options).toHaveLength(VARIEGATION_EVENT_TYPES.length + 1);
    await user.click(save());
    expect(await screen.findByText("Wähle die Art des Ereignisses.")).toBeTruthy();
    expect(sent).toEqual([]);
  });

  it("US-VAR-07 logging sends type, today's date, note and time zone once, with a repeat key, and the list shows the event", async () => {
    let events: VariegationEventRow[] = [];
    const sent = server({
      [`GET ${EVENTS}`]: () => json(200, view(events)),
      [`POST ${EVENTS}`]: () => {
        events = [event(3, { note: "am dritten Knoten" })];
        return json(201, events[0]);
      },
    });
    const user = userEvent.setup();
    show();
    const form = await openNew(user);
    await user.selectOptions(form.getByRole("combobox", { name: "Art" }), "half_moon_leaf");
    await user.type(form.getByRole("textbox", { name: /Notiz/ }), " am dritten Knoten ");
    await user.click(save());
    expect(await screen.findByText("am dritten Knoten")).toBeTruthy();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ method: "POST", path: EVENTS });
    expect(sent[0]?.body).toEqual({
      type: "half_moon_leaf",
      date: localToday(new Date(), currentTimeZone()),
      note: "am dritten Knoten",
      timeZone: currentTimeZone(),
    });
    expect(sent[0]?.key).toBeTruthy();
  });

  it("US-VAR-07 a refusal of the server stays in the form with the input kept (P-10)", async () => {
    server({
      [`GET ${EVENTS}`]: () => json(200, view([])),
      [`POST ${EVENTS}`]: () =>
        json(400, { error: { code: "variegation.date_in_future", text: "raw server text" } }),
    });
    const user = userEvent.setup();
    show();
    const form = await openNew(user);
    await user.selectOptions(form.getByRole("combobox", { name: "Art" }), "half_moon_leaf");
    await user.click(save());
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).not.toContain("raw server text");
    expect(alert.textContent).toContain("Zukunft");
    expect((form.getByRole("combobox", { name: "Art" }) as HTMLSelectElement).value).toBe(
      "half_moon_leaf",
    );
  });

  it("US-VAR-07 the note holds 500 characters at most", () => {
    const fields = { type: "half_moon_leaf", date: "2026-10-03", removePhoto: false };
    expect(eventSchema.safeParse({ ...fields, note: "a".repeat(500) }).success).toBe(true);
    expect(eventSchema.safeParse({ ...fields, note: "a".repeat(501) }).success).toBe(false);
  });

  it("US-VAR-07 a chosen photo is sent after the event is saved, and a refused photo says so (P-10)", async () => {
    const saved = event(3);
    const sent = server({
      [`GET ${EVENTS}`]: () => json(200, view([])),
      [`POST ${EVENTS}`]: () => json(201, saved),
      [`POST ${EVENTS}/${saved.id}/photo`]: () =>
        json(502, { error: { code: "media.storage_unavailable", text: "x" } }),
    });
    const user = userEvent.setup();
    show();
    const form = await openNew(user);
    await user.selectOptions(form.getByRole("combobox", { name: "Art" }), "half_moon_leaf");
    await user.upload(
      form.getByLabelText("Foto wählen"),
      new File(["x"], "blatt.jpg", { type: "image/jpeg" }),
    );
    await user.click(save());
    expect(await screen.findByText(/Das Ereignis ist gesichert, das Foto nicht\./)).toBeTruthy();
    expect(sent.map((s) => `${s.method} ${s.path}`)).toEqual([
      `POST ${EVENTS}`,
      `POST ${EVENTS}/${saved.id}/photo`,
    ]);
  });

  it("US-VAR-07 a photo of an event shows as a small picture that names its date", async () => {
    server({
      [`GET ${EVENTS}`]: () => json(200, view([event(3, { photo: "7c1e.webp" })])),
      [`GET ${EVENTS}/${event(3).id}/photo`]: () =>
        new Response(new Uint8Array([1]), { headers: { "content-type": "image/webp" } }),
    });
    show();
    const open = await screen.findByRole("button", {
      name: `Foto zum Ereignis vom ${dateText("2026-10-03")} öffnen`,
    });
    expect(within(open).getByRole("img").getAttribute("src")).toBe("blob:event");
  });
});

describe("US-VAR-07 correcting and removing an event needs the keeper's confirmation", () => {
  const withWrites = () =>
    server({
      [`GET ${EVENTS}`]: () => json(200, view([event(3, { note: "alt" })])),
      [`PUT ${EVENTS}/${event(3).id}`]: () => json(200, event(3, { note: "neu" })),
      [`DELETE ${EVENTS}/${event(3).id}`]: () => json(200, { id: event(3).id }),
    });

  it("US-VAR-07 a correction starts with the logged values and writes only after Änderung sichern", async () => {
    const sent = withWrites();
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole("button", { name: EDIT }));
    const form = within(await screen.findByRole("form", { name: "Ereignis" }));
    expect((form.getByRole("combobox", { name: "Art" }) as HTMLSelectElement).value).toBe(
      "half_moon_leaf",
    );
    const note = form.getByRole("textbox", { name: /Notiz/ });
    expect((note as HTMLTextAreaElement).value).toBe("alt");
    await user.clear(note);
    await user.type(note, "neu");
    await user.click(save());
    const ask = await screen.findByRole("dialog", { name: "Ereignis ändern?" });
    expect(sent).toEqual([]);
    await user.click(within(ask).getByRole("button", { name: "Änderung sichern" }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]?.method).toBe("PUT");
    expect(sent[0]?.body).toMatchObject({
      type: "half_moon_leaf",
      date: "2026-10-03",
      note: "neu",
      confirmed: true,
      removePhoto: false,
    });
  });

  it("US-VAR-07 declining the question of a correction writes nothing", async () => {
    const sent = withWrites();
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole("button", { name: EDIT }));
    await screen.findByRole("form", { name: "Ereignis" });
    await user.click(save());
    const ask = await screen.findByRole("dialog", { name: "Ereignis ändern?" });
    await user.click(within(ask).getByRole("button", { name: "Abbrechen" }));
    expect(sent).toEqual([]);
  });

  it("US-VAR-07 Entfernen asks first, names the event, and writes only when the keeper confirms (P-10)", async () => {
    const sent = withWrites();
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole("button", { name: REMOVE }));
    const first = await screen.findByRole("dialog", { name: "Ereignis entfernen?" });
    expect(first.textContent).toContain("Halbmondblatt");
    expect(first.textContent).toContain(dateText("2026-10-03"));
    await user.click(within(first).getByRole("button", { name: "Abbrechen" }));
    expect(sent).toEqual([]);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await user.click(screen.getByRole("button", { name: REMOVE }));
    const second = await screen.findByRole("dialog", { name: "Ereignis entfernen?" });
    await user.click(within(second).getByRole("button", { name: "Ereignis entfernen" }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({ method: "DELETE", body: { confirmed: true } });
  });

  it("US-QS-30 · US-VAR-07 offline, Entfernen is inactive and says why", async () => {
    withWrites();
    show();
    const remove = await screen.findByRole("button", { name: REMOVE });
    goOffline();
    expectInactiveOffline(remove);
    goOnline();
  });
});

describe("US-VAR-07 where no event can be logged", () => {
  const expectNoLogging = async () => {
    expect(await screen.findByText("Halbmondblatt")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Ereignis eintragen" })).toBeNull();
  };
  const expectReadOnly = async () => {
    await expectNoLogging();
    expect(screen.queryByRole("button", { name: EDIT })).toBeNull();
    expect(screen.queryByRole("button", { name: REMOVE })).toBeNull();
  };

  it("US-VAR-07 a plant whose entry is no cultivar offers no logging, but its events can be corrected and removed (P-10)", async () => {
    holding([event(3)], { variegated: false });
    show();
    await expectNoLogging();
    expect(screen.getByRole("button", { name: EDIT })).toBeTruthy();
    expect(screen.getByRole("button", { name: REMOVE })).toBeTruthy();
  });

  it("US-VAR-07 after a removal where nothing is logged any more the focus stays on the history (US-QS-08)", async () => {
    let events = [event(3)];
    server({
      [`GET ${EVENTS}`]: () => json(200, view(events, { variegated: false })),
      [`DELETE ${EVENTS}/${event(3).id}`]: () => {
        events = [];
        return json(200, { id: event(3).id });
      },
    });
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole("button", { name: REMOVE }));
    const ask = await screen.findByRole("dialog", { name: "Ereignis entfernen?" });
    await user.click(within(ask).getByRole("button", { name: "Ereignis entfernen" }));
    expect(await screen.findByText("Noch kein Ereignis eingetragen.")).toBeTruthy();
    const history = screen.getByRole("region", { name: "Panaschierung" });
    await waitFor(() => expect(document.activeElement).toBe(history));
  });

  it("US-ONB-09 · US-VAR-07 with the keeper switch off the logged events stay readable without the writes", async () => {
    holding([event(3)], { keeperOff: true });
    show(false);
    await expectReadOnly();
  });

  it("US-VAR-07 · US-QS-32 the events of an archived plant are read only", async () => {
    holding([event(3)]);
    show(true, true);
    await expectReadOnly();
  });
});
