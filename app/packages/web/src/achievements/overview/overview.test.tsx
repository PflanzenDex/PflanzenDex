// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AchievementsOverviewSection } from "./overview";
import { EarnedPage } from "./earned-page/earned-page";
import { hasOwnBorder, isTinted } from "@/shared/ui/button.roles";
import { hasErrorMark } from "@/shared/testing/refusal-mark";

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const token = async () => "tok";
const item = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  isNew: false,
  earnedOn: null,
  specimenId: null,
  specimenName: null,
  nextStep: null,
  missing: null,
  ...extra,
});
const step = (key: string, specimenName: string | null = null) => ({
  key,
  specimenId: null,
  specimenName,
});

const fetching = (body: unknown) =>
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async () => response(200, body)),
  );

/** The overview as the section page of "Erfolge und Rückblick" draws it: the notices and the row of its topic (US-QS-17). */
function serve(body: unknown, firstPlantNote?: ReactNode) {
  fetching(body);
  render(
    <MemoryRouter>
      <AchievementsOverviewSection api="http://api" token={token} firstPlantNote={firstPlantNote} />
    </MemoryRouter>,
  );
}

/** The page "Erfolge" with the groups (US-QS-17); `notices` draws the section above it, as a wide window does. */
function servePage(body: unknown, notices = false) {
  fetching(body);
  render(
    <MemoryRouter>
      {notices && <AchievementsOverviewSection api="http://api" token={token} />}
      <EarnedPage api="http://api" token={token} />
    </MemoryRouter>,
  );
}
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const empty = (group: string) => ({ group, earned: [], open: [] });

