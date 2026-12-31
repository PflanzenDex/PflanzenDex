// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, type InitialEntry } from "react-router";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { delayLoads } from "@/shared/ui/skeleton.loading-contract";
import {
  Address,
  NOW,
  address,
  decidedEntry,
  decidedList,
  entry,
  list,
  response,
  server,
  token,
} from "../review.test-helpers";
import { ReviewPage } from "./review-page";
import { swipeSideways } from "@/shared/patterns/elements/side-swipe/side-swipe.test-helpers";

/** The list at `/review`, with a Konto page behind its chevron and a case page behind its rows. */
const show = (at: InitialEntry = "/review") =>
  render(
    <MemoryRouter initialEntries={[at]}>
      <Routes>
        <Route
          path="/review"
          element={<ReviewPage api="http://api" token={token} now={() => NOW} />}
        />
        <Route path="/review/:caseId" element={<p>Der Fall</p>} />
        <Route path="/account" element={<p>Konto</p>} />
      </Routes>
      <Address />
    </MemoryRouter>,
  );

const rowNames = (label: string) =>
  within(screen.getByRole("grid", { name: label }))
    .getAllByRole("link")
    .map((a) => a.textContent ?? "");

beforeAll(() => {
  Element.prototype.setPointerCapture ??= () => undefined;
  Element.prototype.releasePointerCapture ??= () => undefined;
});
beforeEach(() => setViewportWidth(360));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-BES-10 the list shows the open cases", () => {
  it("US-BES-10 the list shows only open proposals by default, with their number and age", async () => {
    server(
      list([
        entry({ aiCreated: true }),
        entry({}, "curated", "b1", { latinName: "Haworthia fasciata" }),
      ]),
    );
    show();
    expect(await screen.findByText(/1 offener Vorschlag, der älteste vor 3 Tagen/)).toBeTruthy();
    expect(screen.getByRole("link", { name: /Echeveria elegans/ })).toBeTruthy();
    expect(screen.queryByText("Haworthia fasciata")).toBeNull();
  });

  it("US-BES-10 a row names the kind, the age and what needs attention, and opens the page of its case", async () => {
    server(
      list([
        entry({
          aiCreated: true,
          issues: [{ field: "growthMeasure", reason: "missing" }],
          nearSpelling: [{ id: "t1", latinName: "Echeveria elegance", distance: 2 }],
        }),
      ]),
    );
    const user = userEvent.setup();
    show();
    const row = await screen.findByRole("link", { name: /Echeveria elegans/ });
    for (const part of [
      "Nutzervorschlag",
      "vor 3 Tagen",
      "KI-erstellt",
      "Angaben fehlen",
      "Ähnliche Schreibweise",
    ])
      expect(within(row).getByText(part, { exact: false }), part).toBeTruthy();
    expect(row.getAttribute("href")).toBe("/review/c1");
    await user.click(row);
    expect(await screen.findByText("Der Fall")).toBeTruthy();
    expect(address()).toBe("/review/c1");
  });

  it("US-BES-10 the empty state appears only when nothing is open; approved batches are one choice away", async () => {
    server(list([entry({}, "curated", "b1", { latinName: "Haworthia fasciata" })], 0));
    const user = userEvent.setup();
    show();
    expect(await screen.findByText("Keine offenen Vorschläge")).toBeTruthy();
    expect(screen.getByText("Es ist nichts zu prüfen.")).toBeTruthy();
    expect(screen.queryByText("Haworthia fasciata")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Entschieden" }));
    expect(address()).toContain("show=decided");
    expect(await screen.findByRole("link", { name: /Haworthia fasciata/ })).toBeTruthy();
    expect(screen.queryByText("Keine offenen Vorschläge")).toBeNull();
  });

  it("US-BES-10 · DS-48 the empty state offers to reload the list (P-09)", async () => {
    const { fetchFn } = server(list([], 0));
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole("button", { name: "Liste neu laden" }));
    await vi.waitFor(() => expect(fetchFn.mock.calls.length).toBeGreaterThan(1));
  });

  it("US-BES-10 · DS-48 the loading state is one skeleton status", async () => {
    server(list([entry()]));
    delayLoads();
    show();
    expect(await screen.findAllByRole("status")).toHaveLength(1);
    await screen.findByRole("link", { name: /Echeveria elegans/ });
  });

  it("US-BES-10 a plant keeper gets the server's refusal with a reload option", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        response(403, { error: { code: "access.denied", text: "Darauf hast du keinen Zugriff." } }),
      ),
    );
    show();
    expect(await screen.findByText(/keinen Zugriff/)).toBeTruthy();
  });

  it("US-BES-10 approved Latin names held twice are named read-only on both choices, with the reason (P-09, P-10)", async () => {
    const twice = [
      {
        latinName: "Aloe vera",
        species: [
          { id: "a1", latinName: "Aloe vera" },
          { id: "a2", latinName: "Aloe vera" },
        ],
      },
    ];
    server(list([entry({}, "proposal", "c1")], 1, twice));
    const user = userEvent.setup();
    show();
    expect(
      await screen.findByText(/lateinischer Name ist bei mehreren freigegebenen Arten/),
    ).toBeTruthy();
    expect(screen.getByText(/Diese Arten lassen sich noch nicht zusammenführen/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /zusammenführen/ })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Entschieden" }));
    expect(
      await screen.findByText(/lateinischer Name ist bei mehreren freigegebenen Arten/),
    ).toBeTruthy();
  });
});

