// @vitest-environment jsdom
import { cleanup, render as rtl, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString as render } from "react-dom/server";
import type { SpecimenCard } from "@pflanzendex/core";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PlantLocation } from "../../plants-screen/plant-layers/plant-layer/plant-location/plant-location";
import { PlantOverview } from "../../plants-screen/plant-layers/plant-layer/plant-overview/plant-overview";
import { loadAllCardsOf, loadCard, loadCardPage, loadCardSummary } from "./cards-api";
import { answerCardRead } from "../tests/cards-fake";
import { delayLoads } from "@/shared/ui/skeleton.loading-contract";
import { factRows } from "@/shared/testing/fact-rows";
import { plain } from "@/shared/testing/plain-text";
import { Measurement, Treatment } from "./specimen-card/specimen-card";

// React separates adjacent text parts with comments in server rendering; for text checks we remove them.
const renderToString = (e: Parameters<typeof render>[0]) => render(e).replaceAll("<!-- -->", "");
const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

const card = (extra: Partial<SpecimenCard> = {}): SpecimenCard => ({
  id: "e1",
  name: "Bogenhanf",
  speciesId: "a1",
  marker: null,
  speciesName: "Bogenhanf",
  status: "plant",
  location: "Regal Süd",
  lightZone: "Zone 3",
  lightZoneSource: "location",
  lightNeedUnknown: false,
  caughtAt: "2026-09-01",
  photo: null,
  lastMeasurement: null,
  treatment: null,
  provenance: null,
  moreTreatments: 0,
  ...extra,
});
const ACCESS = { api: "http://api", token: async () => "tok" };
/** The facts of a card as the plant layer shows them: the tabs "Überblick" and "Standort" (US-QS-23). */
function CardList({ cards }: { cards: SpecimenCard[] }) {
  return (
    <MemoryRouter>
      <ul>
        {cards.map((c) => (
          <li key={c.id}>
            <PlantOverview card={c} access={ACCESS} onTreat={() => undefined} />
            <PlantLocation card={c} />
          </li>
        ))}
      </ul>
    </MemoryRouter>
  );
}
const html = (cards: SpecimenCard[]) => renderToString(<CardList cards={cards} />);
/** The label and value rows of one card, as the group of "Überblick" shows them. */
const rows = (extra: Partial<SpecimenCard> = {}) => {
  const view = rtl(<CardList cards={[card(extra)]} />);
  const found = factRows(view.container);
  view.unmount();
  return found;
};
const labels = (extra: Partial<SpecimenCard> = {}) => rows(extra).map(([label]) => label);

// The card reads answered from `cards` as the API answers them (pages, summary, one card), the calls kept for the checks.
const fakeCardsFetch = (cards: SpecimenCard[]) =>
  vi.fn<typeof fetch>(
    async (url) => answerCardRead(new URL(String(url)), cards) ?? response(404, {}),
  );