describe("US-ACH-02 achievements overview", () => {
  it("US-ACH-02 earned ones show name, date and specimen, open ones the next step and what is missing", async () => {
    servePage({
      calmMode: false,
      earnedCount: 1,
      newCount: 0,
      firstStep: null,
      groups: [
        {
          group: "care",
          earned: [item("cutting-rooted", { earnedOn: "2026-05-04", specimenName: "Aloe 1" })],
          open: [
            item("treatment-completed", {
              nextStep: step("treatment-completed.next", "Aloe 2"),
            }),
          ],
        },
        {
          group: "growth",
          earned: [],
          open: [
            item("first-measurement-photo", {
              nextStep: step("first-measurement-photo.next"),
              missing: "no_measurements",
            }),
          ],
        },
        empty("swapping"),
        empty("collecting"),
      ],
    });
    // Every group is a section of the one list (US-QS-15, SG-LIST-06): no choice hides the group "Wachstum".
    const [care, growth] = (await screen.findAllByRole("grid", { name: "Erfolge" })) as [
      HTMLElement,
      HTMLElement,
    ];
    expect(within(care).getByText("Steckling bewurzelt")).toBeTruthy();
    expect(care.textContent).toContain("Erreicht am 04.05.2026 mit Aloe 1");
    expect(care.textContent).toContain(
      "Nächster Schritt: Hake die offene Behandlung bei Aloe 2 ab.",
    );
    expect(growth.textContent).toContain("Es gibt noch keine Messung.");
    expect(screen.queryByText(/Dein erster Schritt/)).toBeNull();
  });

  it("US-ACH-02 earned and open achievements stand in separate sections Erreicht and Noch offen", async () => {
    servePage({
      calmMode: false,
      earnedCount: 1,
      newCount: 0,
      firstStep: null,
      groups: [
        {
          group: "care",
          earned: [item("cutting-rooted", { earnedOn: "2026-05-04" })],
          open: [item("treatment-completed", { nextStep: step("treatment-completed.next") })],
        },
        empty("growth"),
        empty("swapping"),
        empty("collecting"),
      ],
    });
    const earned = await screen.findByRole("region", { name: "Erreicht" });
    const open = screen.getByRole("region", { name: "Noch offen" });
    expect(within(earned).getByText("Steckling bewurzelt")).toBeTruthy();
    expect(within(earned).queryByText("Behandlung abgeschlossen")).toBeNull();
    expect(within(open).getByText("Behandlung abgeschlossen")).toBeTruthy();
    expect(within(open).queryByText("Steckling bewurzelt")).toBeNull();
    // Earned comes first (the order of the server), open follows.
    expect(earned.compareDocumentPosition(open) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // The state is one level below the heading of its group, which is one below the page's title (SG-HEAD-03).
    expect(screen.getByRole("heading", { level: 2, name: "Pflege · 1 von 2" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 3, name: "Erreicht" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 3, name: "Noch offen" })).toBeTruthy();
    // The icon of a section heading is a decoration; the text names the state.
    expect(earned.querySelector("h3 svg")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("US-ACH-02 the group heading counts earned of all, e.g. Pflege · 2 von 3", async () => {
    servePage({
      calmMode: false,
      earnedCount: 2,
      newCount: 0,
      firstStep: null,
      groups: [
        {
          group: "care",
          earned: [
            item("cutting-rooted", { earnedOn: "2026-05-04" }),
            item("treatment-completed", { earnedOn: "2026-06-01" }),
          ],
          open: [item("through-dormancy", { nextStep: step("through-dormancy.next") })],
        },
        {
          group: "growth",
          earned: [],
          open: [
            item("first-measurement-photo", { nextStep: step("first-measurement-photo.next") }),
            item("healthy-for-a-year", { nextStep: step("healthy-for-a-year.next") }),
          ],
        },
        {
          group: "swapping",
          earned: [],
          open: [item("first-handover", { nextStep: step("first-handover.next") })],
        },
        empty("collecting"),
      ],
    });
    // Every group has its section with the same count in its heading (SG-LIST-08).
    for (const name of ["Pflege · 2 von 3", "Wachstum · 0 von 2", "Tauschen · 0 von 1"])
      expect(await screen.findByRole("heading", { level: 2, name })).toBeTruthy();
    // No chips stand above the sections (SG-LIST-06, issue 2784): the groups are headings, not buttons.
    expect(screen.queryByRole("group", { name: "Zur Gruppe springen" })).toBeNull();
    expect(screen.queryByRole("button", { name: /\d+ von \d+/ })).toBeNull();
  });

  it("US-ACH-02 a new account's group heading reads 0 von 3 and shows no section Erreicht, only the open ones", async () => {
    const open = (ids: string[]) => ids.map((id) => item(id, { nextStep: step(`${id}.next`) }));
    servePage({
      calmMode: false,
      earnedCount: 0,
      newCount: 0,
      firstStep: step("first-measurement-photo.next"),
      groups: [
        {
          group: "care",
          earned: [],
          open: open(["cutting-rooted", "treatment-completed", "through-dormancy"]),
        },
        {
          group: "growth",
          earned: [],
          open: open(["first-measurement-photo", "healthy-for-a-year"]),
        },
        { group: "swapping", earned: [], open: open(["first-handover"]) },
        empty("collecting"),
      ],
    });
    // The heading carries the fact (SG-LIST-07): no empty "Erreicht" section, no line that repeats the count.
    expect(await screen.findByRole("heading", { level: 2, name: "Pflege · 0 von 3" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: /Erreicht/ })).toBeNull();
    expect(screen.queryByRole("heading", { name: /Erreicht/ })).toBeNull();
    expect(
      within(screen.getAllByRole("region", { name: "Noch offen" })[0] as HTMLElement).getByText(
        "Steckling bewurzelt",
      ),
    ).toBeTruthy();
  });

  it("US-ACH-02 a group with everything earned shows no section Noch offen, only Erreicht", async () => {
    servePage({
      calmMode: false,
      earnedCount: 1,
      newCount: 0,
      firstStep: null,
      groups: [
        { group: "care", earned: [item("cutting-rooted", { earnedOn: "2026-05-04" })], open: [] },
        empty("growth"),
        empty("swapping"),
        empty("collecting"),
      ],
    });
    const earned = await screen.findByRole("region", { name: "Erreicht" });
    expect(within(earned).getByText("Steckling bewurzelt")).toBeTruthy();
    expect(screen.queryByRole("region", { name: /Noch offen/ })).toBeNull();
    expect(screen.queryByRole("heading", { name: /Noch offen/ })).toBeNull();
    // The existing line for a group that is complete stays (US-ACH-02).
    expect(document.body.textContent).toContain("Du hast alle Erfolge dieser Liste erreicht.");
  });

  it("US-ACH-02 the group Sammeln links to the Pokédex and shows no achievements of its own", async () => {
    servePage({ calmMode: false, earnedCount: 0, firstStep: null, groups: [empty("collecting")] });
    expect((await screen.findByRole("link", { name: "Pokédex" })).getAttribute("href")).toBe(
      "/collection?view=species",
    );
    expect(screen.queryByRole("button", { name: /^Sammeln/ })).toBeNull();
  });

  it("US-QS-32 issue 2017 an account with plants and no achievement sees its first step as one row that opens the plants", async () => {
    serve(
      {
        calmMode: false,
        earnedCount: 0,
        firstStep: step("first-measurement-photo.next"),
        groups: [empty("care")],
      },
      <p>Notiz zur ersten Pflanze</p>,
    );
    const row = await screen.findByRole("link", {
      name: /Miss eine Pflanze und füge der Messung ein Foto hinzu\./,
    });
    expect(row.getAttribute("href")).toBe("/collection?view=plants");
    expect(row.querySelector("svg.lucide-chevron-right")).not.toBeNull();
    expect(screen.getByRole("heading", { name: "Dein erster Schritt" })).toBeTruthy();
    expect(screen.queryByText("Notiz zur ersten Pflanze")).toBeNull();
  });

  it("US-QS-32 issue 2017 · US-ACH-02 an account without a plant sees the note of the first plant in place of the step, and no measuring step", async () => {
    serve(
      {
        calmMode: false,
        earnedCount: 0,
        firstStep: step("first-measurement-photo.next"),
        groups: [
          {
            group: "care",
            earned: [],
            open: [item("through-dormancy", { missing: "no_specimen", nextStep: step("x.next") })],
          },
        ],
      },
      <p>Notiz zur ersten Pflanze</p>,
    );
    expect(await screen.findByText("Notiz zur ersten Pflanze")).toBeTruthy();
    expect(document.body.textContent).not.toContain("Miss eine Pflanze");
    expect(screen.queryByText(/Dein erster Schritt/)).toBeNull();
  });

  it("US-QS-32 issue 2018 the plant of an earned achievement opens that plant's own page, the whole row is the target", async () => {
    servePage({
      calmMode: false,
      earnedCount: 2,
      newCount: 0,
      firstStep: null,
      groups: [
        {
          group: "care",
          earned: [
            item("cutting-rooted", {
              earnedOn: "2026-05-04",
              specimenId: "p 7",
              specimenName: "Porzellanblume – Steckling",
            }),
            item("first-handover", { earnedOn: "2026-04-01" }),
          ],
          open: [],
        },
        empty("growth"),
        empty("swapping"),
        empty("collecting"),
      ],
    });
    const link = await screen.findByRole("link", { name: /Steckling bewurzelt/ });
    expect(link.getAttribute("href")).toBe("/collection/plant/p%207");
    expect(link.textContent).toContain("Erreicht am 04.05.2026 mit Porzellanblume – Steckling");
    expect(link.querySelector("svg.lucide-chevron-right")).not.toBeNull();
    // An achievement without a plant has no link (US-QS-32): nothing to open.
    expect(screen.queryByRole("link", { name: /Erste Übergabe/ })).toBeNull();
    expect(screen.getByText("Erste Übergabe")).toBeTruthy();
  });

  it("US-QS-32 issue 2018 an account without a plant reads Du hast noch keine Pflanze. under the rest phase, and one noun for the treatment", async () => {
    servePage({
      calmMode: false,
      earnedCount: 0,
      newCount: 0,
      firstStep: null,
      groups: [
        {
          group: "care",
          earned: [],
          open: [
            item("treatment-completed", {
              nextStep: step("treatment-completed.next"),
              missing: "no_treatment",
            }),
            item("through-dormancy", {
              nextStep: step("through-dormancy.next"),
              missing: "no_specimen",
            }),
          ],
        },
        empty("growth"),
        empty("swapping"),
        empty("collecting"),
      ],
    });
    await screen.findByText("Eine Ruhephase gemeinsam überstanden");
    expect(document.body.textContent).toContain("Du hast noch keine Pflanze.");
    expect(document.body.textContent).not.toContain("Fangdatum");
    // Title, step and reason of the treatment name one thing: Behandlung, never Kur (SG-COPY-03).
    expect(document.body.textContent).toContain("Behandlung abgeschlossen");
    expect(document.body.textContent).toContain("Es gibt noch keine Behandlung.");
    expect(document.body.textContent).not.toMatch(/\bKur\b/);
  });

  it("US-ACH-02 no percentage, no score, no comparison with others is shown", async () => {
    servePage({ calmMode: false, earnedCount: 0, firstStep: null, groups: [empty("care")] });
    await screen.findByRole("heading", { name: /^Pflege/ });
    expect(document.body.textContent).not.toMatch(/%|Punkte|Rang \d|seltener/);
  });

  it("US-QS-17 the row Erfolge leads to its page and names the count", async () => {
    serve({
      calmMode: false,
      earnedCount: 1,
      newCount: 0,
      firstStep: null,
      groups: [{ group: "care", earned: [item("cutting-rooted")], open: [] }],
    });
    const row = await screen.findByRole("link", { name: /^Erfolge/ });
    expect(row.getAttribute("href")).toBe("/account/achievements/earned");
    expect(row.textContent).toContain("1 erreicht");
  });

  it("US-ACH-08 · US-QS-17 in calm mode the page says why nothing is shown and leads to the switch", async () => {
    servePage({ calmMode: true });
    const link = await screen.findByRole("link", { name: "Zu den Einstellungen" });
    expect(link.getAttribute("href")).toBe("/account/settings");
  });

  it("US-ACH-08 in calm mode nothing of the overview is shown", async () => {
    serve({ calmMode: true });
    await vi.waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());
    expect(screen.queryByRole("list")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("US-ACH-03 new achievements in the overview", () => {
  const withNew = (isNew: boolean) => ({
    calmMode: false,
    earnedCount: 1,
    newCount: isNew ? 1 : 0,
    firstStep: null,
    groups: [
      {
        group: "care",
        earned: [item("cutting-rooted", { earnedOn: "2026-05-04", isNew })],
        open: [],
      },
      empty("growth"),
      empty("swapping"),
      empty("collecting"),
    ],
  });

  it("US-ACH-03 · #3222 one new achievement is told in the singular, both sentences", async () => {
    serve(withNew(true));
    expect(
      await screen.findByText("1 neuer Erfolg. Er steht in den Erfolgen mit „neu“ markiert."),
    ).toBeTruthy();
  });

  it("US-ACH-03 marks a new achievement with text and 'Als gesehen markieren' writes the seen state with its id", async () => {
    servePage(withNew(true), true);
    expect((await screen.findAllByText(/\(neu\)/)).length).toBe(1);
    expect(screen.getByText(/1 neuer Erfolg/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Als gesehen markieren" }));
    await waitFor(() => {
      const post = vi
        .mocked(fetch)
        .mock.calls.find(([, init]) => (init as RequestInit | undefined)?.method === "POST");
      expect(JSON.parse(String((post?.[1] as RequestInit).body))).toMatchObject({
        achievements: ["cutting-rooted"],
      });
    });
  });

  it("US-QS-32 · SG-STATE-03 a refused 'Als gesehen markieren' is the error notice with its mark, under the notice", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (_url, init) =>
        init?.method === "POST"
          ? response(500, { error: { code: "internal", text: "x" } })
          : response(200, withNew(true)),
      ),
    );
    render(
      <MemoryRouter>
        <AchievementsOverviewSection api="http://api" token={token} />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Als gesehen markieren" }));
    const alert = await screen.findByRole("alert");
    expect(hasErrorMark(alert)).toBe(true);
    expect(screen.getByRole("status").contains(alert)).toBe(false);
  });

  it("US-ACH-03 an achievement that is not new carries no mark and no 'Als gesehen markieren'", async () => {
    servePage(withNew(false), true);
    await screen.findByText("Steckling bewurzelt");
    expect(screen.queryByText(/\(neu\)/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Als gesehen markieren" })).toBeNull();
  });
});

describe("US-QS-32 · SG-BTN-01 the achievements overview: no outline button (FX-39 sweep 4)", () => {
  it("US-QS-32 · SG-BTN-01 'Als gesehen markieren' is the one tinted button of the notice, without a border", async () => {
    serve({
      calmMode: false,
      earnedCount: 1,
      newCount: 1,
      firstStep: null,
      groups: [
        { group: "care", earned: [item("cutting-rooted", { isNew: true })], open: [] },
        empty("growth"),
        empty("swapping"),
        empty("collecting"),
      ],
    });
    const mark = await screen.findByRole("button", { name: "Als gesehen markieren", hidden: true });
    expect(isTinted(mark)).toBe(true);
    expect(hasOwnBorder(mark)).toBe(false);
  });
});

describe("US-QS-15 the achievement rows are one group", () => {
  function withRow(answer: () => Promise<Response>) {
    vi.stubGlobal("fetch", vi.fn<typeof fetch>(answer));
    render(
      <MemoryRouter>
        <AchievementsOverviewSection api="http://api" token={token}>
          <button type="button">Weitere Zeile</button>
        </AchievementsOverviewSection>
      </MemoryRouter>,
    );
    return screen.getByRole("button", { name: "Weitere Zeile" }).parentElement as HTMLElement;
  }

  it("US-QS-15 SG-SHAPE-03 the loading row and the other rows share one group", async () => {
    const group = withRow(() => new Promise<Response>(() => undefined));
    expect(group.className.split(" ")).toContain("not-flat:rounded-card");
    expect(group.contains(await screen.findByRole("status"))).toBe(true);
  });

  it("US-QS-15 SG-SHAPE-06 a failed read stands above the group, not as a card inside it", async () => {
    const group = withRow(() => response(400, {}));
    const retry = await screen.findByRole("button", { name: "Erneut versuchen" });
    expect(group.contains(retry)).toBe(false);
    expect(screen.getByRole("button", { name: "Weitere Zeile" })).toBeTruthy();
  });
});
