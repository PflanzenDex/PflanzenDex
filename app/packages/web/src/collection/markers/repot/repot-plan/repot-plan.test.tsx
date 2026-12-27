// @vitest-environment jsdom
import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { UNKNOWN_SHEET_CAP_MS } from "@/shared/patterns/responsive/layer-sheet/layer-host/layer-host";
import { discardInput } from "@/shared/patterns/responsive/unsaved-input-dialog/unsaved-input-dialog.test-helpers";
import { filledIn, isPlain, isTinted } from "@/shared/ui/button.roles";
import { openPlant, openTab } from "../../../specimens/tests/plants-test-helpers";
import {
  fakeRepotServer,
  planReads,
  renderCollection,
  router,
  type Post,
} from "./repot-test-helpers/repot-test-helpers";
import { factRows } from "@/shared/testing/fact-rows";
import {
  expectInactiveOffline,
  goOffline,
  goOnline,
  OFFLINE_REASON,
} from "@/shared/testing/network-state";

// US-BES-19: the part "Umtopfen" of the plant layer's tab Pflege, through what the keeper sees: the hints with their
// reason and source, the season, the pots, the observations on one line, and the layer that ticks them. The fake server
// keeps the observations between the reads and the writes.
beforeAll(() => {
  Element.prototype.setPointerCapture ??= () => undefined;
  Element.prototype.releasePointerCapture ??= () => undefined;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  cleanup();
});

/**
 * Opens the tab Pflege of the plant and lets its plan answer: the plan is read with the tab, and the tab shows the answer
 * (the loading line of the section Umtopfen is gone) before the test looks at it. No fixed pause (issue 2955).
 */
async function openPflege() {
  await openPlant("Bogenhanf");
  await openTab("Pflege");
  await waitFor(() => expect(planReads().length).toBeGreaterThan(0));
  await waitFor(() => expect(screen.queryByText("Umtopfen wird geladen …")).toBeNull());
}

/** The headings of the sections of "Pflege", in their order: one scrolling tab, no second segmented control (Q11). */
const sectionsOf = () => screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);

/** The section "Freie Töpfe" (a section of the tab of its own, after "Umtopfen"), or null while it is not offered. */
const freePots = () => screen.queryByRole("region", { name: "Freie Töpfe" });

/**
 * Opens the tab Pflege and returns the section "Umtopfen", once the plan has loaded. Without the section (the repot planner
 * switched off) it returns null.
 */
async function openPlan(): Promise<HTMLElement | null> {
  await openPflege();
  return screen.queryByRole("region", { name: "Umtopfen" });
}

/**
 * Opens the page "Beobachtungen" from the part with its action "Beobachtungen notieren" (US-BES-19, US-QS-32). The page holds
 * the three observations; the part is not shown while the page is open, so the page is queried from the screen.
 */
async function openSigns(section: HTMLElement): Promise<HTMLElement> {
  await userEvent.click(within(section).getByRole("link", { name: "Beobachtungen notieren" }));
  const heading = await screen.findByRole("heading", { level: 1, name: "Beobachtungen" });
  return heading.closest("section") as HTMLElement;
}

const posts = (all: Post[]) => all.filter((p) => p.path === "/specimens/e1/repot-signs");