describe("US-BES-06 client of the cards API", () => {
  it("FR-BES-23 a page of cards loads with the bearer token, the time zone of the device and the filter", async () => {
    const fetchFn = fakeCardsFetch([card()]);
    const r = await loadCardPage(
      "http://api",
      "tok",
      { location: "Regal Süd", limit: 50 },
      fetchFn,
    );
    expect(r).toMatchObject({ ok: true, value: { cards: [{ id: "e1" }], total: 1, next: null } });
    const [url, init] = fetchFn.mock.calls[0] ?? [];
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const sent = new URL(String(url));
    expect(sent.origin + sent.pathname).toBe("http://api/specimens/cards");
    expect(sent.searchParams.get("timeZone")).toBe(timeZone);
    expect(sent.searchParams.get("limit")).toBe("50");
    expect(sent.searchParams.get("location")).toBe("Regal Süd");
    expect((init?.headers as Record<string, string>)["Authorization"]).toBe("Bearer tok");
  });

  it("FR-BES-23 the cursor of a page is the after of the next one: every card once, in order", async () => {
    const cards = ["Pflanze 0", "Pflanze 1", "Pflanze 2"].map((name, i) =>
      card({ id: `e${i}`, name }),
    );
    const fetchFn = fakeCardsFetch(cards);
    const first = await loadCardPage("http://api", "tok", { limit: 2 }, fetchFn);
    expect(first).toMatchObject({ ok: true, value: { total: 3 } });
    const next = first.ok ? first.value.next : null;
    expect(next).toEqual(expect.any(String));
    const second = await loadCardPage(
      "http://api",
      "tok",
      { limit: 2, after: next ?? "" },
      fetchFn,
    );
    expect(second).toMatchObject({ ok: true, value: { cards: [{ id: "e2" }], next: null } });
  });

  it("US-BES-06 · FR-BES-23 the summary and one card come from their own endpoints; an unknown card is an error", async () => {
    const fetchFn = fakeCardsFetch([card({ id: "e1" })]);
    expect(await loadCardSummary("http://api", "tok", fetchFn)).toMatchObject({
      ok: true,
      value: { total: 1, unplaced: 0, groups: [{ locationId: "Regal Süd", count: 1 }] },
    });
    expect(await loadCard("http://api", "tok", "e1", fetchFn)).toMatchObject({
      ok: true,
      value: { id: "e1" },
    });
    expect(await loadCard("http://api", "tok", "gone", fetchFn)).toMatchObject({
      ok: false,
      error: { code: "specimen.not_found" },
    });
  });

  it("US-QS-19 the card of the address is read by its encoded id: a plant id with a slash or a question mark stays one path segment", async () => {
    const fetchFn = vi.fn<typeof fetch>(
      async () => new Response(JSON.stringify(card({ id: "x" })), { status: 200 }),
    );
    await loadCard("http://api", "tok", "a/b?c", fetchFn);
    expect(String(fetchFn.mock.calls[0]?.[0])).toMatch(/\/specimens\/a%2Fb%3Fc\/card\?/);
  });

  it("FR-BES-23 every active plant of a species is read to the end, not only its first page (the marker rule needs all)", async () => {
    const cards = Array.from({ length: 205 }, (_, i) =>
      card({ id: `e${i}`, name: `Shop ${String(i).padStart(3, "0")}` }),
    );
    const fetchFn = fakeCardsFetch(cards);
    const all = await loadAllCardsOf("http://api", "tok", "a1", fetchFn);
    expect(all).toMatchObject({ ok: true });
    expect(all.ok && all.value).toHaveLength(205);
    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(new URL(String(fetchFn.mock.calls[0]?.[0])).searchParams.get("species")).toBe("a1");
  });

  it("a server error stays an error with code, no empty list (P-10)", async () => {
    const error = { code: "input.invalid", text: "Ungültig." };
    const fetchFn = vi.fn<typeof fetch>(async () => response(400, { error }));
    expect(await loadCardPage("http://api", "tok", {}, fetchFn)).toMatchObject({
      ok: false,
      error: { code: "input.invalid" },
    });
  });
});

describe("US-SOZ-13 card: from whom a specimen was received", () => {
  it("shows from whom and when for a received specimen", () => {
    const found = rows({ provenance: { from: "Ben", date: "2026-10-10T10:00:00.000Z" } });
    expect(found).toContainEqual(["Erhalten von", "Ben am 10.10.2026"]);
  });

  it("a giver without a display name is called 'einem Freund', nothing is made up (P-08)", () => {
    const found = rows({ provenance: { from: null, date: "2026-10-10T10:00:00.000Z" } });
    expect(found).toContainEqual(["Erhalten von", "einem Freund am 10.10.2026"]);
  });

  it("an own specimen has no such row", () => {
    expect(labels()).not.toContain("Erhalten von");
  });
});

describe("US-BES-06 Karte: Inhalt", () => {
  it("US-QS-32 · #1967 F-0196 · Q14 a plant under the name of its species has no row 'Art'", () => {
    expect(labels()).not.toContain("Art");
    expect(rows()).toContainEqual(["Status", "Pflanze"]);
  });

  it("shows name, species, light zone, status and location", () => {
    const extra = { name: "Fensterblatt", speciesName: "Bogenhanf" };
    expect(rows(extra)).toContainEqual(["Art", "Bogenhanf"]);
    expect(rows(extra)).toContainEqual(["Status", "Pflanze"]);
    const h = html([card(extra)]);
    expect(h).toContain("Lichtzone: Zone 3 (vom Standort)");
    expect(h).toContain("Standort: Regal Süd");
  });

  it('missing values are called "unknown", nothing is invented (P-08)', () => {
    const extra = { speciesName: null, location: null, lightZone: null, lightZoneSource: null };
    expect(rows(extra)).toContainEqual(["Art", "unbekannt"]);
    const h = html([card(extra)]);
    expect(h).toContain("Lichtzone: unbekannt");
    expect(h).toContain("Standort: unbekannt");
  });

  it.each([
    ["species", "Lichtzone: Zone 3 (aus dem Lichtbedarf der Art)"],
    ["profile", "Lichtzone: Zone 3 (aus deinem Pflegeprofil)"],
    ["cutting", "Lichtzone: Zone 3 (Stecklingslicht)"],
  ] as const)("US-BES-06 · #592 says where the zone comes from (%s)", (source, text) => {
    expect(html([card({ lightZone: "Zone 3", lightZoneSource: source })])).toContain(text);
  });

  it("shows the levels of the status in words", () => {
    expect(rows({ status: "cutting" })).toContainEqual(["Status", "Steckling"]);
    expect(rows({ status: "archived" })).toContainEqual(["Status", "Archiviert"]);
  });

  it("without a photo a placeholder with text is shown, not just an image", () => {
    const h = html([card()]);
    expect(h).toContain("Noch kein Foto");
    expect(h).not.toContain("<img");
  });
});

