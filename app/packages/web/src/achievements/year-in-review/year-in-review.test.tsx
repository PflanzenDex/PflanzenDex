// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "../../shared/data";
import { YearInReviewPage } from "./year-in-review";
import { hasOwnBorder, isPlain } from "@/shared/ui/button.roles";

const onTitle = vi.fn<(title: string | undefined) => void>();
/** The title the page hands to its heading (US-ACH-07): the year it shows. */
const title = () => onTitle.mock.lastCall?.[0];
const titled = (year: number) => `Jahresrückblick ${year}`;

afterEach(() => {
  cleanup();
  onTitle.mockClear();
  vi.unstubAllGlobals();
});
const token = async () => "tok";
const thisYear = new Date().getFullYear();
const answer = (over: object = {}) => ({
  calmMode: false,
  year: thisYear,
  hasData: true,
  counts: {
    speciesCaught: 3,
    cuttingsRooted: 2,
    treatmentsCompleted: 1,
    measurements: 14,
    handovers: 1,
    achievementsEarned: 4,
  },
  growth: {
    specimenId: "a",
    name: "Alma",
    from: `${thisYear}-01-10`,
    until: `${thisYear}-09-10`,
    growth: 8,
    ratePerYear: 9.6,
  },
  photos: null,
  ...over,
});