describe("US-BES-10 Entschieden holds every decided case", () => {
  const decided = decidedList([
    decidedEntry({
      id: "d3",
      decision: "merged",
      decidedAt: "2026-10-09T10:00:00Z",
      latinName: "Aloe verra",
      mergedInto: "Aloe vera",
    }),
    decidedEntry({
      id: "d2",
      decision: "rejected",
      decidedAt: "2026-10-05T10:00:00Z",
      latinName: "Aloe vera",
      reason: "Quelle fehlt",
    }),
    decidedEntry({ id: "d1", decidedAt: "2026-10-01T10:00:00Z", latinName: "Aloe vera" }),
  ]);
  const batch = entry({}, "curated", "b1", { latinName: "Haworthia fasciata" });

  it("US-BES-10 every decision stands in one list, newest first, with the decision and its day; a batch stands among them", async () => {
    server(list([batch]), undefined, decided);
    show("/review?show=decided");
    await screen.findByRole("grid", { name: "Entschiedene Vorschläge" });
    const rows = rowNames("Entschiedene Vorschläge");
    expect(rows).toHaveLength(4);
    expect(rows[0]).toContain("Aloe verra");
    expect(rows[0]).toContain("Zusammengeführt mit Aloe vera");
    expect(rows[0]).toContain("09.10.2026");
    // The batch is approved when it is created (2026-10-07), between the merge and the rejection.
    expect(rows[1]).toContain("Haworthia fasciata");
    expect(rows[1]).toContain("Freigegeben");
    expect(rows[1]).toContain("Betreiber-Charge");
    expect(rows[1]).toContain("angelegt am 07.10.2026");
    expect(rows[2]).toContain("Zurückgewiesen");
    expect(rows[2]).toContain("05.10.2026");
    expect(rows[3]).toContain("Freigegeben");
    expect(rows[3]).toContain("01.10.2026");
  });

  it("US-BES-10 two rows of the same name differ by decision and day, and each opens its own case", async () => {
    server(list([], 0), undefined, decided);
    show("/review?show=decided");
    const links = await screen.findAllByRole("link", { name: /^Aloe vera/ });
    expect(links.map((a) => a.getAttribute("href"))).toEqual(["/review/d2", "/review/d1"]);
    expect(links[0]?.textContent).not.toEqual(links[1]?.textContent);
  });

  it("US-BES-10 the earlier address ?show=approved leads to the same list", async () => {
    server(list([], 0), undefined, decided);
    show("/review?show=approved");
    expect(await screen.findByRole("grid", { name: "Entschiedene Vorschläge" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Entschieden" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
  });

  it("US-BES-10 an empty Entschieden names what it would hold and offers the open list (P-09)", async () => {
    server(list([], 0));
    const user = userEvent.setup();
    show("/review?show=decided");
    expect(await screen.findByText("Noch nichts entschieden")).toBeTruthy();
    expect(screen.getByText(/freigegebene, zurückgewiesene und zusammengeführte/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Offene Vorschläge ansehen" }));
    expect(address()).not.toContain("show=");
  });

  it("US-BES-10 a list cut at the server's limit says so (P-10)", async () => {
    server(list([], 0), undefined, decidedList([decidedEntry()], true));
    show("/review?show=decided");
    expect(await screen.findByText(/zeigt die letzten 1 Entscheidungen/)).toBeTruthy();
  });

  it("US-BES-10 · DS-48 the loading state of Entschieden is one skeleton status", async () => {
    server(list([], 0), undefined, decided);
    delayLoads();
    show("/review?show=decided");
    expect(await screen.findAllByRole("status")).toHaveLength(1);
    await screen.findByRole("grid", { name: "Entschiedene Vorschläge" });
  });

  it("US-BES-10 a keeper's rejected case shows its Latin name only when the server sends it, else 'Name unbekannt' (P-08)", async () => {
    server(
      list([], 0),
      undefined,
      decidedList([decidedEntry({ decision: "rejected", latinName: null, reason: "Zu ungenau" })]),
    );
    show("/review?show=decided");
    expect(await screen.findByText("Name unbekannt")).toBeTruthy();
  });
});

describe("US-QS-15 the list is a page of the app", () => {
  it("US-QS-14 the h1 Prüfliste is not inside a bordered card, and it is the only h1", async () => {
    server(list([entry({})]));
    show();
    const title = screen.getByRole("heading", { level: 1, name: "Prüfliste" });
    expect(title.closest(".bg-card")).toBeNull();
    await screen.findByRole("link", { name: /Echeveria elegans/ });
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });

  it("US-ACC-05 the chevron of the Prüfliste is named after Konto and leads there (issue 2798)", async () => {
    server(list([entry()]));
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole("button", { name: "Zurück zu Konto" }));
    expect(await screen.findByText("Konto")).toBeTruthy();
    expect(address()).toBe("/account");
  });

  it("US-QS-32 · SG-LIST-02 the list flows in the page, with no pages and no position in the address", async () => {
    setViewportWidth(1024);
    const many = Array.from({ length: 10 }, (_, i) =>
      entry({}, "proposal", `c${i + 1}`, { latinName: `Species ${i + 1}` }),
    );
    server(list(many, 10));
    show();
    const rows = await screen.findByRole("grid", { name: "Offene Vorschläge" });
    expect(rows.closest("[data-scroll-region]")).toBeNull();
    expect(screen.queryByText(/^Seite \d+ von \d+$/)).toBeNull();
    expect(address()).not.toContain("from=");
  });

  it("US-QS-15 a changed choice starts the list at the first entry", async () => {
    server(list([entry()]));
    const user = userEvent.setup();
    show("/review?from=4");
    await user.click(await screen.findByRole("button", { name: "Entschieden" }));
    expect(address()).not.toContain("from=");
  });

  it("US-QS-34 · SG-TOUCH-07 a sideways swipe below the choice opens Entschieden and keeps the focus on its control, as a tap does", async () => {
    server(list([entry()]));
    show();
    swipeSideways(await screen.findByRole("link", { name: /Echeveria elegans/ }));
    const decided = screen.getByRole("button", { name: "Entschieden" });
    expect(decided.getAttribute("aria-pressed")).toBe("true");
    expect(document.activeElement).toBe(decided);
    expect(screen.getByTestId("address").getAttribute("data-keep-focus")).toBe("true");
  });

  it("US-QS-08 the choice Offen or Entschieden keeps the focus on its control (issue 1315)", async () => {
    server(list([entry()]));
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole("button", { name: "Entschieden" }));
    expect(screen.getByTestId("address").getAttribute("data-keep-focus")).toBe("true");
  });
});

describe("US-BES-10 the list says what a decision did (P-10)", () => {
  const notice = "Vorschlag freigegeben. Die Art ist jetzt für alle sichtbar.";

  it("US-BES-10 the words a case page left stand above the list, and a reload does not show them again", async () => {
    server(list([], 0));
    show({ pathname: "/review", state: { notice } });
    expect(await screen.findByText(notice)).toBeTruthy();
    // The history entry holds no notice any more; the words stay while the list is open.
    await vi.waitFor(() => expect(screen.getByTestId("address").textContent).toBe("/review"));
    expect(screen.getByText(notice)).toBeTruthy();
  });

  it("US-BES-10 a list opened without a decision shows no notice", async () => {
    server(list([], 0));
    show();
    await screen.findByText("Keine offenen Vorschläge");
    expect(screen.queryByText(/Vorschlag freigegeben/)).toBeNull();
  });
});
