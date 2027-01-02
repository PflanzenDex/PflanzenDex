// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "../../shared/data";
import { DraftsSection } from "./drafts-section";
import { expectOneLoadingStatus } from "@/shared/ui/skeleton.loading-contract";
import table from "../ai.de.json";
import { DraftsSkeleton } from "./drafts-section.skeleton";
import { hasOwnBorder, isFilled, isPlain } from "@/shared/ui/button.roles";
import { hasErrorMark } from "@/shared/testing/refusal-mark";

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const token = async () => "tok";
const row = (over: Record<string, unknown> = {}) => ({
  id: "d1",
  clientName: "Claude",
  type: "wish",
  content: { name: "Aloe vera" },
  source: "https://example.test/q",
  status: "open",
  createdAt: "2026-10-10T08:00:00.000Z",
  ...over,
});

function fakeServer(rows: Record<string, unknown>[], photo: Blob | null = null) {
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const method = init?.method ?? "GET";
      const path = new URL(String(url)).pathname;
      if (method === "GET" && path.endsWith("/photo")) {
        calls.push(`${method} ${path}`);
        return new Response(photo, { status: photo ? 200 : 503 });
      }
      if (method === "GET") return response(200, { drafts: rows });
      calls.push(`${method} ${path}`);
      return response(200, {});
    }),
  );
  return calls;
}
/** The address of the router: the layer the last control opened (`?sheet=<id>`, US-QS-15). */
function Address() {
  return <output data-testid="address">{useLocation().search}</output>;
}
const show = () =>
  render(
    <QueryClientProvider client={createQueryClient()}>
      <MemoryRouter>
        <DraftsSection api="http://api" token={token} />
        <Address />
      </MemoryRouter>
    </QueryClientProvider>,
  );
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/**
 * The unit keeps to its number with a no-break space; a text of the client stands in its own isolate
 * (`drafts-section.client-text.test.tsx`), which reads as nothing.
 */
const plain = (text: string) => text.replaceAll("\u00a0", " ").replace(/[\u2068\u2069]/g, "");
/** A control by its whole name. */
const named = (name: string) => (found: string) => plain(found) === name;
/** The name of the button that adopts the draft with this title. */
const labelled = (title: string) => named(`${title} übernehmen`);
/** What an element reads. */
const reads = (element: Element) => plain(element.textContent ?? "");

