// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { newsEntries, type Area, type Kind, type LineObject } from "../news-lines.mjs";
import { NEWS_ENTRIES, unseenEntries } from "../whats-new";
import { WhatsNewList, WhatsNewPage } from "./whats-new-page";

beforeEach(() => window.localStorage.clear());
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  setViewportWidth(360);
});

const make = (line: string, area: Area, kind: Kind): LineObject => ({ line, area, kind });

/** The entries of line objects, as the page gets them (no fragments). */
const entriesOf = (
  unreleased: LineObject[],
  versions: { version: string; date: string; lines: LineObject[] }[] = [],
) => newsEntries({ unreleased, versions }, []);

const renderList = (entries: ReturnType<typeof entriesOf>, version?: string) =>
  render(
    <MemoryRouter>
      <WhatsNewList entries={entries} version={version} />
    </MemoryRouter>,
  );

/** The disclosure of fixes: its button names the count. */
const fixesButton = (count: number) =>
  screen.getByRole("button", {
    name: count === 1 ? "1\u00a0kleinere Verbesserung" : `${count}\u00a0kleinere Verbesserungen`,
  });

describe("US-QS-27 the page Neu in PflanzenDéx groups the lines by version and area", () => {
  it("US-DEV-06 shows the version of the build", () => {
    renderList(entriesOf([make("Eine Zeile", "Heute", "feature")]), "1.2.3");
    expect(screen.getByText("Version 1.2.3")).toBeTruthy();
  });

  it("US-DEV-06 shows the version as unknown when the build did not set one (P-08)", () => {
    vi.stubEnv("VITE_APP_VERSION", "");
    renderList(entriesOf([make("Eine Zeile", "Heute", "feature")]));
    expect(screen.getByText("Version unbekannt")).toBeTruthy();
  });

  it("US-QS-27 a version stands under its heading with number and date, after the unreleased lines", () => {
    renderList(
      entriesOf(
        [make("Noch offen", "Heute", "feature")],
        [
          {
            version: "1.2.0",
            date: "2026-11-06",
            lines: [make("Schon draußen", "Heute", "feature")],
          },
        ],
      ),
    );
    const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual(["Noch nicht veröffentlicht", "Version 1.2.0 vom 06.11.2026"]);
  });

  it("US-QS-27 in a version the areas stand in the order Heute, Sammlung, Entdecken, Freunde, Konto, Überall, as level 3 headings; an area without lines is left out", () => {
    renderList(
      entriesOf([
        make("Zeile Überall", "Überall", "feature"),
        make("Zeile Konto", "Konto", "feature"),
        make("Zeile Heute", "Heute", "feature"),
        make("Zeile Entdecken", "Entdecken", "fix"),
      ]),
    );
    const areas = screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(areas).toEqual(["Heute", "Entdecken", "Konto", "Überall"]);
  });

  it("US-QS-27 the same area stands once for each version, under that version's heading", () => {
    renderList(
      entriesOf(
        [make("Offen", "Konto", "feature")],
        [{ version: "1.0.0", date: "2026-11-06", lines: [make("Alt", "Konto", "feature")] }],
      ),
    );
    const sections = screen
      .getAllByRole("heading", { level: 2 })
      .map((heading) => heading.closest("section") as HTMLElement);
    expect(sections.map((s) => within(s).getAllByRole("heading", { level: 3 }).length)).toEqual([
      1, 1,
    ]);
    expect(within(sections[0] as HTMLElement).getByText("Offen")).toBeTruthy();
    expect(within(sections[1] as HTMLElement).getByText("Alt")).toBeTruthy();
  });

  it("US-QS-27 a feature is a row of its area, newest first", () => {
    renderList(
      entriesOf([
        make("Neuere Funktion", "Sammlung", "feature"),
        make("Ältere Funktion", "Sammlung", "feature"),
      ]),
    );
    const rows = screen.getAllByRole("listitem").map((li) => li.textContent);
    expect(rows).toEqual(["Neuere Funktion", "Ältere Funktion"]);
  });

  it("US-QS-27 an area's fixes are folded into one disclosure, 'n kleinere Verbesserungen', closed at first", () => {
    renderList(
      entriesOf([
        make("Funktion", "Sammlung", "feature"),
        make("Fix eins", "Sammlung", "fix"),
        make("Fix zwei", "Sammlung", "fix"),
      ]),
    );
    const button = fixesButton(2);
    expect(button.getAttribute("aria-expanded")).toBe("false");
    const region = document.getElementById(button.getAttribute("aria-controls") ?? "");
    expect(region?.getAttribute("data-state")).toBe("closed");
  });

  it("US-QS-27 the disclosure says '1 kleinere Verbesserung' for one fix", () => {
    renderList(entriesOf([make("Fix", "Heute", "fix")]));
    expect(fixesButton(1)).toBeTruthy();
  });

  it("US-QS-27 the disclosure stands after the area's features and is a level 4 heading holding a button", () => {
    renderList(entriesOf([make("Funktion", "Heute", "feature"), make("Fix", "Heute", "fix")]));
    const heading = screen.getByRole("heading", { level: 4 });
    expect(within(heading).getByRole("button", { name: /kleinere Verbesserung$/ })).toBeTruthy();
    const feature = screen.getByText("Funktion");
    expect(
      feature.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("US-QS-27 a tap or the keys Enter and Space open and close the disclosure, and the fixes show", async () => {
    renderList(entriesOf([make("Funktion", "Heute", "feature"), make("Fix eins", "Heute", "fix")]));
    const button = fixesButton(1);
    await userEvent.click(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(
      document
        .getElementById(button.getAttribute("aria-controls") ?? "")
        ?.getAttribute("data-state"),
    ).toBe("open");
    expect(screen.getByText("Fix eins")).toBeTruthy();
    button.focus();
    await userEvent.keyboard("{Enter}");
    expect(button.getAttribute("aria-expanded")).toBe("false");
    await userEvent.keyboard(" ");
    expect(button.getAttribute("aria-expanded")).toBe("true");
  });

  it("US-QS-27 an area with only fixes shows its heading and the disclosure, and no rows", () => {
    renderList(entriesOf([make("Fix", "Freunde", "fix")]));
    expect(screen.getByRole("heading", { level: 3, name: "Freunde" })).toBeTruthy();
    expect(fixesButton(1)).toBeTruthy();
    expect(screen.queryAllByRole("listitem").map((li) => li.textContent)).toEqual(["Fix"]);
  });

  it("US-QS-27 an area without fixes shows no disclosure", () => {
    renderList(entriesOf([make("Funktion", "Heute", "feature")]));
    expect(screen.queryByRole("button", { name: /kleinere Verbesserung/ })).toBeNull();
  });

  it("US-DEV-06 an empty list says what is new and offers the way to Heute (P-09)", async () => {
    render(
      <MemoryRouter initialEntries={["/account/news"]}>
        <Routes>
          <Route path="/account/news" element={<WhatsNewList entries={[]} version="1.2.3" />} />
          <Route path="/today" element={<p>Heute-Ziel</p>} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByRole("heading", { name: "Noch nichts Neues" })).toBeTruthy();
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
    await userEvent.click(screen.getByRole("button", { name: "Zu Heute" }));
    expect(screen.getByText("Heute-Ziel")).toBeTruthy();
  });
});

describe("US-DEV-06 · US-QS-12 a long line", () => {
  const long = Array(100).fill("Wort").join(" ");

  it("US-DEV-06 · US-QS-15 only a line of more than 400 characters is clamped, so the changelog does not put a keyboard stop on every line", () => {
    const lines = [
      ...Array.from({ length: 30 }, (_, i) =>
        make(`Zeile ${i + 1} ${"Wort ".repeat(60)}`.trim(), "Sammlung", "feature"),
      ),
      make(long, "Sammlung", "feature"),
    ];
    renderList(entriesOf(lines));
    expect(screen.getAllByRole("listitem")).toHaveLength(31);
    expect(screen.getAllByRole("button", { name: "Mehr anzeigen" })).toHaveLength(1);
  });

  it("US-DEV-06 a long feature shows its start, and Mehr anzeigen shows all of it (P-10)", async () => {
    renderList(entriesOf([make(long, "Sammlung", "feature")]));
    const more = screen.getByRole("button", { name: "Mehr anzeigen" });
    expect(more.getAttribute("aria-expanded")).toBe("false");
    await userEvent.click(more);
    const less = screen.getByRole("button", { name: "Weniger anzeigen" });
    expect(less.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText(long)).toBeTruthy();
  });

  it("US-DEV-06 US-QS-12 a long line is marked as clamped until Mehr anzeigen opens it, a short line is not", async () => {
    renderList(entriesOf([make(long, "Sammlung", "feature"), make("Kurz", "Sammlung", "feature")]));
    expect(screen.getByText(long).hasAttribute("data-clamped")).toBe(true);
    expect(screen.getByText("Kurz").hasAttribute("data-clamped")).toBe(false);
    await userEvent.click(screen.getByRole("button", { name: "Mehr anzeigen" }));
    expect(screen.getByText(long).hasAttribute("data-clamped")).toBe(false);
  });

  it("US-DEV-06 a long fix in the opened disclosure is clamped the same way", async () => {
    renderList(entriesOf([make(long, "Heute", "fix")]));
    await userEvent.click(fixesButton(1));
    expect(screen.getByText(long).hasAttribute("data-clamped")).toBe(true);
    await userEvent.click(screen.getByRole("button", { name: "Mehr anzeigen" }));
    expect(screen.getByRole("button", { name: "Weniger anzeigen" })).toBeTruthy();
  });
});

describe("US-DEV-06 · US-QS-27 · issue 2015 an entry with a title is a row of the title and one sentence", () => {
  const TITLE = "Offline-Hinweis";
  const SENTENCE = "Ohne Verbindung sagt ein Hinweis, dass deine Eingaben warten.";
  /** The entries as `newsEntries` gives them for lines that carry a `title`: built by hand, so the test needs no release logic. */
  const titledEntries = (
    lines: { title?: string; line: string; area: Area; kind: Kind }[],
  ): ReturnType<typeof entriesOf> =>
    lines.map((line, index) => ({
      ...line,
      highlight: false,
      heading: index === 0 ? { version: null, date: null } : null,
    }));

  it("US-QS-27 a feature with a title shows the title as the name of its row and the sentence under it", () => {
    renderList(titledEntries([{ title: TITLE, line: SENTENCE, area: "Heute", kind: "feature" }]));
    const row = screen.getByRole("listitem");
    expect(within(row).getByText(TITLE)).toBeTruthy();
    expect(within(row).getByText(SENTENCE)).toBeTruthy();
    expect(row.textContent).toBe(`${TITLE} ${SENTENCE}`);
  });

  it("US-DEV-06 · SG-LIST-04 a titled line has no clamp and no Mehr anzeigen, whatever its length (P-10)", () => {
    const longSentence = Array(120).fill("Wort").join(" ");
    renderList(
      titledEntries([{ title: TITLE, line: longSentence, area: "Heute", kind: "feature" }]),
    );
    expect(screen.queryByRole("button", { name: "Mehr anzeigen" })).toBeNull();
    expect(screen.getByText(longSentence).hasAttribute("data-clamped")).toBe(false);
  });

  it("US-QS-27 a fix with a title shows title and sentence in the opened disclosure, without a clamp button", async () => {
    renderList(titledEntries([{ title: TITLE, line: SENTENCE, area: "Heute", kind: "fix" }]));
    await userEvent.click(fixesButton(1));
    const item = screen.getAllByRole("listitem")[0] as HTMLElement;
    expect(within(item).getByText(TITLE)).toBeTruthy();
    expect(within(item).getByText(SENTENCE)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Mehr anzeigen" })).toBeNull();
  });

  it("US-QS-27 a line without a title stays as it was: one text, clamped only above 400 characters", () => {
    renderList(
      titledEntries([
        { title: TITLE, line: SENTENCE, area: "Sammlung", kind: "feature" },
        { line: "Eine ältere Zeile ohne Titel.", area: "Sammlung", kind: "feature" },
      ]),
    );
    const rows = screen.getAllByRole("listitem").map((li) => li.textContent);
    expect(rows).toEqual([`${TITLE} ${SENTENCE}`, "Eine ältere Zeile ohne Titel."]);
  });
});

describe("US-QS-27 the page of the real changelog", () => {
  it("US-QS-27 every feature of the changelog is a row and every area's fixes are one disclosure; no line is left out (P-10)", () => {
    render(
      <MemoryRouter>
        <WhatsNewPage />
      </MemoryRouter>,
    );
    const features = NEWS_ENTRIES.filter((entry) => entry.kind === "feature");
    const fixes = NEWS_ENTRIES.filter((entry) => entry.kind === "fix");
    expect(screen.getAllByRole("listitem").length).toBe(features.length + fixes.length);
    const total = screen
      .getAllByRole("button", { name: /kleinere Verbesserung(en)?$/ })
      .map((button) => Number.parseInt(button.textContent ?? "0", 10))
      .reduce((sum, count) => sum + count, 0);
    expect(total).toBe(fixes.length);
  });

  it("US-DEV-06 · US-QS-15 shows the version of the build, with no pages and no Weiter, at every width", () => {
    vi.stubEnv("VITE_APP_VERSION", "2.0.0");
    for (const width of [360, 1024]) {
      setViewportWidth(width);
      render(
        <MemoryRouter>
          <WhatsNewPage />
        </MemoryRouter>,
      );
      expect(screen.getByText("Version 2.0.0")).toBeTruthy();
      expect(screen.queryByText(/^Seite \d+ von \d+$/)).toBeNull();
      expect(screen.queryByRole("button", { name: /^(Zurück|Weiter)$/ })).toBeNull();
      cleanup();
    }
  });

  it("US-DEV-06 · SG-NAV-02 an old position in the address (?from=) is dropped: the page starts with the newest line", async () => {
    setViewportWidth(1024);
    function Address() {
      return <span data-testid="address">{useLocation().search}</span>;
    }
    render(
      <MemoryRouter initialEntries={["/account/news?from=24"]}>
        <WhatsNewPage />
        <Address />
      </MemoryRouter>,
    );
    await vi.waitFor(() => expect(screen.getByTestId("address").textContent).toBe(""));
  });

  it("US-QS-27 opening the page marks every line as seen on this device, the fixes too", () => {
    window.localStorage.setItem("pflanzendex.news-seen-lines", "[]");
    expect(unseenEntries()).toHaveLength(NEWS_ENTRIES.length);
    render(
      <MemoryRouter>
        <WhatsNewPage />
      </MemoryRouter>,
    );
    expect(unseenEntries()).toEqual([]);
  });
});
