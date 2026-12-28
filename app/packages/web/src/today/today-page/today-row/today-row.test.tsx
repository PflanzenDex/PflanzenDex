// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { TodayItem } from "@pflanzendex/core";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import { FeaturesProvider } from "@/shared/data";
import { GroupedList } from "@/shared/lists/grouped-list/grouped-list";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { RouteFocus } from "@/shared/platform/routing/route-focus/route-focus";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { TodayRow } from "./today-row";

afterEach(cleanup);

const wrap = (ui: React.ReactNode) => <MemoryRouter>{ui}</MemoryRouter>;

const item = (over: Partial<TodayItem>): TodayItem => ({
  id: "phase:1",
  kind: "phase_deviation",
  specimenId: "1",
  specimenName: "Monstera",
  text: "„Monstera“ steht nicht am Soll-Standort der Pflegephase.",
  nextAction: "Stelle die Pflanze um.",
  target: "care_phases",
  ...over,
});

describe("US-QS-32 a task row of Heute is one row with its whole target (SG-TOUCH-02, F-0110)", () => {
  it("US-QS-32 a row that opens a view is one link named by its visible text, with its address and a chevron", () => {
    render(
      wrap(
        <GroupedList>
          <TodayRow item={item({})} />
        </GroupedList>,
      ),
    );
    const link = screen.getByRole("link", {
      name: "Abweichung „Monstera“ steht nicht am Soll-Standort der Pflegephase.",
    });
    expect(link.getAttribute("href")).toBe("/collection?view=plants&group=phase");
    expect(link.querySelector("svg")).not.toBeNull();
    expect(link.querySelector("button")).toBeNull();
  });

  it("US-QS-32 · F-0021 'Prüfung fällig' leads to that lamp in Geräte and 'Nachschub' to the wishlist, both as links without an outlined button", () => {
    render(
      wrap(
        <GroupedList>
          <TodayRow
            item={item({
              id: "equipment-check:1",
              kind: "equipment_check_due",
              specimenId: null,
              specimenName: null,
              text: "Regallampe 40 W wurde noch nie geprüft.",
              target: "equipment",
            })}
          />
          <TodayRow
            item={item({
              id: "buffer:z4",
              kind: "buffer_low",
              specimenId: null,
              specimenName: null,
              text: "Zone 4 braucht Nachschub (1 offener Kandidat).",
              target: "wishlist",
            })}
          />
        </GroupedList>,
      ),
    );
    // keepTogether joins "40 W" and "Zone 4" with no-break spaces, which the names keep (\s matches them).
    const check = screen.getByRole("link", {
      name: /^Prüfung fällig\s+Regallampe\s+40\s+W wurde noch nie geprüft\.$/,
    });
    expect(check.getAttribute("href")).toBe("/collection/device/1");
    const stock = screen.getByRole("link", {
      name: /^Nachschub\s+Zone\s+4 braucht Nachschub \(1 offener Kandidat\)\.$/,
    });
    expect(stock.getAttribute("href")).toBe("/collection?view=wishlist");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("US-QS-32 FX-41.3 'Angaben fehlen' is a link to the page Fehlt noch, with a chevron and no button or dialog", () => {
    render(
      wrap(
        <GroupedList>
          <TodayRow
            item={item({
              id: "hint:2:standort",
              kind: "specimen_incomplete",
              text: "„Zeder“ hat noch keinen Standort.",
              target: "hints",
            })}
          />
        </GroupedList>,
      ),
    );
    const link = screen.getByRole("link", {
      name: "Angaben fehlen „Zeder“ hat noch keinen Standort.",
    });
    expect(link.getAttribute("href")).toBe("/today/hints");
    expect(link.getAttribute("aria-haspopup")).toBeNull();
    expect(link.querySelector("svg")).not.toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("US-QS-18 FX-41.3 a row to a page of Heute opens it pushed: Back returns to the row, and the focus follows", async () => {
    setViewportWidth(360);
    function Page() {
      const navigate = useNavigate();
      return (
        <>
          <h1>Fehlt noch</h1>
          <button type="button" onClick={() => void navigate(-1)}>
            Zurück
          </button>
        </>
      );
    }
    render(
      <AnnouncerProvider>
        <MemoryRouter initialEntries={["/today"]}>
          <main id="inhalt" tabIndex={-1}>
            <RouteFocus titleOf={() => "Heute"} />
            <Routes>
              <Route
                path="/today"
                element={
                  <GroupedList>
                    <TodayRow
                      item={item({
                        id: "hint:2:standort",
                        kind: "specimen_incomplete",
                        text: "„Zeder“ hat noch keinen Standort.",
                        target: "hints",
                      })}
                    />
                  </GroupedList>
                }
              />
              <Route path="/today/hints" element={<Page />} />
            </Routes>
          </main>
        </MemoryRouter>
      </AnnouncerProvider>,
    );
    const row = screen.getByRole("link", {
      name: "Angaben fehlen „Zeder“ hat noch keinen Standort.",
    });
    await userEvent.click(row);
    expect(await screen.findByRole("heading", { name: "Fehlt noch" })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Zurück" }));
    expect(await screen.findByRole("link", { name: /Angaben fehlen/ })).toBeTruthy();
  });

  it("US-QS-18 a most urgent treatment is the amber row, and its chip names the overdue count", () => {
    render(
      wrap(
        <GroupedList>
          <TodayRow
            item={item({
              id: "treatment:1",
              kind: "treatment_overdue",
              text: "„Aloe“: Läuse – überfällig seit 10 Tagen.",
              target: "treatments",
            })}
          />
        </GroupedList>,
      ),
    );
    // The chip joins "10" and "Tage" with a no-break space; the name keeps it, and \s matches it.
    const row = screen.getByRole("link", { name: /^10\s+Tage überfällig „Aloe“: Läuse\.$/ });
    expect(row.className).toContain("bg-warning");
    expect(row.className).not.toContain("hover:bg-muted");
  });

  it("US-QS-32 the date is the trailing value of the row, and no date is shown when none is given", () => {
    const { unmount } = render(
      wrap(
        <GroupedList>
          <TodayRow item={item({})} date="10.10.2026" />
        </GroupedList>,
      ),
    );
    expect(within(screen.getByRole("link")).getByText("Stand: 10.10.2026")).toBeTruthy();
    unmount();
    render(
      wrap(
        <GroupedList>
          <TodayRow item={item({})} />
        </GroupedList>,
      ),
    );
    expect(screen.queryByText(/Stand:/)).toBeNull();
  });

  it("US-QS-32 a row of a scrolling list is bare: the list wraps it, so it is no list item of its own", () => {
    render(
      wrap(
        <ul>
          <li>
            <TodayRow item={item({})} bare />
          </li>
        </ul>,
      ),
    );
    const outer = screen.getByRole("listitem");
    expect(outer.querySelector("li")).toBeNull();
    expect(within(outer).getByRole("link")).toBeTruthy();
  });

  it("US-QS-18 Q-39 the most urgent treatment is a plain row: one link, no action inside it and no card around it (issue 1875)", () => {
    render(
      wrap(
        <GroupedList>
          <TodayRow
            item={item({
              id: "treatment:1",
              kind: "treatment_overdue",
              text: "„Aloe“: Läuse – überfällig seit 10 Tagen.",
              target: "treatments",
            })}
          />
        </GroupedList>,
      ),
    );
    expect(screen.queryByRole("button")).toBeNull();
    const row = screen.getByRole("link");
    expect(row.getAttribute("href")).toBe("/today/treatments");
    expect(row.parentElement?.tagName).toBe("LI");
  });
});

describe("US-QS-32 · SG-LIST-01 the rows of the further tasks are dense, the row of Jetzt dran is not (issue 1854)", () => {
  it("US-QS-32 · SG-LIST-01 a row of a list of its own has 8 px above and below, so two rows fit the first screen at 360 x 640", () => {
    render(
      wrap(
        <ul>
          <li>
            <TodayRow item={item({})} bare />
          </li>
        </ul>,
      ),
    );
    const link = screen.getByRole("link");
    expect(link.className).toContain("py-2");
    expect(link.className).not.toContain("py-3");
  });

  it("US-QS-32 · SG-LIST-01 a row inside a group of its own (Jetzt dran) keeps its 12 px", () => {
    render(
      wrap(
        <GroupedList>
          <TodayRow item={item({})} />
        </GroupedList>,
      ),
    );
    expect(screen.getByRole("link").className).toContain("py-3");
  });
});

describe("US-QS-32 · F-0072 · F-0024 the text of a task is whole, and each fact stands once on a row", () => {
  const due = item({
    id: "treatment:1",
    kind: "treatment_due",
    text: "„Aloe“: Läuse – heute fällig.",
    target: "treatments",
  });

  it("US-QS-32 · F-0072 a treatment that is due today says 'Heute fällig' once: in the chip, not again in the line", () => {
    render(
      wrap(
        <GroupedList>
          <TodayRow item={due} />
        </GroupedList>,
      ),
    );
    const row = screen.getByRole("link", { name: /Heute fällig/ });
    expect(row.textContent).toBe("Heute fällig „Aloe“: Läuse.");
    expect((row.textContent ?? "").match(/fällig/gi)).toHaveLength(1);
  });

  it("US-QS-32 · F-0024 · SG-TYPE-05 the sentence of the most urgent treatment wraps to two lines and more, it is never cut after two", () => {
    render(
      wrap(
        <GroupedList>
          <TodayRow
            item={item({
              id: "treatment:1",
              kind: "treatment_overdue",
              text: "„Aloe“: Läuse – überfällig seit 10 Tagen.",
              target: "treatments",
            })}
          />
        </GroupedList>,
      ),
    );
    const sentence = screen.getByText(/Aloe/);
    expect(sentence.className).not.toContain("line-clamp");
    expect(sentence.className).not.toContain("truncate");
  });

  it("US-QS-32 · F-0030 · SG-TYPE-07 a zone and its number, a number and its noun stay together on the row of a task", () => {
    render(
      wrap(
        <GroupedList>
          <TodayRow
            item={item({
              id: "buffer:z2",
              kind: "buffer_low",
              specimenId: null,
              specimenName: null,
              text: "Zone 2 braucht Nachschub (1\u00a0offener Wunsch).",
              target: "wishlist",
            })}
          />
        </GroupedList>,
      ),
    );
    expect(screen.getByRole("link").textContent).toContain("Zone\u00a02 braucht");
    expect(screen.getByRole("link").textContent).toContain("1\u00a0offener");
  });
});

/** A buffer warning without an undecided species; `BUFFER` has one, so Discover has something to show. */
const BUFFER_ALONE = item({
  id: "buffer:z4",
  kind: "buffer_low",
  specimenId: null,
  specimenName: null,
  text: "Zone 4 braucht Nachschub (1 offener Kandidat).",
  target: "wishlist",
});
const BUFFER: TodayItem = { ...BUFFER_ALONE, discoverZone: 4 };

const inList = (ui: React.ReactNode) => wrap(<GroupedList>{ui}</GroupedList>);

describe("US-WUN-02 US-ENT-07 a buffer warning with an undecided species offers Entdecken beside its row", () => {
  it("US-WUN-02 the action is named for its zone and opens Discover filtered to it; the row still opens the wishlist", () => {
    render(inList(<TodayRow item={BUFFER} />));
    const discover = screen.getByRole("link", { name: "Entdecken für Zone 4" });
    expect(discover.textContent).toBe("Entdecken");
    expect(discover.getAttribute("href")).toBe("/discover?view=suggestions&zone=4");
    const row = screen.getByRole("link", { name: /^Nachschub\s+Zone\s+4 braucht Nachschub/ });
    expect(row.getAttribute("href")).toBe("/collection?view=wishlist");
    // Two targets side by side, neither inside the other, and the action is the row's one trailing element (SG-LIST-03).
    expect(row.contains(discover)).toBe(false);
    expect(discover.closest("a[href='/collection?view=wishlist']")).toBeNull();
    expect(row.querySelector("svg")).toBeNull();
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
  });

  it("US-WUN-02 a row of the further tasks offers the same action and is no list item of its own", () => {
    render(wrap(<TodayRow item={BUFFER} bare />));
    expect(screen.getByRole("link", { name: "Entdecken für Zone 4" }).getAttribute("href")).toBe(
      "/discover?view=suggestions&zone=4",
    );
    expect(screen.getAllByRole("link")).toHaveLength(2);
    expect(screen.queryByRole("listitem")).toBeNull();
  });

  it("US-WUN-02 without an undecided species the row has the action to the wishlist only, with its chevron (P-08)", () => {
    render(inList(<TodayRow item={BUFFER_ALONE} />));
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0]?.getAttribute("href")).toBe("/collection?view=wishlist");
    expect(links[0]?.querySelector("svg")).not.toBeNull();
  });

  it("US-WUN-02 US-ONB-09 no action while the keeper has switched the suggestions off (P-12)", () => {
    for (const off of ["discover", "wishlist"]) {
      render(
        <FeaturesProvider features={{ [off]: false }}>
          {inList(<TodayRow item={BUFFER} />)}
        </FeaturesProvider>,
      );
      expect(screen.queryByRole("link", { name: "Entdecken für Zone 4" })).toBeNull();
      expect(screen.getAllByRole("link")).toHaveLength(1);
      cleanup();
    }
  });
});

describe("US-QS-04 a conspicuous plant offers Behandlung planen beside its row", () => {
  const CONSPICUOUS = item({
    id: "conspicuous:e1",
    kind: "measurement_conspicuous",
    specimenId: "e1",
    specimenName: "Aloe",
    text: "„Aloe“: Die letzte Messung war auffällig. Plane eine Behandlung oder eine Beobachtung.",
    target: "treatments",
  });

  it("US-QS-04 the row has the state word, the plant and the text; it opens the plant, the action opens the plan for it", () => {
    render(inList(<TodayRow item={CONSPICUOUS} />));
    const row = screen.getByRole("link", { name: /^Auffällig/ });
    expect(row.textContent).toBe(
      "Auffällig „Aloe“: Die letzte Messung war auffällig. Plane eine Behandlung oder eine Beobachtung.",
    );
    expect(row.getAttribute("href")).toBe("/collection/plant/e1");
    const plan = screen.getByRole("link", { name: "Behandlung planen für Aloe" });
    expect(plan.textContent).toBe("Behandlung planen");
    expect(plan.getAttribute("href")).toBe("/today/treatments?sheet=plan&planfor=e1");
    expect(row.contains(plan)).toBe(false);
    // The action is the row's one trailing element, so the row has no chevron (SG-LIST-03).
    expect(row.querySelector("svg")).toBeNull();
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
  });

  it("US-QS-04 a row of the further tasks has the same action and is no list item of its own", () => {
    render(wrap(<TodayRow item={CONSPICUOUS} bare />));
    expect(screen.getAllByRole("link")).toHaveLength(2);
    expect(screen.queryByRole("listitem")).toBeNull();
  });
});

describe("US-QS-04 · P-10 a task of a newer server that this version does not know", () => {
  const unknown = (over: object) =>
    item({ kind: "newer_kind", text: "Neue Aufgabe.", ...over } as never);

  it("US-QS-04 · P-10 an unknown kind shows as a general hint with its text and still opens its target", () => {
    render(inList(<TodayRow item={unknown({ target: "hints" })} />));
    const row = screen.getByRole("link", { name: "Hinweis Neue Aufgabe." });
    expect(row.getAttribute("href")).toBe("/today/hints");
  });

  it("US-QS-04 · P-10 with an unknown target too the row shows its text and is no link", () => {
    render(inList(<TodayRow item={unknown({ target: "newer_target" })} />));
    expect(screen.getByRole("listitem").textContent).toContain("Neue Aufgabe.");
    expect(screen.queryByRole("link")).toBeNull();
  });
});