describe("US-KI-09 inbox of AI drafts", () => {
  it("US-KI-09 FX-81 says what will come here and offers 'Auftrag anlegen', which opens the new-task layer", async () => {
    fakeServer([]);
    const user = userEvent.setup();
    show();
    const line = await screen.findByRole("heading", { level: 2, name: "Noch keine Entwürfe" });
    const box = line.parentElement as HTMLElement;
    expect(within(box).getByText("Hier erscheinen die Ergebnisse deiner Aufträge.")).toBeTruthy();
    expect(
      within(box)
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual(["Auftrag anlegen"]);
    await user.click(within(box).getByRole("button", { name: "Auftrag anlegen" }));
    expect(screen.getByTestId("address").textContent).toBe("?sheet=new-task");
  });

  it("US-KI-09 shows type, name, connection, source and the label 'not reviewed' (KI-R5)", async () => {
    fakeServer([row()]);
    show();
    const list = await screen.findByRole("grid", { name: "KI-Entwürfe" });
    expect(reads(list)).toContain("Wunsch: „Aloe vera“");
    expect(reads(list)).toContain("KI-Entwurf von Claude, noch nicht geprüft");
    expect(list.textContent).toContain("https://example.test/q");
  });

  it("US-KI-14 names the measurement and the watering drafts of the client by their type", async () => {
    fakeServer([
      row({ id: "m1", type: "record_measurement", content: {} }),
      row({ id: "w1", type: "record_watering", content: {} }),
    ]);
    show();
    const list = await screen.findByRole("grid", { name: "KI-Entwürfe" });
    expect(list.textContent).toContain("Messung");
    expect(list.textContent).toContain("Gießen");
  });

  it("US-KI-14 names the plant and the day a watering draft logs, the calendar date not shifted", async () => {
    fakeServer([
      row({
        id: "w2",
        type: "record_watering",
        plantName: "Aloe vera – rot",
        content: { specimenIds: ["s1"], timeZone: "Europe/Berlin", date: "2026-01-01" },
      }),
    ]);
    show();
    const title = "Gießen: Aloe vera – rot, 01.01.2026";
    const list = await screen.findByRole("grid", { name: "KI-Entwürfe" });
    expect(reads(list)).toContain(title);
    expect(screen.getByRole("button", { name: labelled(title) })).toBeTruthy();
  });

  it("US-KI-14 an open watering draft from before the date existed names the plant only (no day invented)", async () => {
    fakeServer([
      row({
        id: "w3",
        type: "record_watering",
        plantName: "Aloe vera – rot",
        content: { specimenIds: ["s1"], timeZone: "Europe/Berlin" },
      }),
    ]);
    show();
    expect(
      await screen.findByRole("button", { name: labelled("Gießen: Aloe vera – rot") }),
    ).toBeTruthy();
  });

  it.each([
    [["s1", "s2"], "Gießen: Aloe vera – rot und 1 weitere, 20.12.2026"],
    [["s1", "s2", "s3", "s2", "s1"], "Gießen: Aloe vera – rot und 2 weitere, 20.12.2026"],
    [["s1", "s1"], "Gießen: Aloe vera – rot, 20.12.2026"],
  ])(
    "US-KI-14 issue 3233 a watering of %o names the first plant and how many others",
    async (specimenIds, title) => {
      fakeServer([
        row({
          type: "record_watering",
          plantName: "Aloe vera – rot",
          content: { specimenIds, date: "2026-12-20" },
        }),
      ]);
      show();
      expect(await screen.findByRole("button", { name: labelled(title) })).toBeTruthy();
    },
  );

  it.each([
    [
      "set_specimen_location",
      { locationId: "l1" },
      { locationName: "Regal 2" },
      "Standort setzen: Aloe vera – rot, Regal 2",
    ],
    [
      "set_specimen_location",
      { locationId: "l9" },
      { locationName: null },
      "Standort setzen: Aloe vera – rot, unbekannter Standort",
    ],
    [
      "set_specimen_light_zone",
      { lightZoneId: "z2" },
      { lightZoneName: "Lampe 2" },
      "Lichtzone setzen: Aloe vera – rot, Zone 2",
    ],
    [
      "set_specimen_light_zone",
      { lightZoneId: "z9" },
      { lightZoneName: null },
      "Lichtzone setzen: Aloe vera – rot, unbekannte Lichtzone",
    ],
    [
      "set_specimen_light_zone",
      { lightZoneId: null },
      {},
      "Lichtzone setzen: Aloe vera – rot, keine eigene Lichtzone",
    ],
    [
      "correct_catch_date",
      { catchDate: "2026-01-01" },
      {},
      "Fangdatum korrigieren: Aloe vera – rot, 01.01.2026",
    ],
    [
      "repot_specimen",
      { date: "2026-12-20", potId: "p1" },
      { potName: "Tontopf" },
      "Eintopfen oder umtopfen: Aloe vera – rot, 20.12.2026, Tontopf",
    ],
    [
      "repot_specimen",
      { timeZone: "Europe/Berlin", potId: "p9" },
      { potName: null },
      "Eintopfen oder umtopfen: Aloe vera – rot, unbekannter Topf",
    ],
    [
      "repot_specimen",
      { timeZone: "Europe/Berlin" },
      {},
      "Eintopfen oder umtopfen: Aloe vera – rot, kein erfasster Topf",
    ],
    // Without a day the operation leaves the pot as it is, so no pot is named.
    ["repot_specimen", {}, {}, "Eintopfen oder umtopfen: Aloe vera – rot"],
    ["restore_specimen", {}, {}, "Aus dem Archiv holen: Aloe vera – rot"],
    [
      "record_measurement",
      { value: 12.5, date: "2026-12-19", quality: "etiolated" },
      {},
      "Messung: Aloe vera – rot, 12,5 cm, vergeilt, 19.12.2026",
    ],
    [
      "record_measurement",
      { value: 5.5, date: "2026-12-19", quality: "conspicuous" },
      {},
      "Messung: Aloe vera – rot, 5,5 cm, auffällig, 19.12.2026",
    ],
    // The operation records a measurement without a quality as healthy (US-WAC-02).
    [
      "record_measurement",
      { value: 15, date: "2026-12-13" },
      {},
      "Messung: Aloe vera – rot, 15 cm, gesund, 13.12.2026",
    ],
  ])(
    "US-KI-09 KI-R3 issue 3407 a draft of %s with %o %o names the plant and every value it sets",
    async (type, content, named, title) => {
      const over = { type, plantName: "Aloe vera – rot", ...named };
      fakeServer([row({ ...over, content: { specimenId: "s1", ...content } })]);
      show();
      expect(await screen.findByRole("button", { name: labelled(title) })).toBeTruthy();
    },
  );

  it.each([
    [
      "a note of a measurement",
      {
        type: "record_measurement",
        plantName: "Aloe vera – rot",
        content: { value: 15, date: "2026-12-13", note: "Zwei Blätter mit braunem Rand." },
      },
      ["Notiz: „Zwei Blätter mit braunem Rand.“"],
    ],
    [
      "a note of a photo assessment",
      {
        type: "photo_assessment",
        plantName: "Aloe – rot",
        measurement: { date: "2026-10-01", value: 12 },
        content: { quality: "healthy", note: "Neues Blatt." },
      },
      ["Notiz (ersetzt eine vorhandene): „Neues Blatt.“"],
    ],
    [
      "every watered plant",
      {
        type: "record_watering",
        plantName: "Aloe vera – rot",
        plantNames: ["Aloe vera – rot", "Efeutute", null],
        content: { specimenIds: ["s1", "s2", "s3"], date: "2026-12-20" },
      },
      ["Pflanzen: Aloe vera – rot, Efeutute, unbekannte Pflanze"],
    ],
    [
      "the markers existing plants get with a new one",
      {
        type: "create_specimen",
        speciesName: "Bogenhanf",
        plantNames: ["Bogenhanf", null],
        content: {
          marker: "rot",
          markers: [
            { specimenId: "s1", marker: "blau" },
            { specimenId: "s2", marker: "gelb" },
          ],
        },
      },
      [
        "Fangdatum: der Tag, an dem du übernimmst",
        "Neue Kennzeichen: „blau“ für Bogenhanf, „gelb“ für unbekannte Pflanze",
      ],
    ],
    [
      "the default light zones",
      { type: "apply_default_light_zones", content: {} },
      [
        "Zone 1 · Stecklingslicht: Lux-Obergrenze 1.500 lx, PPFD 36 µmol/m²/s",
        "Zone 2: Lux-Obergrenze 15.000 lx, PPFD 300 µmol/m²/s",
        "Zone 3: Lux-Obergrenze 100.000 lx, PPFD 1.600 µmol/m²/s",
        "Zone 4: Lux-Obergrenze 110.000 lx, PPFD 2.000 µmol/m²/s",
      ],
    ],
    [
      "the light zone of the default location",
      { type: "apply_default_locations", content: {} },
      ["Der Standort bekommt deine zweite Lichtzone, wenn es eine gibt."],
    ],
  ])(
    "US-KI-09 KI-R3 issue 3407 shows %s under the title and reads it out with 'Übernehmen'",
    async (_what, over, lines) => {
      fakeServer([row(over)]);
      show();
      const adopt = await screen.findByRole("button", { name: /übernehmen$/ });
      const box = document.getElementById(adopt.getAttribute("aria-describedby") ?? "");
      expect([...(box?.children ?? [])].map((p) => plain(p.textContent ?? ""))).toEqual(lines);
    },
  );

  it.each([
    [
      {
        type: "photo_assessment",
        plantName: "Aloe – rot",
        measurement: { date: "2026-10-01", value: 12 },
        content: { quality: "etiolated", name: "gesund" },
      },
      "Fotobeurteilung: Aloe – rot, Messung 12 cm vom 01.10.2026, vergeilt",
    ],
    [
      {
        type: "photo_assessment",
        plantName: "Aloe – rot",
        measurement: { date: "2026-10-01", value: 12 },
        content: { quality: "conspicuous" },
      },
      "Fotobeurteilung: Aloe – rot, Messung 12 cm vom 01.10.2026, auffällig",
    ],
    [
      {
        type: "discover_decision",
        content: { species: "Monstera deliciosa", decision: "no", name: "Monstera deliciosa (Ja)" },
      },
      "Entscheidung bei Entdecken: „Monstera deliciosa“ (Nein)",
    ],
    [
      { type: "wish", content: { name: "Aloe vera", latinName: "Ficus", note: "Zielzone 3" } },
      "Wunsch: „Aloe vera“",
    ],
    [
      { type: "species", content: { latinName: "Ficus lyrata", name: "Rose", note: "geprüft" } },
      "Artprofil: „Ficus lyrata“",
    ],
  ])(
    "US-KI-09 KI-R3 issue 3407 a field %o does not write never shows in the inbox",
    async (over, title) => {
      fakeServer([row(over)]);
      show();
      const adopt = await screen.findByRole("button", { name: labelled(title) });
      expect(adopt.hasAttribute("aria-describedby")).toBe(false);
    },
  );

  it.each([
    [
      {
        type: "create_specimen",
        speciesName: "Bogenhanf",
        content: { marker: "rot“, Standort Balkon" },
      },
      "Neue Pflanze: Bogenhanf, Kennzeichen „rot', Standort Balkon“",
    ],
    [
      { type: "create_location", content: { name: 'Bad", außen, "', kind: "indoor" } },
      "Neuer Standort: „Bad', außen, '“, innen",
    ],
    [
      {
        type: "set_specimen_marker",
        plantName: "Aloe vera",
        content: { marker: "\u202erot\u2066\u0007" },
      },
      "Kennzeichen: „rot“ für Aloe vera",
    ],
  ])(
    "US-KI-09 KI-R3 issue 3407 text of the client in %o neither ends its quotation nor hides or turns a value",
    async (over, title) => {
      fakeServer([row(over)]);
      show();
      expect(await screen.findByRole("button", { name: labelled(title) })).toBeTruthy();
    },
  );

  it("US-KI-09 issue 3407 the source and the client's name show without characters that turn the text", async () => {
    fakeServer([row({ clientName: "Cla\u202eude", source: "Bu\u2067ch" })]);
    show();
    const list = await screen.findByRole("grid", { name: "KI-Entwürfe" });
    expect(reads(list)).toContain("KI-Entwurf von Claude, noch nicht geprüft. Quelle: Buch");
  });

  it("US-KI-09 issue 3407 a draft whose title says everything has no line under it", async () => {
    const content = { specimenIds: ["s1"], date: "2026-12-20" };
    const plantNames = ["Aloe vera – rot"];
    fakeServer([
      row({ type: "record_watering", plantName: "Aloe vera – rot", plantNames, content }),
    ]);
    show();
    const adopt = await screen.findByRole("button", { name: /übernehmen$/ });
    expect(adopt.hasAttribute("aria-describedby")).toBe(false);
  });

  it.each([
    ["etiolated", "Aloe vera – rot", "Messung: Aloe vera – rot, 12 cm, vergeilt"],
    ["healthy", null, "Messung: unbekannte Pflanze, 12 cm, gesund"],
  ])(
    "US-KI-14 issue 3233 a measurement draft also names the judged quality %s, which the keeper adopts with it",
    async (quality, plantName, title) => {
      const content = { specimenId: "s1", value: 12, quality };
      fakeServer([row({ type: "record_measurement", plantName, content })]);
      show();
      expect(await screen.findByRole("button", { name: labelled(title) })).toBeTruthy();
    },
  );

  it.each([
    [true, "Die Qualität hat dein KI-Client beurteilt."],
    [false, ""],
    [undefined, ""],
  ])(
    "US-KI-14 KI-R3 issue 3399 a drafted measurement says that the AI judged the quality (declared: %s)",
    async (qualityJudgedByAi, line) => {
      const content = { specimenId: "s1", value: 12, quality: "etiolated", qualityJudgedByAi };
      fakeServer([row({ type: "record_measurement", plantName: "Aloe vera – rot", content })]);
      show();
      const adopt = await screen.findByRole("button", { name: /übernehmen$/ });
      const id = adopt.getAttribute("aria-describedby");
      expect(id ? document.getElementById(id)?.textContent : "").toBe(line);
    },
  );

  it("US-KI-14 issue 3233 P-04 P-08 a plant that is not in the account is said to be unknown", async () => {
    fakeServer([
      row({ id: "p1", type: "repot_specimen", plantName: null, content: { specimenId: "s1" } }),
      row({
        id: "p2",
        type: "record_watering",
        plantName: null,
        content: { specimenIds: ["s1", "s2"], date: "2026-12-20" },
      }),
      row({ id: "p3", type: "record_watering", plantName: null, content: null }),
    ]);
    show();
    const list = await screen.findByRole("grid", { name: "KI-Entwürfe" });
    expect(list.textContent).toContain("Eintopfen oder umtopfen: unbekannte Pflanze");
    expect(list.textContent).toContain("Gießen: unbekannte Pflanze und 1 weitere, 20.12.2026");
    expect(
      screen.getByRole("button", { name: "Gießen: unbekannte Pflanze übernehmen" }),
    ).toBeTruthy();
  });

  it.each([
    ["its species", { speciesName: "Bogenhanf" }, {}, "Neue Pflanze: Bogenhanf, Kennzeichen „rot“"],
    [
      "its species, not by text in its content",
      { speciesName: "Bogenhanf" },
      { name: "Bert" },
      "Neue Pflanze: Bogenhanf, Kennzeichen „rot“",
    ],
    [
      "an unknown species, not by text in its content",
      { speciesName: null },
      { name: "Bert" },
      "Neue Pflanze: unbekannte Art, Kennzeichen „rot“",
    ],
    [
      "its species and every value it sets (issue 3407)",
      { speciesName: "Bogenhanf", locationName: "Regal 2", lightZoneName: "Lampe 2" },
      { status: "cutting", catchDate: "2026-10-01", locationId: "l1", lightZoneId: "z2" },
      "Neue Pflanze: Bogenhanf, Kennzeichen „rot“, Steckling, Fangdatum 01.10.2026, Standort Regal 2, Lichtzone 2",
    ],
    [
      "its species, a location and a zone of another account as unknown (issue 3407, P-04)",
      { speciesName: "Bogenhanf", locationName: null, lightZoneName: null },
      { marker: null, status: "plant", locationId: "l9", lightZoneId: "z9" },
      "Neue Pflanze: Bogenhanf, unbekannter Standort, unbekannte Lichtzone",
    ],
  ])(
    "US-KI-14 issue 3233 a drafted new plant is titled by %s",
    async (_what, named, own, title) => {
      const content = { speciesId: "s1", marker: "rot", ...own };
      fakeServer([row({ type: "create_specimen", ...named, content })]);
      show();
      expect(await screen.findByRole("button", { name: labelled(title) })).toBeTruthy();
    },
  );

  it.each([
    [
      "create_location",
      { name: "Regal 2", kind: "indoor" },
      {},
      "Neuer Standort: „Regal 2“, innen",
    ],
    [
      "create_location",
      { name: "Balkon", kind: "outdoor", lightZoneId: "z3" },
      { lightZoneName: "Lampe 3" },
      "Neuer Standort: „Balkon“, außen, Lichtzone 3",
    ],
    [
      "create_light_zone",
      { name: "Balkon", luxCeiling: 9000, ppfd: 300, daylight: true },
      {},
      "Neue Lichtzone: „Balkon“, Lux-Obergrenze 9.000 lx, PPFD 300 µmol/m²/s, Tageslicht reicht",
    ],
    ["apply_default_light_zones", {}, {}, "Standard-Lichtzonen"],
    ["apply_default_locations", {}, {}, "Neuer Standort: Zuhause, innen"],
    [
      "update_location",
      { id: "l1", lightZoneId: "z1" },
      { placeName: "Regal 2", lightZoneName: "Südfenster" },
      "Standort ändern: Regal 2, Lichtzone Südfenster",
    ],
    [
      "update_location",
      { id: "l1", name: "Bad", kind: "indoor", lightZoneId: null },
      { placeName: "Regal 2" },
      "Standort ändern: Regal 2, neuer Name „Bad“, innen, keine Lichtzone",
    ],
    [
      "update_location",
      { id: "l1", lightZoneId: "z9" },
      { placeName: null, lightZoneName: null },
      "Standort ändern: unbekannter Standort, unbekannte Lichtzone",
    ],
    [
      "update_light_zone",
      { id: "z1", name: "Süd", luxCeiling: 1 },
      { placeName: "Lampe 2" },
      "Lichtzone ändern: Zone 2, neuer Name „Süd“, Lux-Obergrenze 1 lx",
    ],
    [
      "update_light_zone",
      { id: "z1", ppfd: null, daylight: false },
      { placeName: null },
      "Lichtzone ändern: unbekannte Lichtzone, PPFD unbekannt, Tageslicht reicht nicht",
    ],
    [
      "update_light_zone",
      { id: "z1", name: "Süd", daylight: null },
      { placeName: "Süd" },
      "Lichtzone ändern: Süd",
    ],
  ])(
    "US-KI-15 KI-R3 a drafted %s with %o %o names the entry and every value it sets",
    async (type, content, named, title) => {
      fakeServer([row({ type, content, ...named })]);
      show();
      expect(await screen.findByRole("button", { name: labelled(title) })).toBeTruthy();
      const list = screen.getByRole("grid", { name: "KI-Entwürfe" });
      expect(plain(list.querySelector("strong")?.textContent ?? "")).toBe(title);
    },
  );

  it("US-QS-32 · SG-TYPE-08 a proposed species and a new plant name the species in italics", async () => {
    fakeServer([
      row({
        type: "species",
        content: { latinName: "Ficus lyrata", germanName: "Geigenfeige" },
      }),
      row({
        id: "d2",
        type: "create_specimen",
        speciesName: "Ficus carica",
        speciesLatinName: "Ficus carica",
        content: { speciesId: "s1" },
      }),
    ]);
    show();
    const list = await screen.findByRole("grid", { name: "KI-Entwürfe" });
    expect(list.textContent).toContain("Geigenfeige (Ficus lyrata)");
    expect([...list.querySelectorAll("strong i")].map((i) => i.textContent)).toEqual([
      "Ficus lyrata",
      "Ficus carica",
    ]);
  });

  it("US-KI-09 adopts and discards only open drafts, by the keeper's action", async () => {
    const calls = fakeServer([
      row(),
      row({ id: "d2", status: "adopted", content: { name: "Alt" } }),
    ]);
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole("button", { name: labelled("Wunsch: „Aloe vera“") }));
    await user.click(screen.getByRole("button", { name: named("Wunsch: „Aloe vera“ verwerfen") }));
    expect(calls).toEqual(["POST /ai/drafts/d1/adopt", "POST /ai/drafts/d1/discard"]);
    expect(screen.queryByRole("button", { name: labelled("Wunsch: „Alt“") })).toBeNull();
  });

  it("US-QS-32 · SG-STATE-03 a refused take-over is the error card with its mark and frees a held key", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (_url, init) =>
        (init?.method ?? "GET") === "GET"
          ? response(200, { drafts: [row()] })
          : response(409, { error: { code: "idempotency.key_conflict", text: "raw" } }),
      ),
    );
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole("button", { name: labelled("Wunsch: „Aloe vera“") }));
    const alert = await screen.findByRole("alert");
    expect(hasErrorMark(alert)).toBe(true);
    await user.click(within(alert).getByRole("button", { name: "Hinweis schließen" }));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("US-KI-09 issue 3208 a marker draft reads 'Kennzeichen' and names the plant and the new marker", async () => {
    fakeServer([
      row({
        type: "set_specimen_marker",
        plantName: "Aloe vera – rot",
        content: { specimenId: "s1", marker: "blau" },
      }),
    ]);
    show();
    const list = await screen.findByRole("grid", { name: "KI-Entwürfe" });
    expect(reads(list)).toContain("Kennzeichen: „blau“ für Aloe vera – rot");
    expect(list.textContent).not.toContain("Markierung");
    expect(
      screen.getByRole("button", { name: labelled("Kennzeichen: „blau“ für Aloe vera – rot") }),
    ).toBeTruthy();
  });

  it("US-KI-09 issue 3208 a draft that removes a marker says so; a plant without a name stays stated (P-08)", async () => {
    fakeServer([
      row({
        id: "r1",
        type: "set_specimen_marker",
        plantName: "Aloe vera – rot",
        content: { specimenId: "s1", marker: null },
      }),
      row({ id: "r2", type: "set_specimen_marker", plantName: null, content: { marker: "  " } }),
    ]);
    show();
    const list = await screen.findByRole("grid", { name: "KI-Entwürfe" });
    expect(reads(list)).toContain("Kennzeichen entfernen: Aloe vera – rot");
    expect(reads(list)).toContain("Kennzeichen entfernen: unbekannte Pflanze");
  });

  it("US-ENT-08 names a decision of Discover with the species and the answer", async () => {
    fakeServer([
      row({ type: "discover_decision", content: { species: "Ficus carica", decision: "yes" } }),
    ]);
    show();
    const list = await screen.findByRole("grid", { name: "KI-Entwürfe" });
    expect(reads(list)).toContain("Entscheidung bei Entdecken: „Ficus carica“ (Ja)");
  });
});