/** The page "Jahresrückblick" (`/account/achievements/year`): the year loads while the page is open. */
function show(body: unknown, status = 200) {
  const fetchFn = vi.fn<typeof fetch>(async (url) => {
    expect(new URL(String(url)).pathname).toBe("/achievements/year");
    return new Response(JSON.stringify(body), { status });
  });
  vi.stubGlobal("fetch", fetchFn);
  render(
    <QueryClientProvider client={createQueryClient()}>
      <MemoryRouter initialEntries={["/account/achievements/year"]}>
        <YearInReviewPage api="http://api" token={token} onTitle={onTitle} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return fetchFn;
}

describe("US-ACH-07 year in review", () => {
  it("US-ACH-07 · US-QS-17 shows one row per counted fact with the number, no rating; the page is titled with the year", async () => {
    show(answer());
    // The pager stands once the year is there; the loading picture carries the same titles.
    await screen.findByRole("button", { name: "Vorjahr" });
    expect(title()).toBe(titled(thisYear));
    const rows = screen.getByText("Arten gefangen").closest("ul");
    expect(
      within(rows as HTMLElement)
        .getAllByRole("listitem")
        .map((r) => r.textContent),
    ).toEqual(expect.arrayContaining(["Arten gefangen 3", "Messungen erfasst 14"]));
    expect(within(rows as HTMLElement).getByText("Größtes gesundes Wachstum")).toBeTruthy();
    expect(
      within(rows as HTMLElement).getByText(`„Alma“, 10.01.${thisYear} bis 10.09.${thisYear}`),
    ).toBeTruthy();
    expect(screen.queryByText(/%|besser|Platz|Rang/)).toBeNull();
  });

  it("US-ACH-07 · issue 2020 · no row of the year contains a bracket, and the page has no inner heading under its name", async () => {
    show(answer());
    await screen.findByRole("button", { name: "Vorjahr" });
    for (const row of screen.getAllByRole("listitem")) {
      expect(row.textContent).not.toMatch(/[()[\]]/);
    }
    // The name with its year is the heading of the page (the frame of "Konto"), so nothing in the body repeats it.
    expect(screen.queryByRole("heading")).toBeNull();
    expect(screen.queryByText(String(thisYear))).toBeNull();
    expect(title()).toBe(titled(thisYear));
  });

  it('US-ACH-07 · issue 2020 · the counting rules stand once behind "So wird gezählt"', async () => {
    show(answer());
    await screen.findByRole("button", { name: "Vorjahr" });
    const summary = screen.getByText("So wird gezählt");
    const details = summary.closest("details") as HTMLDetailsElement;
    expect(details.open).toBe(false);
    const rules = within(details).getAllByRole("listitem", { hidden: true });
    expect(rules.map((r) => r.textContent)).toEqual([
      "Arten gefangen: Fangdatum im Jahr",
      "Stecklinge bewurzelt: Eintopfdatum des Stecklings im Jahr",
      "Behandlungen abgeschlossen: letzter erledigter Termin im Jahr",
      "Messungen erfasst: Messdatum im Jahr",
      "Übergaben: von beiden bestätigt im Jahr",
      "Erfolge erreicht: Datum des Ereignisses im Jahr",
      "Größtes gesundes Wachstum: eigene Messungen mit Qualität „gesund“",
    ]);
    expect(screen.getAllByText(/Fangdatum im Jahr/)).toHaveLength(1);
  });

  it("US-ACH-07 unknown growth says unknown and what is needed (P-08)", async () => {
    show(answer({ growth: null }));
    const needed = await screen.findByText(/mindestens zwei gesunde Messungen/);
    expect(needed.closest("li")?.textContent).toContain("Größtes gesundes Wachstum");
    expect(needed.closest("li")?.textContent).toContain("unbekannt");
  });

  it("US-ACH-07 a year without data says what would fill it (P-09)", async () => {
    show(answer({ hasData: false, growth: null }));
    expect(await screen.findByText(/liegen noch keine Daten vor/)).toBeTruthy();
    expect(screen.queryByText("Arten gefangen")).toBeNull();
  });

  it("US-ACH-07 Vorjahr asks for the previous year", async () => {
    const fetchFn = show(answer());
    fireEvent.click(await screen.findByRole("button", { name: "Vorjahr" }));
    await waitFor(() =>
      expect(fetchFn.mock.calls.some(([u]) => String(u).includes(`year=${thisYear - 1}`))).toBe(
        true,
      ),
    );
  });

  it("NFR-13 the two year buttons may wrap at 200 % text instead of leaving the layer (issue 1282)", async () => {
    show(answer());
    const previous = await screen.findByRole("button", { name: "Vorjahr" });
    expect(previous.parentElement?.className).toContain("flex-wrap");
  });

  it("US-QS-07 switching the year keeps the old year on screen with the status until the new year is there", async () => {
    const asked: { year: string | null; answer: (body: unknown) => void }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(
        (url) =>
          new Promise<Response>((resolve) => {
            asked.push({
              year: new URL(String(url)).searchParams.get("year"),
              answer: (body) => resolve(new Response(JSON.stringify(body), { status: 200 })),
            });
          }),
      ),
    );
    render(
      <QueryClientProvider client={createQueryClient()}>
        <MemoryRouter initialEntries={["/account/achievements/year"]}>
          <YearInReviewPage api="http://api" token={token} onTitle={onTitle} />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    await waitFor(() => expect(asked).toHaveLength(1));
    asked[0]?.answer(answer());
    expect(await screen.findByRole("button", { name: "Vorjahr" })).toBeTruthy();
    expect(title()).toBe(titled(thisYear));
    fireEvent.click(screen.getByRole("button", { name: "Vorjahr" }));
    await waitFor(() => expect(asked).toHaveLength(2));
    expect(asked[1]?.year).toBe(String(thisYear - 1));
    // The old year stays on screen, and the status says that the new one is on its way.
    expect((await screen.findByRole("status")).textContent).toBe("Wird geladen …");
    expect(title()).toBe(titled(thisYear));
    asked[1]?.answer(answer({ year: thisYear - 1 }));
    await waitFor(() => expect(title()).toBe(titled(thisYear - 1)));
    // The refreshing status holds for the hold after the new year arrived (US-QS-14, D5, issue 1772).
    await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
  });

  it("US-ACH-08 · US-QS-17 · P-09 calm mode says it is on and leads to the settings, with no number", async () => {
    show({ calmMode: true });
    expect(await screen.findByRole("heading", { name: "Der Ruhemodus ist an" })).toBeTruthy();
    const way = screen.getByRole("link", { name: "Zu den Einstellungen" });
    expect(way.getAttribute("href")).toBe("/account/settings");
    expect(screen.queryByText(/Arten gefangen/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Vorjahr" })).toBeNull();
  });

  it("US-ACH-08 · US-QS-17 calm mode shows no year, so the page is not titled with one", async () => {
    show({ calmMode: true });
    await screen.findByRole("heading", { name: "Der Ruhemodus ist an" });
    await waitFor(() => expect(title()).toBeUndefined());
  });

  it("US-ACH-07 · US-QS-17 · P-10 a failed read says so and offers to try again", async () => {
    const fetchFn = show({ error: { code: "x" } }, 500);
    const again = await screen.findByRole("button", { name: "Erneut versuchen" });
    expect(screen.queryByText(/Arten gefangen/)).toBeNull();
    const before = fetchFn.mock.calls.length;
    fireEvent.click(again);
    await waitFor(() => expect(fetchFn.mock.calls.length).toBeGreaterThan(before));
  });
});

describe("US-QS-32 · SG-BTN-01 the year in review: no outline button (FX-39 sweep 4)", () => {
  it("US-QS-32 · SG-BTN-01 'Vorjahr' and 'Folgejahr' are plain navigation buttons without a border", async () => {
    show(answer({ year: thisYear - 1 }));
    await waitFor(() => expect(title()).toBe(titled(thisYear - 1)));
    for (const name of ["Vorjahr", "Folgejahr"]) {
      const nav = screen.getByRole("button", { name });
      expect(isPlain(nav), name).toBe(true);
      expect(hasOwnBorder(nav), name).toBe(false);
    }
  });
});
