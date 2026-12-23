// @vitest-environment jsdom
import { cleanup, render as plainRender, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { TodayList } from "@pflanzendex/core";
import { TodayPage } from "./today-page";
import { Below } from "./today-list/today-list";

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const token = async () => "tok";
const item = (kind: string, target: string, name: string, text: string, nextAction: string) => ({
  id: `${kind}:${name}`,
  kind,
  specimenId: name,
  specimenName: name,
  text,
  nextAction,
  target,
});

function fakeServer(reply: () => Promise<Response>) {
  const fetchFn = vi.fn<typeof fetch>(async (url) =>
    new URL(String(url)).pathname === "/today" ? reply() : response(404, {}),
  );
  vi.stubGlobal("fetch", fetchFn);
  return fetchFn;
}
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** Freezes the clock (Date only, so waits and timers still run) at the given instant. */
const clockAt = (iso: string) => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(iso));
};

const render = (ui: React.ReactElement, path = "/today") =>
  plainRender(<MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter>);

beforeAll(() => {
  Element.prototype.setPointerCapture ??= () => undefined;
  // jsdom has no matchMedia; the layer reads it.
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

const OVERDUE = item(
  "treatment_overdue",
  "treatments",
  "Aloe",
  "„Aloe“: Läuse – überfällig seit 10 Tagen.",
  "Hake den Termin ab.",
);
const PHASE = item(
  "phase_deviation",
  "care_phases",
  "Efeu",
  "„Efeu“ steht nicht am Soll-Standort.",
  "Stelle es um.",
);
const INCOMPLETE = item(
  "specimen_incomplete",
  "hints",
  "Zeder",
  "„Zeder“ hat noch keinen Standort.",
  "Weise einen Standort zu.",
);

describe("US-QS-18 the most urgent item of Heute", () => {
  it("US-QS-18 shows the date, the single most urgent item with a short chip and its action, the further tasks inline", async () => {
    clockAt("2026-11-15T10:00:00Z");
    fakeServer(() =>
      response(200, { date: "2026-10-03", upcoming: 2, items: [OVERDUE, PHASE, INCOMPLETE] }),
    );
    const onOpen = vi.fn();
    render(<TodayPage api="http://api" token={token} onOpen={onOpen} />);
    expect(await screen.findByRole("heading", { level: 1, name: "Heute" })).toBeTruthy();
    // One compact row; the summary line already counts, so no repeated sentence or heading (US-QS-18).
    expect(await screen.findByText("Stand: 03.10.2026")).toBeTruthy();
    expect(screen.queryByText("3 Dinge stehen an.")).toBeNull();
    expect(screen.queryByText("Jetzt dran")?.className).toBe("sr-only");
    // The chip says the state, number and unit joined by a non-breaking space; no heading and no repeated sentence.
    const chip = screen.getByText("10 Tage überfällig");
    expect(chip.textContent).toBe("10\u00a0Tage überfällig");
    expect(screen.queryByText("Überfällig")).toBeNull();
    expect(screen.queryByText(/überfällig seit/)).toBeNull();
    expect(screen.queryByText("Efeu")).toBeNull();
    // The further tasks stand inline, the later treatments in small text (US-QS-18).
    expect(screen.getByRole("heading", { level: 2, name: "Weitere Aufgaben" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /^Abweichung „Efeu“/ })).toBeTruthy();
    expect(screen.getByText("2 Termine später")).toBeTruthy();
    // The row is a link to the page of its list, pushed in the stack of Heute (FX-41.3): no dialog is announced.
    const row = screen.getByRole("link", { name: /^10\s+Tage überfällig „Aloe“/ });
    expect(row.getAttribute("href")).toBe("/today/treatments");
    expect(row.getAttribute("aria-expanded")).toBeNull();
  });

  it("US-QS-18 · TE-07 P-09 the further items open as a layer by address, each with its state word and its way", async () => {
    fakeServer(() =>
      response(200, { date: "2026-10-03", upcoming: 0, items: [OVERDUE, PHASE, INCOMPLETE] }),
    );
    const onOpen = vi.fn();
    render(<TodayPage api="http://api" token={token} onOpen={onOpen} />, "/today?sheet=tasks");
    const layer = await screen.findByRole("dialog", { name: "Weitere Aufgaben" });
    for (const word of ["Abweichung", "Angaben fehlen"])
      expect(within(layer).getByText(word)).toBeTruthy();
    // US-QS-32: a row that opens a view is a link to its address (the Sammlung's phases), not a button.
    expect(
      within(layer)
        .getByRole("link", { name: /^Abweichung „Efeu“/ })
        .getAttribute("href"),
    ).toBe("/collection?view=plants&group=phase");
  });

  it("US-QS-15 · US-QS-18 · issue 1182 the rows of the layer are its scroll content: no pages, no marker of a paging list", async () => {
    fakeServer(() =>
      response(200, { date: "2026-10-03", upcoming: 0, items: [OVERDUE, PHASE, INCOMPLETE] }),
    );
    render(<TodayPage api="http://api" token={token} onOpen={vi.fn()} />, "/today?sheet=tasks");
    const layer = await screen.findByRole("dialog", { name: "Weitere Aufgaben" });
    const list = await within(layer).findByRole("grid", { name: "Weitere Aufgaben" });
    expect(list.hasAttribute("data-page-fit")).toBe(false);
    expect(within(layer).queryByRole("button", { name: "Weiter" })).toBeNull();
  });

  it("US-QS-18 the further tasks list no treatment: they are counted in the one Behandlungen entry", async () => {
    const DUE = item("treatment_due", "treatments", "Farn", "„Farn“: Dünger – heute fällig.", "x");
    fakeServer(() =>
      response(200, { date: "2026-10-03", upcoming: 0, items: [OVERDUE, DUE, PHASE] }),
    );
    render(<TodayPage api="http://api" token={token} onOpen={() => undefined} />);
    expect(await screen.findByRole("link", { name: /^Abweichung „Efeu“/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /„Farn“/ })).toBeNull();
    const layerRows = within(screen.getByRole("grid", { name: "Weitere Aufgaben" })).getAllByRole(
      "row",
    );
    expect(layerRows).toHaveLength(1);
  });

  it("US-QS-18 one control opens the treatments layer when a treatment is most urgent: it replaces the action and names the count", async () => {
    fakeServer(() => response(200, { date: "2026-10-03", upcoming: 0, items: [OVERDUE, PHASE] }));
    render(
      <TodayPage
        api="http://api"
        token={token}
        onOpen={() => undefined}
        treatmentsEntry={<button type="button">Behandlungen 5 · 2 überfällig</button>}
        tiles={(first) => (first ? null : <p>Kachel Behandlungen</p>)}
      />,
    );
    expect(
      await screen.findByRole("button", { name: "Behandlungen 5 · 2 überfällig" }),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: /„Aloe“/ })).toBeNull();
    expect(screen.queryByText("Kachel Behandlungen")).toBeNull();
  });

  it("US-QS-18 the treatments stay a tile when another item is the most urgent", async () => {
    fakeServer(() => response(200, { date: "2026-10-03", upcoming: 0, items: [PHASE, OVERDUE] }));
    render(
      <TodayPage
        api="http://api"
        token={token}
        onOpen={() => undefined}
        treatmentsEntry={<button type="button">Eintrag</button>}
        tiles={(first) => (first ? null : <p>Kachel Behandlungen</p>)}
      />,
    );
    expect(await screen.findByText("Kachel Behandlungen")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Eintrag" })).toBeNull();
    // The treatment item is not listed again as a further task.
    expect(screen.queryByRole("button", { name: /„Aloe“/ })).toBeNull();
  });

  it("US-QS-18 · A-02 · US-QS-32 the further tasks are compact rows: the action sentence is not repeated on every row, one scrolling list on a phone", async () => {
    const more = Array.from({ length: 5 }, (_, i) =>
      item(
        "phase_deviation",
        "care_phases",
        `Pflanze ${i + 1}`,
        `„Pflanze ${i + 1}“ steht nicht am Soll-Standort.`,
        "Stelle es um.",
      ),
    );
    fakeServer(() => response(200, { date: "2026-10-03", upcoming: 0, items: [OVERDUE, ...more] }));
    render(<TodayPage api="http://api" token={token} onOpen={() => undefined} />);
    const list = await screen.findByRole("grid", { name: "Weitere Aufgaben" });
    expect(screen.queryAllByText("Stelle es um.")).toHaveLength(0);
    // On a phone every further task is in the one list; no page is turned (US-QS-32).
    expect(within(list).getAllByRole("row")).toHaveLength(5);
    expect(within(list).getByRole("link", { name: /^Abweichung „Pflanze 1“/ })).toBeTruthy();
    expect(within(list).getByRole("link", { name: /^Abweichung „Pflanze 5“/ })).toBeTruthy();
    expect(screen.queryByText(/^Seite \d+ von \d+$/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Weiter" })).toBeNull();
  });

  it("US-QS-04 · US-QS-18 an etiolated measurement and a zone below the buffer show their state word and lead to their place", async () => {
    fakeServer(() =>
      response(200, {
        date: "2026-10-03",
        upcoming: 0,
        items: [
          item(
            "measurement_etiolated",
            "measurements",
            "Aloe",
            "„Aloe“: Die letzte Messung vom 01.10.2026 ist vergeilt/dünn.",
            "Stelle die Pflanze heller.",
          ),
          {
            ...item(
              "buffer_low",
              "wishlist",
              "x",
              "Lampe 3 braucht Nachschub (0 offene Kandidaten).",
              "Erfasse einen Wunsch.",
            ),
            specimenId: null,
            specimenName: null,
          },
        ],
      }),
    );
    const onOpen = vi.fn();
    const first = render(<TodayPage api="http://api" token={token} onOpen={onOpen} />);
    expect(await screen.findByText("Vergeilt")).toBeTruthy();
    expect(screen.getByRole("link", { name: /^Vergeilt „Aloe“/ }).getAttribute("href")).toBe(
      "/collection",
    );
    first.unmount();
    render(<TodayPage api="http://api" token={token} onOpen={onOpen} />, "/today?sheet=tasks");
    const layer = await screen.findByRole("dialog", { name: "Weitere Aufgaben" });
    expect(await within(layer).findByText("Nachschub")).toBeTruthy();
    // Measuring opens the Sammlung, the wishlist task leads to the wishlist mode (F-0021), both as a link (US-QS-32).
    expect(
      within(layer)
        .getByRole("link", { name: /^Nachschub\s+Lampe\s+3\s+braucht\s+Nachschub/ })
        .getAttribute("href"),
    ).toBe("/collection?view=wishlist");
  });

  it("US-QS-18 · TE-07 P-10 an empty list says that nothing is due, names what is ahead and offers the collection", async () => {
    fakeServer(() => response(200, { date: "2026-10-03", upcoming: 1, items: [] }));
    const onOpen = vi.fn();
    render(<TodayPage api="http://api" token={token} onOpen={onOpen} />);
    expect(await screen.findByText("Heute steht nichts an")).toBeTruthy();
    expect(screen.getByText("Ein weiterer Behandlungstermin steht später an.")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Zur Sammlung" }));
    expect(onOpen).toHaveBeenCalledWith("collection");
  });

  it("US-QS-18 · P-10 the summary and the tiles stay when the list fails, and the error has a retry", async () => {
    fakeServer(() =>
      response(500, { error: { code: "server.error", text: "Der Server antwortet nicht." } }),
    );
    render(
      <TodayPage
        api="http://api"
        token={token}
        onOpen={() => undefined}
        summary={() => <p>Zusammenfassung</p>}
        tiles={() => <p>Kacheln</p>}
      />,
    );
    expect(await screen.findByText("Der Server antwortet nicht.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Erneut versuchen" })).toBeTruthy();
    expect(screen.getByText("Zusammenfassung")).toBeTruthy();
    expect(screen.getByText("Kacheln")).toBeTruthy();
    expect(screen.queryByText("Heute steht nichts an")).toBeNull();
  });
});

describe("US-QS-15 · SG-LIST-01 a notice at the top of the further tasks (issue 2702)", () => {
  const FURTHER = [OVERDUE, PHASE, INCOMPLETE];
  const notice = <p role="status">Neu in PflanzenDéx</p>;

  it("US-QS-32 · SG-LIST-02 the notice, the heading and the list stand in one section of the page: no scroll region of their own", async () => {
    fakeServer(() => response(200, { date: "2026-10-03", upcoming: 2, items: FURTHER }));
    render(<TodayPage api="http://api" token={token} onOpen={vi.fn()} lead={notice} />);
    const region = await screen.findByRole("region", { name: "Aufgaben und Neuigkeiten" });
    // Exactly one box scrolls, and it is marked, a tab stop and does not chain its scroll to the page.
    expect(document.querySelectorAll("[data-scroll-region]")).toHaveLength(0);
    expect(region.hasAttribute("data-scroll-region")).toBe(false);
    expect(region.getAttribute("tabindex")).toBeNull();
    expect(region.className).not.toContain("overflow-y-auto");
    // The notice comes first, then the heading and the rows; its room is taken from the region, not from the frame.
    const [first] = Array.from(region.firstElementChild?.children ?? []);
    expect(first?.textContent).toBe("Neu in PflanzenDéx");
    const list = within(region).getByRole("grid", { name: "Weitere Aufgaben" });
    expect(
      within(region).getByRole("heading", { level: 2, name: "Weitere Aufgaben" }),
    ).toBeTruthy();
    expect(within(list).getAllByRole("row")).toHaveLength(2);
    expect(list.hasAttribute("data-page-fit")).toBe(false);
    expect(list.hasAttribute("data-scroll-region")).toBe(false);
    expect(list.className).not.toContain("overflow-y-auto");
    // The rows do not count towards the height of the region, as they did not for the list (issue 1113).
    expect(region.className).not.toContain("[contain:size]");
    // The later treatments stay below the region, in the frame.
    const later = screen.getByText("2 Termine später");
    expect(region.contains(later)).toBe(false);
  });

  it("US-QS-15 · P-10 without further tasks the notice stands alone in the region: it shows, and nothing is lost", async () => {
    fakeServer(() => response(200, { date: "2026-10-03", upcoming: 1, items: [PHASE] }));
    render(<TodayPage api="http://api" token={token} onOpen={vi.fn()} lead={notice} />);
    const region = await screen.findByRole("region", { name: "Aufgaben und Neuigkeiten" });
    expect(within(region).getByRole("status").textContent).toBe("Neu in PflanzenDéx");
    expect(within(region).queryByRole("list")).toBeNull();
    expect(screen.queryByRole("heading", { level: 2, name: "Weitere Aufgaben" })).toBeNull();
  });

  it("US-QS-15 · SG-LIST-01 while the notice is empty the region holds nothing and hides itself: a day without news shows no extra box", async () => {
    fakeServer(() => response(200, { date: "2026-10-03", upcoming: 0, items: [PHASE] }));
    render(<TodayPage api="http://api" token={token} onOpen={vi.fn()} lead={null} />);
    await screen.findByText("Stand: 03.10.2026");
    const region = screen.queryByRole("region", { name: "Aufgaben und Neuigkeiten" });
    expect(region?.firstElementChild?.childElementCount ?? 0).toBe(0);
    expect(region?.className ?? "").toContain("has-[>:empty]:hidden");
  });

  it("US-QS-32 · SG-LIST-02 without a notice the further tasks flow in the page: no scroll region of their own", async () => {
    fakeServer(() => response(200, { date: "2026-10-03", upcoming: 0, items: FURTHER }));
    render(<TodayPage api="http://api" token={token} onOpen={vi.fn()} />);
    const list = await screen.findByRole("grid", { name: "Weitere Aufgaben" });
    expect(document.querySelectorAll("[data-scroll-region]")).toHaveLength(0);
    expect(list.hasAttribute("data-scroll-region")).toBe(false);
    expect(screen.queryByRole("region", { name: "Aufgaben und Neuigkeiten" })).toBeNull();
  });

  it.each([
    ["without a notice", undefined],
    ["with a notice", notice],
  ])(
    "US-QS-18 · US-QS-15 %s the further tasks stay mounted while the later line comes and goes",
    (_case, lead) => {
      const list = (upcoming: number) =>
        ({ date: "2026-10-03", upcoming, items: FURTHER }) as unknown as TodayList;
      const tasks = (upcoming: number) => (
        <MemoryRouter initialEntries={["/today"]}>
          <Below list={list(upcoming)} {...(lead ? { lead } : {})} />
        </MemoryRouter>
      );
      const view = plainRender(tasks(0));
      const grid = screen.getByRole("grid", { name: "Weitere Aufgaben" });
      view.rerender(tasks(2));
      expect(screen.getByText("2 Termine später")).toBeTruthy();
      expect(screen.getByRole("grid", { name: "Weitere Aufgaben" })).toBe(grid);
      view.rerender(tasks(0));
      expect(screen.queryByText("2 Termine später")).toBeNull();
      expect(screen.getByRole("grid", { name: "Weitere Aufgaben" })).toBe(grid);
    },
  );
});

describe("US-QS-14 Heute mixes no two secondary styles", () => {
  it("US-QS-14 · US-QS-32 the row actions are tinted buttons, so no filled grey button stands on the screen", async () => {
    fakeServer(() =>
      response(200, { date: "2026-10-03", upcoming: 2, items: [OVERDUE, PHASE, INCOMPLETE] }),
    );
    render(<TodayPage api="http://api" token={token} onOpen={vi.fn()} />);
    expect(await screen.findByRole("heading", { level: 1, name: "Heute" })).toBeTruthy();
    const action = await screen.findByRole("link", { name: /^10\s+Tage überfällig „Aloe“/ });
    expect(action.className).not.toContain("bg-secondary");
    const grey = screen
      .queryAllByRole("button")
      .filter((b) => b.className.includes("bg-secondary"));
    expect(grey.map((b) => b.textContent)).toEqual([]);
  });

  it("US-QS-18 the Jetzt dran row wraps its action below the text when there is no room at a larger text size; the text column keeps a 9 rem basis (issue 1019)", async () => {
    fakeServer(() =>
      response(200, { date: "2026-10-03", upcoming: 2, items: [OVERDUE, PHASE, INCOMPLETE] }),
    );
    // The most urgent treatment keeps its one "Behandlungen" entry as its action (US-QS-18), so the card stays.
    render(
      <TodayPage
        api="http://api"
        token={token}
        onOpen={vi.fn()}
        treatmentsEntry={
          <button type="button" className="max-w-full">
            Behandlungen
          </button>
        }
      />,
    );
    const action = await screen.findByRole("button", { name: "Behandlungen" });
    const row = action.parentElement;
    expect(row?.className).toContain("flex-wrap");
    const text = row?.firstElementChild;
    expect(text?.className).toContain("basis-36");
    expect(text?.className).toContain("min-w-0");
    // The action may take less than its text, never more than the row (it wraps below the text instead).
    expect(action.className).toContain("max-w-full");
  });

  it("US-QS-18 at 200 % text the row actions keep their words whole: a fixed 12 px side padding, and the rows of the further tasks do not count towards the height of their section (issue 1113)", async () => {
    fakeServer(() =>
      response(200, { date: "2026-10-03", upcoming: 2, items: [OVERDUE, PHASE, INCOMPLETE] }),
    );
    render(
      <TodayPage
        api="http://api"
        token={token}
        onOpen={vi.fn()}
        treatmentsEntry={
          <button type="button" className="px-[12px]">
            Behandlungen
          </button>
        }
      />,
    );
    const action = await screen.findByRole("button", { name: "Behandlungen" });
    expect(action.className).toContain("px-[12px]");
    const tasks = screen.getByRole("region", { name: "Weitere Aufgaben" });
    expect(tasks.querySelector("ul")?.className).not.toContain("[contain:size]");
  });
});

describe("US-QS-32 the date of the most urgent item in its summary line", () => {
  it("US-QS-32 drops 'Stand' while the list is from today", async () => {
    clockAt("2026-10-03T10:00:00Z");
    fakeServer(() => response(200, { date: "2026-10-03", upcoming: 0, items: [OVERDUE] }));
    render(<TodayPage api="http://api" token={token} onOpen={vi.fn()} />);
    expect(await screen.findByText("10 Tage überfällig")).toBeTruthy();
    expect(screen.queryByText(/Stand/)).toBeNull();
  });

  it("US-QS-32 says 'Stand: gestern' when the list is from yesterday", async () => {
    clockAt("2026-10-03T10:00:00Z");
    fakeServer(() => response(200, { date: "2026-10-02", upcoming: 0, items: [OVERDUE] }));
    render(<TodayPage api="http://api" token={token} onOpen={vi.fn()} />);
    expect(await screen.findByText("Stand: gestern")).toBeTruthy();
  });

  it("US-QS-32 from 8 days back the list shows the absolute date", async () => {
    clockAt("2026-10-03T10:00:00Z");
    fakeServer(() => response(200, { date: "2026-09-25", upcoming: 0, items: [OVERDUE] }));
    render(<TodayPage api="http://api" token={token} onOpen={vi.fn()} />);
    expect(await screen.findByText("Stand: 25.09.2026")).toBeTruthy();
  });
});

describe("US-QS-32 · F-0027 · F-0028 the sections of Heute are 24 px apart and 8 px inside", () => {
  it("US-QS-32 · F-0028 · SG-SHAPE-07 each section after the title block has 16 px of its own above the 8 px of the page, so 24 px apart", async () => {
    fakeServer(() =>
      response(200, { date: "2026-10-03", upcoming: 1, items: [PHASE, INCOMPLETE] }),
    );
    render(
      <TodayPage
        api="http://api"
        token={token}
        onOpen={vi.fn()}
        tiles={() => <ul data-testid="tiles" className="mt-4" />}
      />,
    );
    const now = (await screen.findByText("Jetzt dran")).closest("section") as HTMLElement;
    const tasks = screen
      .getByRole("heading", { level: 2, name: "Weitere Aufgaben" })
      .closest("section") as HTMLElement;
    // 24 px between the sections and 8 px between the label and the rows inside one.
    const sections = now.parentElement as HTMLElement;
    expect(sections.className).toContain("gap-6");
    expect(sections.contains(tasks)).toBe(true);
    for (const section of [now, tasks]) {
      expect(section.firstElementChild?.className).toContain("gap-2");
    }
    // 24 px above the first section: the 8 px of the page and 16 px of the wrapper of the sections.
    expect(sections.parentElement?.className).toContain("mt-4");
    expect(sections.parentElement?.parentElement?.className).toContain("gap-2");
  });

  it("US-QS-32 · F-0027 the label 'Weitere Aufgaben' is a section label: 16 px semibold, not 14 px", async () => {
    fakeServer(() =>
      response(200, { date: "2026-10-03", upcoming: 0, items: [PHASE, INCOMPLETE] }),
    );
    render(<TodayPage api="http://api" token={token} onOpen={vi.fn()} />);
    const label = await screen.findByRole("heading", { level: 2, name: "Weitere Aufgaben" });
    expect(label.className).toContain("text-base");
    expect(label.className).toContain("font-semibold");
    expect(label.className).not.toContain("text-sm");
  });

  it("US-QS-32 · F-0028 with a notice the region of the further tasks keeps the 24 px above it too", async () => {
    fakeServer(() =>
      response(200, { date: "2026-10-03", upcoming: 0, items: [PHASE, INCOMPLETE] }),
    );
    render(
      <TodayPage
        api="http://api"
        token={token}
        onOpen={vi.fn()}
        lead={<p role="status">Neu in PflanzenDéx</p>}
      />,
    );
    const region = await screen.findByRole("region", { name: "Aufgaben und Neuigkeiten" });
    // The region and the later line are one section of the page: their box is one of the page's sections.
    const box = region.parentElement?.parentElement;
    expect(box?.parentElement?.className).toContain("gap-6");
  });
});

describe("US-QS-32 · F-0099 a task never points into a function that the page calls locked", () => {
  const WISH = item(
    "buffer_low",
    "wishlist",
    "z2",
    "Zone 2 braucht Nachschub (1 offener Kandidat).",
    "Erfasse einen Wunsch.",
  );

  it("US-QS-32 · F-0099 while the wishlist is locked there is no 'Nachschub' task, and the other tasks stay", async () => {
    fakeServer(() => response(200, { date: "2026-10-03", upcoming: 0, items: [PHASE, WISH] }));
    render(
      <TodayPage
        api="http://api"
        token={token}
        onOpen={vi.fn()}
        withheld={(i) => i.target === "wishlist"}
      />,
    );
    expect(await screen.findByRole("link", { name: /^Abweichung „Efeu“/ })).toBeTruthy();
    expect(screen.queryByText(/Nachschub/)).toBeNull();
    expect(screen.queryByRole("link", { name: /Wunsch/ })).toBeNull();
  });

  it("US-QS-32 · F-0099 once the wishlist is open the 'Nachschub' task leads to the wishlist", async () => {
    fakeServer(() => response(200, { date: "2026-10-03", upcoming: 0, items: [PHASE, WISH] }));
    render(<TodayPage api="http://api" token={token} onOpen={vi.fn()} withheld={() => false} />);
    const row = await screen.findByRole("link", { name: /^Nachschub/ });
    expect(row.getAttribute("href")).toBe("/collection?view=wishlist");
  });

  it("US-QS-32 · F-0099 when every task is withheld the page says nothing is due, with the next step", async () => {
    fakeServer(() => response(200, { date: "2026-10-03", upcoming: 0, items: [WISH] }));
    render(<TodayPage api="http://api" token={token} onOpen={vi.fn()} withheld={() => true} />);
    expect(await screen.findByText("Heute steht nichts an")).toBeTruthy();
    expect(screen.queryByText(/Nachschub/)).toBeNull();
  });
});

describe("US-WUN-02 Heute follows a decision made in Discover", () => {
  it("US-WUN-02 US-ENT-07 reads its list again when it is opened again, so a zone without an undecided species loses Entdecken", async () => {
    const buffer = {
      ...item("buffer_low", "wishlist", "z3", "Zone 3 braucht Nachschub.", "Erfasse einen Wunsch."),
      specimenId: null,
      specimenName: null,
    };
    let undecided = true;
    fakeServer(() =>
      response(200, {
        date: "2026-10-03",
        upcoming: 0,
        items: [undecided ? { ...buffer, discoverZone: 3 } : buffer],
      }),
    );
    const page = <TodayPage api="http://api" token={token} onOpen={vi.fn()} />;
    const view = render(page);
    expect(await screen.findByRole("link", { name: "Entdecken für Zone 3" })).toBeTruthy();
    // The keeper decides the last species of the zone in Discover: Heute is gone meanwhile and comes back afterwards.
    view.rerender(<MemoryRouter>{null}</MemoryRouter>);
    undecided = false;
    view.rerender(<MemoryRouter>{page}</MemoryRouter>);
    await waitFor(() =>
      expect(screen.queryByRole("link", { name: "Entdecken für Zone 3" })).toBeNull(),
    );
    expect(screen.getByRole("link", { name: /^Nachschub/ })).toBeTruthy();
  });
});