describe("US-BES-19 the plant layer shows the repot plan as the part Umtopfen of the tab Pflege", () => {
  it("US-BES-19 · US-QS-32 · Q11 the tab Pflege shows Umtopfen as the last of its sections, without a second segmented control", async () => {
    fakeRepotServer();
    renderCollection();
    await openPlan();
    // The sections of the care module ("Behandlungen", "Pflegephase") are slots, which this page does not wire.
    expect(sectionsOf()).toEqual(["Pflegeprofil", "Umtopfen", "Freie Töpfe"]);
    expect(screen.queryByRole("group", { name: "Teile der Pflege" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Pflegeprofil", pressed: true })).toBeNull();
  });

  it("US-BES-19 without a hint it says there is no reason to repot and shows the day of the last repot", async () => {
    fakeRepotServer();
    renderCollection();
    const section = within((await openPlan()) as HTMLElement);
    expect(section.getByText("Gerade kein Grund zum Umtopfen.")).toBeTruthy();
    expect(section.getByText("Zuletzt umgetopft: 05.03.2026")).toBeTruthy();
    expect(section.getByRole("button", { name: "Umtopfen eintragen" })).toBeTruthy();
  });

  it("US-BES-19 an interval hint names the months since the last repot and the general starting value (P-08)", async () => {
    fakeRepotServer({
      plan: {
        lastRepot: "2024-10-01",
        hints: [{ reason: "interval", monthsAgo: 25, source: "general_starting_value" }],
        seasonAdvice: "spring",
        phase: "dormancy",
      },
    });
    renderCollection();
    const section = within((await openPlan()) as HTMLElement);
    expect(section.getByText("Seit 25 Monaten nicht umgetopft.")).toBeTruthy();
    expect(section.getByText("Allgemeiner Richtwert: alle 24 Monate umtopfen.")).toBeTruthy();
    expect(section.getByText("Zuletzt umgetopft: 01.10.2024")).toBeTruthy();
  });

  it("US-QS-32 · SG-FMT-01 · #2151 a repot within 7 days reads relative in the plan", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date("2026-11-04T10:00:00"));
    fakeRepotServer({ plan: { lastRepot: "2026-11-03" } });
    renderCollection();
    const section = within((await openPlan()) as HTMLElement);
    expect(section.getByText("Zuletzt umgetopft: gestern")).toBeTruthy();
  });

  it("US-QS-32 · #1967 F-0196 · Q14 the signs are told once, each with its day: no joined line repeats them", async () => {
    fakeRepotServer({
      plan: {
        hints: [
          { reason: "roots_out", tickedOn: "2026-11-13", source: "keeper_observation" },
          { reason: "dries_fast", tickedOn: "2026-11-13", source: "keeper_observation" },
          { reason: "tips_over", tickedOn: "2026-11-13", source: "keeper_observation" },
        ],
      },
    });
    renderCollection();
    const section = within((await openPlan()) as HTMLElement);
    for (const sign of ["Wurzeln aus dem Topf", "Erde trocknet zu schnell", "Pflanze kippt"])
      expect(section.getAllByText((text) => text.includes(sign))).toHaveLength(1);
    expect(section.queryByText(/^Beobachtungen: /)).toBeNull();
    const noted = within(section.getByRole("region", { name: "Beobachtungen" }));
    expect(noted.getAllByRole("listitem")).toHaveLength(3);
    // The signs are the reasons: no line says there is none, and no list of hints repeats them.
    expect(section.queryByText("Gerade kein Grund zum Umtopfen.")).toBeNull();
    expect(section.queryByRole("list", { name: "Hinweise zum Umtopfen" })).toBeNull();
  });

  it("US-BES-19 · SG-FMT-01 a sign noted within 7 days names its day relatively", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date("2026-11-04T10:00:00"));
    fakeRepotServer({
      plan: {
        hints: [{ reason: "roots_out", tickedOn: "2026-11-02", source: "keeper_observation" }],
      },
    });
    renderCollection();
    const section = within((await openPlan()) as HTMLElement);
    const noted = within(section.getByRole("region", { name: "Beobachtungen" }));
    expect(noted.getByText("Wurzeln aus dem Topf")).toBeTruthy();
    expect(noted.getByText("vor 2 Tagen")).toBeTruthy();
  });

  it("US-BES-19 in dormancy the hint suggests repotting in spring, and an unknown phase says so (P-09)", async () => {
    fakeRepotServer({
      plan: {
        hints: [{ reason: "tips_over", tickedOn: "2026-11-02", source: "keeper_observation" }],
        seasonAdvice: "spring",
        phase: "dormancy",
      },
    });
    renderCollection();
    const section = within((await openPlan()) as HTMLElement);
    expect(section.getByText("Die Pflanze ruht gerade. Besser im Frühjahr umtopfen.")).toBeTruthy();
  });

  it("US-BES-19 with an unknown care phase the hint says that spring is the safest time (P-08)", async () => {
    fakeRepotServer({
      plan: {
        hints: [{ reason: "dries_fast", tickedOn: "2026-11-02", source: "keeper_observation" }],
        seasonAdvice: "phase_unknown",
        phase: null,
      },
    });
    renderCollection();
    const section = within((await openPlan()) as HTMLElement);
    expect(
      section.getByText("Die Pflegephase ist unbekannt. Im Frühjahr umzutopfen ist am sichersten."),
    ).toBeTruthy();
  });

  it("US-BES-19 a plant without a known repot day says so and shows no time hint (P-08)", async () => {
    fakeRepotServer({ plan: { lastRepot: null, hints: [] } });
    renderCollection();
    const section = within((await openPlan()) as HTMLElement);
    expect(section.getByText("Zuletzt umgetopft: unbekannt")).toBeTruthy();
    expect(section.queryByText(/Seit .* nicht umgetopft/)).toBeNull();
  });

  it("US-BES-19 the current pot shows its size, or that the size is unknown, or that there is none (P-08)", async () => {
    fakeRepotServer({
      plan: { currentPot: { id: "p0", name: "Terrakotta", diameterCm: 12 } },
    });
    renderCollection();
    const section = within((await openPlan()) as HTMLElement);
    expect(section.getByText("Topf: Terrakotta, 12 cm Durchmesser")).toBeTruthy();
  });

  it("US-BES-19 a current pot of unknown size reads Größe unbekannt, no pot reads unbekannt", async () => {
    fakeRepotServer({ plan: { currentPot: { id: "p0", name: "Kunststoff", diameterCm: null } } });
    renderCollection();
    const section = within((await openPlan()) as HTMLElement);
    expect(section.getByText("Topf: Kunststoff, Größe unbekannt")).toBeTruthy();
  });

  it("US-BES-19 without a recorded pot the section says so", async () => {
    fakeRepotServer();
    renderCollection();
    const section = within((await openPlan()) as HTMLElement);
    expect(section.getByText("Topf: unbekannt")).toBeTruthy();
  });

  it("US-BES-19 the free pots are listed with their size in the order the plan gives", async () => {
    fakeRepotServer({
      plan: {
        freePots: [
          { id: "p1", name: "Topf A", diameterCm: 14 },
          { id: "p2", name: "Topf B", diameterCm: null },
        ],
      },
    });
    renderCollection();
    await openPlan();
    const list = within(freePots() as HTMLElement).getByRole("list", { name: "Freie Töpfe" });
    // A size keeps its unit with a non-breaking space (keepTogether, US-QS-15); the test reads it as a plain space.
    const items = within(list)
      .getAllByRole("listitem")
      .map((li) => li.textContent?.replaceAll("\u00a0", " "));
    expect(items).toEqual(["Topf A · 14 cm", "Topf B · Größe unbekannt"]);
  });

  it("US-QS-32 · #1970 F-0199 · SG-HEAD-03 'Freie Töpfe' is a section label at the level of the others, after 'Umtopfen' so its lines are not read as part of a sub-heading", async () => {
    fakeRepotServer();
    renderCollection();
    await openPlan();
    const heading = screen.getByRole("heading", { level: 2, name: "Freie Töpfe" });
    const umtopfen = screen.getByRole("heading", { level: 2, name: "Umtopfen" });
    // The one sub-heading is the group "Beobachtungen" of "Umtopfen"; the label of the pots closes it at its own level.
    const [noted, ...more] = screen.queryAllByRole("heading", { level: 3 });
    expect([noted?.textContent, more.length]).toEqual(["Beobachtungen", 0]);
    expect(noted?.compareDocumentPosition(heading)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(umtopfen.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(
      0,
    );
    // "Beobachtungen" and "Umtopfen eintragen" stand in the section Umtopfen, above the label of the pots.
    const record = screen.getByRole("button", { name: "Umtopfen eintragen" });
    expect(record.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
  });

  it("US-QS-32 · #1970 F-0199 · SG-STATE-01 without a free pot the label 'Freie Töpfe' stays, with one line 'Kein freier Topf.' and the tinted action 'Topf erfassen'", async () => {
    fakeRepotServer();
    renderCollection();
    await openPlan();
    const section = within(freePots() as HTMLElement);
    expect(section.getByText("Kein freier Topf.")).toBeTruthy();
    expect(isTinted(section.getByRole("button", { name: "Topf erfassen" }))).toBe(true);
    // The step stays in the plant: no link leads out to "Geräte", and the old sentence is gone.
    expect(section.queryByRole("link", { name: /Geräte/ })).toBeNull();
    expect(section.queryByText("Kein Topf frei.")).toBeNull();
  });

  it("US-QS-32 · #1970 F-0199 · SG-SHEET-01 'Topf erfassen' opens the sheet 'Topf erfassen' (?sheet=new-pot) with the focus in its first field; saving writes the pot, closes the sheet, and the free pots list it", async () => {
    const sent = fakeRepotServer();
    renderCollection("/collection?view=plants", { where: true });
    await openPlan();
    const section = within(freePots() as HTMLElement);
    await userEvent.click(section.getByRole("button", { name: "Topf erfassen" }));
    const sheet = await screen.findByRole("dialog", { name: "Topf erfassen" });
    // The address follows the sheet a render later than the dialog shows, so it is waited for (issue 2955).
    await waitFor(() => expect(screen.getByTestId("address").textContent).toMatch(/sheet=new-pot/));
    const name = within(sheet).getByLabelText("Name");
    await waitFor(() => expect(document.activeElement).toBe(name));
    await userEvent.type(name, "Terrakotta");
    await userEvent.type(within(sheet).getByLabelText(/Durchmesser/), "14");
    await userEvent.click(within(sheet).getByRole("button", { name: "Topf sichern" }));
    await waitFor(() => expect(section.getByRole("list", { name: "Freie Töpfe" })).toBeTruthy());
    expect(sent.find((p) => p.path === "/equipment")?.body).toMatchObject({
      type: "Pot",
      name: "Terrakotta",
      diameterCm: 14,
    });
    await waitFor(() => expect(section.getByText("Terrakotta · 14 cm")).toBeTruthy());
    // The save closed the sheet: no dialog, no ?sheet= in the address, the plant's page stays. The address clears a
    // render after the dialog closes (issue 2955), so both are waited for.
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Topf erfassen" })).toBeNull());
    await waitFor(() => expect(screen.getByTestId("address").textContent).not.toMatch(/sheet=/));
    expect(screen.getByRole("heading", { level: 1, name: "Bogenhanf" })).toBeTruthy();
  });

  it("US-QS-32 · #1970 · WCAG 2.4.3 after a save the focus ends on the label of the section, also when the plan is read slowly: never on the body or on the button that is gone", async () => {
    fakeRepotServer({ planDelayAfterPotMs: 250 });
    renderCollection();
    await openPlan();
    const plant = screen.getByRole("heading", { level: 1, name: "Bogenhanf" }).closest("section");
    await userEvent.click(
      within(freePots() as HTMLElement).getByRole("button", { name: "Topf erfassen" }),
    );
    const sheet = await screen.findByRole("dialog", { name: "Topf erfassen" });
    await userEvent.type(within(sheet).getByLabelText("Name"), "Terrakotta");
    await userEvent.click(within(sheet).getByRole("button", { name: "Topf sichern" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Topf erfassen" })).toBeNull());
    // While the plan is on its way the button that opened the sheet is still there, and the sheet gave the focus back to it.
    const during = document.activeElement;
    expect(during).not.toBe(document.body);
    expect(plant?.contains(during)).toBe(true);
    // The list shows the pot: the focus is on the label, a defined place of the page.
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole("heading", { level: 2, name: "Freie Töpfe" }),
      ),
    );
    expect(plant?.contains(document.activeElement)).toBe(true);
    expect(document.activeElement?.isConnected).toBe(true);
  });

  it("US-QS-32 · #1970 · SG-BTN-02 · SG-SHEET-04 the sheet has its own bar: 'Abbrechen' plain, 'Topf sichern' the one filled button; the section stays free of a filled button", async () => {
    fakeRepotServer();
    renderCollection();
    await openPlan();
    const region = freePots() as HTMLElement;
    await userEvent.click(within(region).getByRole("button", { name: "Topf erfassen" }));
    const sheet = await screen.findByRole("dialog", { name: "Topf erfassen" });
    const save = within(sheet).getByRole("button", { name: "Topf sichern" });
    expect(filledIn(sheet)).toEqual([save]);
    expect(isPlain(within(sheet).getByRole("button", { name: "Abbrechen" }))).toBe(true);
    expect(filledIn(region)).toEqual([]);
  });

  it("US-QS-32 · #1970 F-0199 a refused pot stays in its sheet with the German text of the code (P-10)", async () => {
    fakeRepotServer({
      potRefusal: { status: 400, body: { error: { code: "input.invalid", text: "Roh" } } },
    });
    renderCollection();
    await openPlan();
    await userEvent.click(
      within(freePots() as HTMLElement).getByRole("button", { name: "Topf erfassen" }),
    );
    const sheet = await screen.findByRole("dialog", { name: "Topf erfassen" });
    await userEvent.type(within(sheet).getByLabelText("Name"), "Terrakotta");
    await userEvent.click(within(sheet).getByRole("button", { name: "Topf sichern" }));
    const alert = await within(sheet).findByRole("alert");
    expect(within(alert).getByText(/Die Eingabe ist ungültig/)).toBeTruthy();
    expect(within(sheet).getByRole("button", { name: "Topf sichern" })).toBeTruthy();
  });

  it("US-QS-32 · #1970 the pot form needs a name; 'Abbrechen' asks before the typed name is dropped (SG-FORM-06), writes nothing and the focus returns to 'Topf erfassen'", async () => {
    const sent = fakeRepotServer();
    renderCollection();
    await openPlan();
    const section = within(freePots() as HTMLElement);
    await userEvent.click(section.getByRole("button", { name: "Topf erfassen" }));
    const sheet = await screen.findByRole("dialog", { name: "Topf erfassen" });
    await userEvent.click(within(sheet).getByRole("button", { name: "Topf sichern" }));
    expect(await within(sheet).findByText("Gib einen Namen ein.")).toBeTruthy();
    await userEvent.type(within(sheet).getByLabelText("Name"), "Terra");
    await userEvent.click(within(sheet).getByRole("button", { name: "Abbrechen" }));
    await discardInput();
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Topf erfassen" })).toBeNull());
    expect(sent.filter((p) => p.path === "/equipment")).toEqual([]);
    await waitFor(() =>
      expect(document.activeElement).toBe(section.getByRole("button", { name: "Topf erfassen" })),
    );
    // The focus is inside the page, on a control that is still there (WCAG 2.4.3), never on the body.
    const plant = screen.getByRole("heading", { level: 1, name: "Bogenhanf" }).closest("section");
    expect(plant?.contains(document.activeElement)).toBe(true);
    expect(document.activeElement?.isConnected).toBe(true);
    // The dropped name is gone: a new tap on "Topf erfassen" starts empty.
    await userEvent.click(section.getByRole("button", { name: "Topf erfassen" }));
    const again = await screen.findByRole("dialog", { name: "Topf erfassen" });
    expect((within(again).getByLabelText("Name") as HTMLInputElement).value).toBe("");
  });

  it("US-QS-32 · SG-NAV-05 system Back closes the sheet and returns to the plant's tab Pflege, nothing is written", async () => {
    const sent = fakeRepotServer();
    renderCollection("/collection?view=plants", { where: true });
    await openPlan();
    await userEvent.click(
      within(freePots() as HTMLElement).getByRole("button", { name: "Topf erfassen" }),
    );
    await screen.findByRole("dialog", { name: "Topf erfassen" });
    await act(async () => router.back());
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Topf erfassen" })).toBeNull());
    expect(screen.getByTestId("address").textContent).toMatch(/tab=pflege/);
    expect(screen.getByTestId("address").textContent).not.toMatch(/sheet=/);
    expect(sent.filter((p) => p.path === "/equipment")).toEqual([]);
  });

  it("US-QS-32 · #1967 F-0196 a pot whose name already ends with its size is not followed by the size again", async () => {
    fakeRepotServer({
      plan: { freePots: [{ id: "p1", name: "Terrakotta 24 cm", diameterCm: 24 }] },
    });
    renderCollection();
    await openPlan();
    const items = within(
      within(freePots() as HTMLElement).getByRole("list", { name: "Freie Töpfe" }),
    )
      .getAllByRole("listitem")
      .map((li) => li.textContent?.replaceAll("\u00a0", " "));
    expect(items).toEqual(["Terrakotta 24 cm"]);
  });

  it("US-BES-19 · P-12 with the equipment switched off the pots are not shown", async () => {
    fakeRepotServer({
      plan: { equipmentOff: true, freePots: [{ id: "p1", name: "Topf A", diameterCm: 14 }] },
    });
    renderCollection();
    await openPlan();
    expect(freePots()).toBeNull();
    expect(screen.queryByText("Kein freier Topf.")).toBeNull();
    expect(screen.queryByRole("button", { name: "Topf erfassen" })).toBeNull();
  });

  it("US-BES-19 · P-12 with the repot planner switched off the section Umtopfen is not offered", async () => {
    fakeRepotServer({ plan: { hidden: true, currentPot: null, freePots: [] } });
    renderCollection();
    expect(await openPlan()).toBeNull();
    expect(sectionsOf()).toEqual(["Pflegeprofil"]);
  });

  it("US-ONB-09 · P-12 with the repot planner switched off the Überblick still shows the last repot and the pot, read only", async () => {
    fakeRepotServer({
      plan: {
        hidden: true,
        lastRepot: "2026-03-05",
        currentPot: { id: "t1", name: "Terrakotta", diameterCm: 12 },
      },
    });
    renderCollection();
    await openPlant("Bogenhanf");
    await waitFor(() => expect(factRows()).toContainEqual(["Zuletzt umgetopft", "05.03.2026"]));
    expect(factRows()).toContainEqual(["Topf", "Terrakotta, 12 cm"]);
  });

  it("US-ONB-09 · P-08 a plant never repotted says unbekannt, with the switch on or off", async () => {
    for (const hidden of [false, true]) {
      fakeRepotServer({ plan: { hidden, lastRepot: null, currentPot: null } });
      renderCollection();
      await openPlant("Bogenhanf");
      await waitFor(() => expect(factRows()).toContainEqual(["Zuletzt umgetopft", "unbekannt"]));
      expect(factRows()).toContainEqual(["Topf", "unbekannt"]);
      cleanup();
      vi.unstubAllGlobals();
    }
  });

  it("US-QS-32 · #1889 the anchor of Umtopfen exists only while the section does: a plan that is off leaves no empty cell and no gap in the tab", async () => {
    fakeRepotServer({ plan: { hidden: true } });
    renderCollection();
    await openPlan();
    expect(document.getElementById("pflege-umtopfen")).toBeNull();
    const cells = Array.from(screen.getByRole("tabpanel").firstElementChild?.children ?? []);
    expect(cells.length).toBeGreaterThan(0);
    for (const cell of cells) expect(cell.childElementCount).toBeGreaterThan(0);
    // With the plan on, the anchor is the one the address names, and it holds the section.
    cleanup();
    vi.unstubAllGlobals();
    fakeRepotServer();
    renderCollection();
    await openPlan();
    expect(document.getElementById("pflege-umtopfen")?.querySelector("h2")?.textContent).toBe(
      "Umtopfen",
    );
  });

  it("US-BES-19 a cutting has no section Umtopfen and its plan is never read", async () => {
    fakeRepotServer({ card: { status: "cutting" } });
    renderCollection();
    await openPlant("Bogenhanf");
    await openTab("Pflege");
    expect(sectionsOf()).toEqual(["Pflegeprofil"]);
    expect(planReads()).toEqual([]);
  });

  it("US-QS-32 · Q11 an address of the former part (&teil=umtopfen) still works: the section Umtopfen is scrolled to; while it is not offered nothing moves", async () => {
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;
    fakeRepotServer({ plan: { hidden: true } });
    renderCollection("/collection/plant/e1?tab=pflege&teil=umtopfen");
    await screen.findByRole("tab", { name: "Pflege", selected: true });
    await waitFor(() => expect(planReads().length).toBeGreaterThan(0));
    expect(scrolled).not.toHaveBeenCalled();
    cleanup();
    vi.unstubAllGlobals();
    fakeRepotServer();
    renderCollection("/collection/plant/e1?tab=pflege&teil=umtopfen");
    expect(await screen.findByRole("region", { name: "Umtopfen" })).toBeTruthy();
    await waitFor(() => expect(scrolled).toHaveBeenCalled());
    expect((scrolled.mock.contexts[0] as HTMLElement).id).toBe("pflege-umtopfen");
  });

  it("US-BES-19 · P-10 a failed plan read says so and offers a retry, in the section Umtopfen", async () => {
    fakeRepotServer({ planFails: true });
    renderCollection();
    await openPflege();
    const alert = await screen.findByRole("alert");
    expect(within(alert).getByText("Das Umtopfen konnte nicht geladen werden.")).toBeTruthy();
    expect(within(alert).getByRole("button", { name: "Erneut versuchen" })).toBeTruthy();
  });

  it("US-QS-32 · SG-NAV-09 a failed plan read at ?sheet=new-pot shows only its error, never the notice of an unknown sheet; the retry then opens the sheet", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const server = { planFails: true };
    fakeRepotServer(server);
    renderCollection("/collection/plant/e1?tab=pflege&sheet=new-pot", { host: true });
    const alert = await screen.findByRole("alert");
    await act(async () => void vi.advanceTimersByTime(UNKNOWN_SHEET_CAP_MS + 1));
    expect(screen.queryByText("Diese Ansicht gibt es nicht")).toBeNull();
    server.planFails = false;
    await userEvent.click(within(alert).getByRole("button", { name: "Erneut versuchen" }), {
      advanceTimers: vi.advanceTimersByTime,
    });
    expect(await screen.findByRole("dialog", { name: "Topf erfassen" })).toBeTruthy();
  });
});

describe("US-BES-19 the part stays short: the observations are one line and their own layer", () => {
  it("US-BES-19 · #1967 F-0196 · SG-BTN-01 without signs the group holds one line; 'Umtopfen eintragen' is the one tinted action, 'Beobachtungen notieren' the plain action of the group", async () => {
    fakeRepotServer();
    renderCollection();
    const section = within((await openPlan()) as HTMLElement);
    const noted = within(section.getByRole("region", { name: "Beobachtungen" }));
    expect(noted.getByText("Keine Beobachtungen")).toBeTruthy();
    expect(noted.queryByRole("listitem")).toBeNull();
    const umgetopft = section.getByRole("button", { name: "Umtopfen eintragen" });
    const notieren = noted.getByRole("link", { name: "Beobachtungen notieren" });
    expect(isTinted(umgetopft)).toBe(true);
    expect(isPlain(notieren)).toBe(true);
  });

  it("US-BES-19 the ticked observations are listed once with their day, in the order of the plan", async () => {
    fakeRepotServer({
      plan: {
        hints: [
          { reason: "roots_out", tickedOn: "2026-11-02", source: "keeper_observation" },
          { reason: "tips_over", tickedOn: "2026-11-02", source: "keeper_observation" },
        ],
      },
    });
    renderCollection();
    const section = within((await openPlan()) as HTMLElement);
    const noted = within(section.getByRole("region", { name: "Beobachtungen" }));
    // One row per sign, the day under the name (SG-LIST-04); older than 7 days, so the date is absolute.
    expect(noted.getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "Wurzeln aus dem Topf 02.11.2026",
      "Pflanze kippt 02.11.2026",
    ]);
  });

  it("US-BES-19 the layer Beobachtungen holds the three observations with their hint, and opens from the part", async () => {
    fakeRepotServer();
    renderCollection();
    const dialog = await openSigns((await openPlan()) as HTMLElement);
    expect(within(dialog).getByRole("group", { name: "Was fällt dir auf?" })).toBeTruthy();
    expect(
      within(dialog).getByText(
        "Hake an, was du siehst. Nach dem Umtopfen sind die Haken wieder leer.",
      ),
    ).toBeTruthy();
    for (const label of ["Wurzeln aus dem Topf", "Erde trocknet zu schnell", "Pflanze kippt"])
      expect(within(dialog).getByRole("checkbox", { name: label })).toBeTruthy();
  });
});

describe("US-BES-19 the page Beobachtungen returns to the plant where it was opened (SG-NAV-05)", () => {
  it("US-BES-19 · SG-NAV-05 the chevron goes one step back to the plant's tab Pflege and its section Umtopfen, not to the overview", async () => {
    fakeRepotServer();
    renderCollection();
    const page = await openSigns((await openPlan()) as HTMLElement);
    await userEvent.click(within(page).getByRole("button", { name: "Zurück zu Bogenhanf" }));
    expect((await screen.findByRole("tab", { name: "Pflege" })).getAttribute("aria-selected")).toBe(
      "true",
    );
    expect(await screen.findByRole("region", { name: "Umtopfen" })).toBeTruthy();
  });
});

describe("US-BES-19 the keeper ticks what they see in the layer and the hint follows", () => {
  it("US-BES-19 ticking an observation in its layer sends its sign and the switch, and the layer keeps it ticked", async () => {
    const sent = fakeRepotServer();
    renderCollection();
    const dialog = await openSigns((await openPlan()) as HTMLElement);
    const box = within(dialog).getByRole("checkbox", {
      name: "Erde trocknet zu schnell",
    }) as HTMLInputElement;
    await userEvent.click(box);
    await waitFor(() => expect(box.checked).toBe(true));
    expect(posts(sent)).toEqual([
      {
        path: "/specimens/e1/repot-signs",
        body: { sign: "dries_fast", ticked: true, timeZone: expect.any(String) },
      },
    ]);
  });

  it("US-BES-19 clearing a ticked observation in its layer sends ticked false and unticks it", async () => {
    const sent = fakeRepotServer({
      plan: {
        hints: [{ reason: "tips_over", tickedOn: "2026-11-02", source: "keeper_observation" }],
      },
    });
    renderCollection();
    const dialog = await openSigns((await openPlan()) as HTMLElement);
    const box = within(dialog).getByRole("checkbox", { name: "Pflanze kippt" }) as HTMLInputElement;
    expect(box.checked).toBe(true);
    await userEvent.click(box);
    await waitFor(() => expect(box.checked).toBe(false));
    expect(posts(sent)[0]?.body).toEqual({
      sign: "tips_over",
      ticked: false,
      timeZone: expect.any(String),
    });
  });

  it("US-BES-19 · P-10 a refused tick shows the German text of its code, never the server text", async () => {
    fakeRepotServer({
      signRefusal: {
        status: 400,
        body: { error: { code: "input.invalid", text: "Roher Serverkram" } },
      },
    });
    renderCollection();
    const dialog = await openSigns((await openPlan()) as HTMLElement);
    await userEvent.click(within(dialog).getByRole("checkbox", { name: "Wurzeln aus dem Topf" }));
    const alert = await screen.findByRole("alert");
    expect(
      within(alert).getByText("Die Eingabe ist ungültig. Prüfe die markierten Felder."),
    ).toBeTruthy();
    expect(screen.queryByText("Roher Serverkram")).toBeNull();
  });

  it("US-QS-32 · SG-STATE-03 a failed tick is an error that names its sign, keeps the box unticked and offers Erneut versuchen, which repeats the same change", async () => {
    const sent = fakeRepotServer({
      signRefusal: {
        status: 400,
        body: { error: { code: "input.invalid", text: "Roher Serverkram" } },
      },
      signRefusalOnce: true,
    });
    renderCollection();
    const dialog = await openSigns((await openPlan()) as HTMLElement);
    const box = within(dialog).getByRole("checkbox", {
      name: "Wurzeln aus dem Topf",
    }) as HTMLInputElement;
    await userEvent.click(box);
    const alert = await within(dialog).findByRole("alert");
    expect(alert.className).toContain("border-destructive");
    expect(alert.className).not.toMatch(/warning/);
    expect(
      within(alert).getByText("Der Haken bei „Wurzeln aus dem Topf“ ist nicht gesichert."),
    ).toBeTruthy();
    expect(
      within(alert).getByText("Die Eingabe ist ungültig. Prüfe die markierten Felder."),
    ).toBeTruthy();
    expect(screen.queryByText("Roher Serverkram")).toBeNull();
    expect(box.checked).toBe(false);
    await userEvent.click(within(alert).getByRole("button", { name: "Erneut versuchen" }));
    await waitFor(() => expect(box.checked).toBe(true));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(posts(sent)).toEqual([
      {
        path: "/specimens/e1/repot-signs",
        body: { sign: "roots_out", ticked: true, timeZone: expect.any(String) },
      },
      {
        path: "/specimens/e1/repot-signs",
        body: { sign: "roots_out", ticked: true, timeZone: expect.any(String) },
      },
    ]);
  });
});

describe("US-QS-32 the layer Beobachtungen names its plant on the first line under the title (#1971)", () => {
  it("US-QS-32 the plant's name is the first line under the sheet title, in the content, not a second heading", async () => {
    fakeRepotServer();
    renderCollection();
    const dialog = await openSigns((await openPlan()) as HTMLElement);
    expect(within(dialog).getByRole("heading", { level: 1, name: "Beobachtungen" })).toBeTruthy();
    const subject = within(dialog).getByText("Bogenhanf", { selector: "p" });
    expect(subject.className).toContain("text-base");
    expect(subject.className).toContain("line-clamp-2");
    expect(within(dialog).queryAllByRole("heading")).toHaveLength(1);
  });
});

describe("US-QS-30 the observations are saved at once, so offline they are inactive (US-BES-19)", () => {
  afterEach(() => {
    goOnline();
    vi.restoreAllMocks();
  });

  it("US-QS-30 · offline every box says why with one reason, and a tick sends nothing", async () => {
    const sent = fakeRepotServer();
    renderCollection();
    const dialog = await openSigns((await openPlan()) as HTMLElement);
    const boxes = within(dialog).getAllByRole("checkbox") as HTMLInputElement[];
    expect(boxes).toHaveLength(3);
    goOffline();
    for (const box of boxes) expectInactiveOffline(box);
    expect(within(dialog).getAllByText(OFFLINE_REASON)).toHaveLength(1);
    await userEvent.click(boxes[0] as HTMLInputElement);
    expect(boxes[0]?.checked).toBe(false);
    expect(posts(sent)).toEqual([]);
  });
});