describe("US-QS-14 issue 1697 · the drafts show their shaped skeleton once", () => {
  it("US-QS-14 issue 1697 · a slow load shows one status with the loading text, and nothing before the delay", () =>
    expectOneLoadingStatus(
      <DraftsSkeleton label={table["drafts.loading"]} />,
      table["drafts.loading"],
    ));
});

describe("US-QS-32 · SG-BTN-01 the drafts: no outline button (FX-39 sweep 4)", () => {
  it("US-QS-32 · SG-BTN-01 'Verwerfen' is a plain button without a border, beside the filled 'Übernehmen'", async () => {
    fakeServer([row()]);
    show();
    const discard = await screen.findByRole("button", {
      name: named("Wunsch: „Aloe vera“ verwerfen"),
    });
    expect(isPlain(discard)).toBe(true);
    expect(hasOwnBorder(discard)).toBe(false);
    const adopt = screen.getByRole("button", { name: labelled("Wunsch: „Aloe vera“") });
    expect(isFilled(adopt)).toBe(true);
  });
});

describe("US-KI-14 US-KI-09 drafts of the care name every value they write (KI-R3)", () => {
  const PLANTS = { plantName: "Aloe – blau", plantNames: ["Aloe – blau", "Kaktus"] };
  const TWO = { specimenIds: ["1", "2"] };
  const plan = (content: object) =>
    row({
      type: "plan_treatment",
      ...PLANTS,
      content: { ...TWO, reason: "Wollläuse", date: "2026-11-05", ...content },
    });
  const correction = (over: object) =>
    row({
      type: "correct_measurement",
      plantName: "Aloe – blau",
      content: { specimenId: "1", measurementId: "m1", date: "2026-11-02", value: 12.5 },
      ...over,
    });
  const ticked = (treatment: object | null) =>
    row({
      type: "complete_treatment",
      plantName: treatment ? "Aloe – blau" : null,
      treatment,
      content: { id: "t1", timeZone: "Europe/Berlin", date: "2026-11-06" },
    });

  it.each([
    [
      "a course with the app's default interval",
      plan({ agent: 'Neem"öl', count: 5 }),
      "Behandlung planen: Aloe – blau und 1 weitere, „Wollläuse“, Mittel „Neem'öl“, ab 05.11.2026, Kur: 5 Termine alle 7 Tage",
    ],
    [
      "a course with the app's default count",
      plan({ intervalDays: 10 }),
      "Behandlung planen: Aloe – blau und 1 weitere, „Wollläuse“, ab 05.11.2026, Kur: 3 Termine alle 10 Tage",
    ],
    [
      "a single treatment",
      plan({ agent: null, count: null }),
      "Behandlung planen: Aloe – blau und 1 weitere, „Wollläuse“, ab 05.11.2026",
    ],
    [
      "a tick-off",
      ticked({ reason: "Pilz", agent: "Schwefel", dueAt: "2026-11-05", doneAt: null }),
      "Behandlung erledigt: Aloe – blau, „Pilz“, Mittel „Schwefel“, fällig am 05.11.2026, erledigt am 06.11.2026",
    ],
    [
      "a tick-off of a treatment that is done already: adopting keeps its day",
      ticked({ reason: "Pilz", agent: null, dueAt: "2026-11-05", doneAt: "2026-11-05" }),
      "Behandlung erledigt: Aloe – blau, „Pilz“, fällig am 05.11.2026, schon erledigt am 05.11.2026",
    ],
    [
      "a tick-off whose treatment is unknown",
      ticked(null),
      "Behandlung erledigt: unbekannte Pflanze, unbekannte Behandlung, erledigt am 06.11.2026",
    ],
    [
      "an open correction: what stands there and what adopting writes",
      correction({ measurement: { date: "2026-11-01", value: 12 } }),
      "Messung korrigieren: Aloe – blau, bisher 12 cm am 01.11.2026, neu 12,5 cm am 02.11.2026",
    ],
    [
      "a correction whose measurement is unknown",
      correction({ measurement: null }),
      "Messung korrigieren: Aloe – blau, unbekannte Messung, neu 12,5 cm am 02.11.2026",
    ],
    [
      "a move",
      row({
        type: "confirm_care_phase_move",
        ...PLANTS,
        targetNames: ["Flur", null],
        content: { ...TWO, date: "2026-11-05" },
      }),
      "Umstellung bestätigen: Aloe – blau und 1 weitere, 05.11.2026",
    ],
  ])("US-KI-09 %s", async (_what, draft, title) => {
    fakeServer([draft]);
    show();
    await waitFor(() =>
      expect(plain(screen.getByRole("button", { name: /übernehmen$/ }).ariaLabel ?? "")).toBe(
        `${title} übernehmen`,
      ),
    );
  });

  it("US-PHA-03 a move lists the target of each plant, a plan its plants; the button is described by them", async () => {
    fakeServer([
      row({
        type: "confirm_care_phase_move",
        ...PLANTS,
        targetNames: ["Flur", null],
        content: TWO,
      }),
      { ...plan({}), id: "d2" },
    ]);
    show();
    const [move, planned] = await screen.findAllByRole("button", { name: /übernehmen$/ });
    const described = (button: HTMLElement | undefined) =>
      plain(
        document.getElementById(button?.getAttribute("aria-describedby") ?? "")?.textContent ?? "",
      );
    expect(described(move)).toBe("Aloe – blau → FlurKaktus → unbekannter Standort");
    expect(described(planned)).toBe("Pflanzen: Aloe – blau, Kaktus");
  });

  it("US-WAC-08 P-08 a decided correction names only what it wrote", async () => {
    fakeServer([correction({ status: "adopted" })]);
    show();
    await waitFor(() =>
      expect(plain(document.body.textContent ?? "")).toContain(
        "Messung korrigieren: Aloe – blau, neu 12,5 cm am 02.11.2026",
      ),
    );
  });

  const photo = (over: object = {}) =>
    row({
      type: "attach_measurement_photo",
      plantName: "Aloe – blau",
      content: { specimenId: "1", date: "2026-11-05", photo: "draft-x.webp" },
      ...over,
    });

  it("US-KI-14 KI-R3 an open photo draft shows its picture, a decided one asks for none", async () => {
    vi.stubGlobal(
      "URL",
      Object.assign(URL, { createObjectURL: () => "blob:p", revokeObjectURL() {} }),
    );
    const calls = fakeServer([photo(), photo({ id: "d2", status: "adopted" })], new Blob(["x"]));
    show();
    const picture = await screen.findByRole("img", { name: "Foto, das zur Messung kommt" });
    expect(picture.getAttribute("src")).toBe("blob:p");
    expect(screen.getAllByText(named("Foto zur Messung: Aloe – blau, 05.11.2026"))).toHaveLength(2);
    expect(calls).toEqual(["GET /ai/drafts/d1/photo"]);
  });

  it("P-10 US-KI-14 a picture that does not load says so", async () => {
    fakeServer([photo({ id: "d9" })]);
    show();
    expect(await screen.findByText("Das Foto lässt sich gerade nicht laden.")).toBeTruthy();
  });
});