describe("US-WAC-05 the latest photo on the card is private (P-05)", () => {
  const withPhoto = card({
    photo: { url: "/specimens/e1/measurements/m1/photo", date: "2026-09-28" },
  });
  const show = () => rtl(<CardList cards={[withPhoto]} />);
  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => "blob:card");
    URL.revokeObjectURL = vi.fn();
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("US-QS-32 · SG-PHOTO-05 fetches the photo with the token and shows it as a button that opens it in the viewer of the app, with description and date", async () => {
    const fetchFn = vi.fn<typeof fetch>(
      async () => new Response(new Uint8Array([1]), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchFn);
    show();
    const img = await screen.findByRole("img", { name: "Foto von Bogenhanf vom 28.09.2026" });
    expect(img.getAttribute("src")).toBe("blob:card");
    // No link that opens a new tab: the photo is a button with the viewer behind it (F-0045).
    expect(img.closest("a")).toBeNull();
    expect(document.querySelector("a[target='_blank']")).toBeNull();
    const open = await screen.findByRole("button", { name: "Foto von Bogenhanf groß öffnen" });
    expect(img.closest("button")).toBe(open);
    const [url, init] = fetchFn.mock.calls[0] ?? [];
    expect(String(url)).toBe("http://api/specimens/e1/measurements/m1/photo");
    expect((init?.headers as Record<string, string>)["Authorization"]).toBe("Bearer tok");
    // The tap opens the viewer, in the app, with the same photo and its description.
    await userEvent.click(open);
    const viewer = await screen.findByRole("dialog", { name: "Foto von Bogenhanf vom 28.09.2026" });
    expect(viewer.querySelector("img")?.getAttribute("src")).toBe("blob:card");
    await userEvent.click(within(viewer).getByRole("button", { name: "Foto schließen" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(open);
  });

  it("says that it is loading, and why when the photo is gone (German text of the code)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () =>
        response(404, { error: { code: "measurement.photo_not_found", text: "raw" } }),
      ),
    );
    delayLoads();
    show();
    expect(await screen.findByText("Lädt …")).toBeTruthy();
    expect(await screen.findByText("Zu dieser Messung gibt es kein Foto.")).toBeTruthy();
  });
});

describe("US-BES-06 Karte: letzte Messung", () => {
  // The keeper's today is fixed, so "vor N Tagen" and "am TT.MM.JJJJ" are known (US-QS-32).
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-15T12:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("US-QS-32 within 7 days the last measurement reads 'Gesund vor 6 Tagen'", () => {
    vi.setSystemTime(new Date("2026-10-07T12:00:00Z"));
    const h = html([
      card({
        lastMeasurement: { date: "2026-10-01", value: 12.5, quality: "healthy", note: null },
      }),
    ]);
    expect(h).toContain(">Gesund</strong> vor 6\u00a0Tagen");
    expect(h).not.toContain("am 01.10.2026");
  });

  it("US-QS-32 beyond 7 days the last measurement keeps 'am TT.MM.JJJJ'", () => {
    const h = html([
      card({
        lastMeasurement: { date: "2026-10-01", value: 12.5, quality: "healthy", note: null },
      }),
    ]);
    expect(h).toContain(">Gesund</strong> am 01.10.2026");
  });
  it('without measurement: "noch keine Messung"', () => {
    expect(html([card()])).toContain("noch keine Messung");
  });

  it("shows value, quality and date of the last measurement; the value has the unit cm (US-WAC-01)", () => {
    const h = html([
      card({
        lastMeasurement: { date: "2026-10-01", value: 12.5, quality: "healthy", note: null },
      }),
    ]);
    expect(h).toContain("Letzte Messung: ");
    expect(h).toContain("12,5\u00a0cm");
    expect(h).toContain(">Gesund</strong> am 01.10.2026");
    expect(h).not.toContain("noch keine Messung");
  });

  it("a whole value is shown without a decimal place", () => {
    const h = html([
      card({ lastMeasurement: { date: "2026-10-01", value: 14, quality: "healthy", note: null } }),
    ]);
    expect(h).toContain("14\u00a0cm");
  });

  it("etiolated/thin is never a success: warning class, no success word, hint to the success criteria", () => {
    const h = html([
      card({
        lastMeasurement: { date: "2026-10-01", value: 12.5, quality: "etiolated", note: null },
      }),
    ]);
    expect(h).toContain("Letzte Messung: ");
    expect(h).toContain(">Vergeilt/dünn</strong> am 01.10.2026");
    expect(h).toContain("kein Erfolgssignal");
    expect(h).toContain('data-quality="etiolated"');
    expect(h).not.toContain('data-quality="healthy"');
  });

  it("US-WAC-04 a conspicuous last measurement is marked by its word and says that growth does not count", () => {
    const last = { date: "2026-10-01", value: 12.5, quality: "conspicuous", note: null } as const;
    const h = html([card({ lastMeasurement: last })]);
    expect(h).toContain(">Auffällig</strong> am 01.10.2026");
    expect(h).toContain("Auffällig: Wachstum zählt gerade nicht als Erfolg.");
    expect(h).not.toContain("Vergeilt");
  });

  it("the note is collapsible (closed at first) and missing when there is none", () => {
    const using = html([
      card({
        lastMeasurement: {
          date: "2026-10-01",
          value: 12.5,
          quality: "healthy",
          note: "Neues Blatt.",
        },
      }),
    ]);
    expect(using).toMatch(/<details(?![^>]*\sopen)[^>]*>\s*<summary[^>]*>Notiz/);
    expect(using).toContain("Neues Blatt.");
    const without = html([
      card({
        lastMeasurement: { date: "2026-10-01", value: 12.5, quality: "healthy", note: null },
      }),
    ]);
    expect(without).not.toContain("<details");
  });
});

describe("US-BES-06 Karte: offene Behandlung", () => {
  const treatment = (text: string, kind: "overdue" | "today" | "soon", days: number) => ({
    reason: "Neem spritzen",
    dueDate: { kind, days, text },
  });

  it('US-QS-23 · #2200 without open treatment the row "Behandlung" says "keine offene"', () => {
    expect(rows()).toContainEqual(["Behandlung", "keine offene"]);
  });

  it("shows reason and due date, overdue items are highlighted", () => {
    const h = html([card({ treatment: treatment("überfällig seit 3 Tg.", "overdue", 3) })]);
    expect(h).toContain("Neem spritzen");
    expect(h).toContain("3\u00a0Tage überfällig");
    expect(h).toContain('data-due="overdue"');
    const today = html([card({ treatment: treatment("heute fällig", "today", 0) })]);
    expect(today).toContain("heute fällig");
    const soon = html([card({ treatment: treatment("in 2 Tg.", "soon", 2) })]);
    expect(soon).toContain("in 2 Tg.");
    expect(soon).not.toContain('data-due="overdue"');
  });

  it('with several "+N weitere" is shown, with one it is not', () => {
    const b = treatment("in 2 Tg.", "soon", 2);
    expect(html([card({ treatment: b, moreTreatments: 2 })])).toContain("+2\u00a0weitere");
    expect(html([card({ treatment: b })])).not.toContain("more");
  });
});

describe("US-QS-23 · #2200 the measurement and the treatment join no facts with ' · '", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-15T12:00:00Z"));
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });
  const measured = (quality: "healthy" | "etiolated" | "conspicuous") =>
    card({ lastMeasurement: { date: "2026-10-01", value: 12.5, quality, note: null } });
  const due = {
    reason: "Neem spritzen",
    dueDate: { kind: "soon" as const, days: 2, text: "in 2 Tg." },
  };
  const lines = (container: HTMLElement) =>
    Array.from(container.querySelectorAll("p"), (p) => plain(p.textContent));

  it.each([
    ["healthy", "Gesund am 01.10.2026"],
    ["etiolated", "Vergeilt/dünn am 01.10.2026"],
    ["conspicuous", "Auffällig am 01.10.2026"],
  ] as const)(
    "US-QS-23 · #2200 the last measurement is two lines: the value, then the quality (%s) and the date",
    (quality, second) => {
      const { container } = rtl(<Measurement card={measured(quality)} />);
      expect(lines(container).slice(0, 2)).toEqual(["Letzte Messung: 12,5 cm", second]);
      // The marked word stays one element (DS-38).
      expect(container.querySelector(`strong[data-quality='${quality}']`)).toBeTruthy();
      expect(container.textContent).not.toContain("·");
    },
  );

  it("US-QS-23 · #2200 the open treatment is its reason and its due state, and '+N weitere' as a third part", () => {
    const one = rtl(<Treatment card={card({ treatment: due })} />);
    expect(plain(one.container.textContent)).toBe("Neem spritzen in 2 Tg.");
    one.unmount();
    const more = rtl(<Treatment card={card({ treatment: due, moreTreatments: 2 })} />);
    expect(plain(more.container.textContent)).toBe("Neem spritzen in 2 Tg. +2 weitere");
    expect(more.container.querySelector("[data-due='soon']")?.textContent).toBe("in 2 Tg.");
  });
});
