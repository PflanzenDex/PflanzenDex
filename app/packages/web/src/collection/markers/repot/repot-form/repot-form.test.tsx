// @vitest-environment jsdom
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { openPlant, plantPage } from "../../../specimens/tests/plants-test-helpers";
import {
  fakeRepotServer,
  planReads,
  renderCollection,
  type Post,
} from "../repot-plan/repot-test-helpers/repot-test-helpers";

// US-BES-19: the repot of a plant with its pot, and the cutting's form that stays as it was (US-BES-04), through the menu
// of the plant layer. The fake server answers the plan and records the writes.
beforeAll(() => {
  Element.prototype.setPointerCapture ??= () => undefined;
  Element.prototype.releasePointerCapture ??= () => undefined;
});
afterEach(() => {
  vi.unstubAllGlobals();
  cleanup();
});

/** Opens the menu "Mehr" of the open plant and chooses the repot ("Umtopfen eintragen" for a plant, "Eintopfen eintragen" for a cutting). */
async function chooseRepot(item: "Umtopfen eintragen" | "Eintopfen eintragen") {
  await openPlant("Bogenhanf");
  const layer = await plantPage("Bogenhanf");
  await userEvent.click(within(layer).getByRole("button", { name: "Mehr" }));
  await userEvent.click(await screen.findByRole("menuitem", { name: item }));
}

/** The writes of the repot of the plant. */
const repots = (all: Post[]) => all.filter((p) => p.path === "/specimens/e1/repot");

async function save() {
  await userEvent.click(screen.getByRole("button", { name: "Sichern" }));
}

describe("US-BES-19 the plant's repot names its pot", () => {
  it("US-BES-19 the menu offers Umtopfen eintragen for a plant and the form asks for the day and the pot", async () => {
    fakeRepotServer({ plan: { freePots: [{ id: "p1", name: "Topf A", diameterCm: 14 }] } });
    renderCollection();
    await chooseRepot("Umtopfen eintragen");
    const form = await screen.findByRole("form", { name: "Pflanze umtopfen" });
    expect(within(form).getByLabelText("Umgetopft am")).toBeTruthy();
    expect(within(form).getByRole("combobox", { name: "In welchen Topf?" })).toBeTruthy();
  });

  it("US-BES-19 the chosen pot and the day go into the repot of the plant", async () => {
    const sent = fakeRepotServer({
      plan: { freePots: [{ id: "p1", name: "Topf A", diameterCm: 14 }] },
    });
    renderCollection();
    await chooseRepot("Umtopfen eintragen");
    const form = await screen.findByRole("form", { name: "Pflanze umtopfen" });
    await userEvent.selectOptions(
      within(form).getByRole("combobox", { name: "In welchen Topf?" }),
      "p1",
    );
    await save();
    await waitFor(() => expect(repots(sent)).toHaveLength(1));
    expect(repots(sent)[0]?.body).toEqual({
      timeZone: expect.any(String),
      date: expect.any(String),
      potId: "p1",
    });
  });

  it("US-BES-19 the recorded pot is preselected, so repotting into it keeps it", async () => {
    const sent = fakeRepotServer({
      plan: {
        currentPot: { id: "p0", name: "Terrakotta", diameterCm: 12 },
        freePots: [{ id: "p1", name: "Topf A", diameterCm: 14 }],
      },
    });
    renderCollection();
    await chooseRepot("Umtopfen eintragen");
    const form = await screen.findByRole("form", { name: "Pflanze umtopfen" });
    const select = within(form).getByRole("combobox", {
      name: "In welchen Topf?",
    }) as HTMLSelectElement;
    expect(select.value).toBe("p0");
    await save();
    await waitFor(() => expect(repots(sent)).toHaveLength(1));
    expect(repots(sent)[0]?.body).toMatchObject({ potId: "p0" });
  });

  it("US-BES-19 · P-10 'Kein erfasster Topf' names no pot, so the plant leaves its pot", async () => {
    const sent = fakeRepotServer({
      plan: {
        currentPot: { id: "p0", name: "Terrakotta", diameterCm: 12 },
        freePots: [{ id: "p1", name: "Topf A", diameterCm: 14 }],
      },
    });
    renderCollection();
    await chooseRepot("Umtopfen eintragen");
    const form = await screen.findByRole("form", { name: "Pflanze umtopfen" });
    await userEvent.selectOptions(
      within(form).getByRole("combobox", { name: "In welchen Topf?" }),
      "Kein erfasster Topf",
    );
    await save();
    await waitFor(() => expect(repots(sent)).toHaveLength(1));
    expect(repots(sent)[0]?.body).not.toHaveProperty("potId");
  });

  it("US-BES-19 · P-10 a pot that another plant holds is refused with its text in the form", async () => {
    fakeRepotServer({
      plan: { freePots: [{ id: "p1", name: "Topf A", diameterCm: 14 }] },
      repotRefusal: {
        status: 409,
        body: { error: { code: "equipment.pot_taken", text: "Roher Serverkram" } },
      },
    });
    renderCollection();
    await chooseRepot("Umtopfen eintragen");
    const form = await screen.findByRole("form", { name: "Pflanze umtopfen" });
    await userEvent.selectOptions(
      within(form).getByRole("combobox", { name: "In welchen Topf?" }),
      "p1",
    );
    await save();
    const alert = await screen.findByRole("alert");
    expect(
      within(alert).getByText(
        "Dieser Topf ist schon mit einer anderen Pflanze belegt. Wähle einen freien Topf; es wurde nichts geändert.",
      ),
    ).toBeTruthy();
    expect(screen.queryByText("Roher Serverkram")).toBeNull();
    // The plan is read again, so the choice shows what is free now.
    await waitFor(() => expect(planReads().length).toBeGreaterThan(1));
  });

  it("US-BES-19 · P-12 with the equipment switched off no pot is offered and the form says the plant leaves its pot", async () => {
    const sent = fakeRepotServer({
      plan: {
        equipmentOff: true,
        currentPot: { id: "p0", name: "Terrakotta", diameterCm: 12 },
        freePots: [],
      },
    });
    renderCollection();
    await chooseRepot("Umtopfen eintragen");
    const form = await screen.findByRole("form", { name: "Pflanze umtopfen" });
    expect(within(form).queryByRole("combobox", { name: "In welchen Topf?" })).toBeNull();
    // No pot select, so no line about pots at all (US-QS-32, F-0200).
    expect(form.textContent).not.toContain("Topf");
    await save();
    await waitFor(() => expect(repots(sent)).toHaveLength(1));
    expect(repots(sent)[0]?.body).not.toHaveProperty("potId");
  });
});

describe("US-QS-32 · #1970 F-0200 the pot hint stands at the pot select only, as one line", () => {
  it("US-QS-32 with a pot to choose the select preselects the recorded pot and one line at the field says what no choice does", async () => {
    fakeRepotServer({
      plan: { currentPot: { id: "p0", name: "Terrakotta", diameterCm: 12 }, freePots: [] },
    });
    renderCollection();
    await chooseRepot("Umtopfen eintragen");
    const form = await screen.findByRole("form", { name: "Pflanze umtopfen" });
    const select = within(form).getByRole<HTMLSelectElement>("combobox", {
      name: "In welchen Topf?",
    });
    expect(select.value).toBe("p0");
    expect(form.textContent).not.toContain("Ohne Topfauswahl");
    expect(form.textContent?.match(/bleibt der alte Topf frei/g)).toHaveLength(1);
    expect(select.getAttribute("aria-describedby")).toContain(
      screen.getByText("Ohne Auswahl bleibt der alte Topf frei.").id,
    );
  });

  it("US-QS-32 · #1970 F-0200 · RC-19 a plant with no recorded pot gets no pot chosen for it, also when exactly one pot is free: nothing says it fits (no silent placement)", async () => {
    const sent = fakeRepotServer({
      plan: { currentPot: null, freePots: [{ id: "p1", name: "Topf A", diameterCm: 14 }] },
    });
    renderCollection();
    await chooseRepot("Umtopfen eintragen");
    const form = await screen.findByRole("form", { name: "Pflanze umtopfen" });
    expect(
      within(form).getByRole<HTMLSelectElement>("combobox", { name: "In welchen Topf?" }).value,
    ).toBe("");
    await save();
    await waitFor(() => expect(repots(sent)).toHaveLength(1));
    expect(repots(sent)[0]?.body).not.toHaveProperty("potId");
  });

  it("US-QS-32 · #1970 F-0200 the default follows a plan that is read again: an untouched select takes the new recorded pot, a choice of the keeper stays", async () => {
    const refusal = {
      status: 409,
      body: { error: { code: "equipment.pot_taken", text: "Roh" } },
    };
    // 1) untouched: the refused save reads the plan again, and the plan now records the pot "p1" as the plant's own.
    fakeRepotServer({
      plan: {
        currentPot: { id: "p0", name: "Terrakotta", diameterCm: 12 },
        freePots: [{ id: "p1", name: "Topf A", diameterCm: 14 }],
      },
      repotRefusal: refusal,
      planAfterRefusal: { currentPot: { id: "p1", name: "Topf A", diameterCm: 14 }, freePots: [] },
    });
    renderCollection();
    await chooseRepot("Umtopfen eintragen");
    const form = await screen.findByRole("form", { name: "Pflanze umtopfen" });
    const select = () =>
      within(form).getByRole<HTMLSelectElement>("combobox", { name: "In welchen Topf?" });
    expect(select().value).toBe("p0");
    await save();
    await waitFor(() => expect(planReads().length).toBeGreaterThan(1));
    await waitFor(() => expect(select().value).toBe("p1"));
    cleanup();
    vi.unstubAllGlobals();
    // 2) a choice of the keeper is kept when the plan changes under it.
    fakeRepotServer({
      plan: {
        currentPot: { id: "p0", name: "Terrakotta", diameterCm: 12 },
        freePots: [
          { id: "p1", name: "Topf A", diameterCm: 14 },
          { id: "p2", name: "Topf B", diameterCm: 16 },
        ],
      },
      repotRefusal: refusal,
      planAfterRefusal: {
        currentPot: { id: "p1", name: "Topf A", diameterCm: 14 },
        freePots: [{ id: "p2", name: "Topf B", diameterCm: 16 }],
      },
    });
    renderCollection();
    await chooseRepot("Umtopfen eintragen");
    const second = await screen.findByRole("form", { name: "Pflanze umtopfen" });
    await userEvent.selectOptions(
      within(second).getByRole("combobox", { name: "In welchen Topf?" }),
      "p2",
    );
    await save();
    await waitFor(() => expect(planReads().length).toBeGreaterThan(1));
    expect(
      within(second).getByRole<HTMLSelectElement>("combobox", { name: "In welchen Topf?" }).value,
    ).toBe("p2");
  });
});

describe("US-BES-04 the cutting keeps its form", () => {
  it("US-BES-04 the menu offers Eintopfen eintragen for a cutting, and its form has no pot and sends none", async () => {
    const sent = fakeRepotServer({ card: { status: "cutting" } });
    renderCollection();
    await chooseRepot("Eintopfen eintragen");
    const form = await screen.findByRole("form", { name: "Steckling eintopfen" });
    expect(within(form).getByLabelText("Eingetopft am")).toBeTruthy();
    expect(within(form).queryByRole("combobox", { name: "In welchen Topf?" })).toBeNull();
    await save();
    await waitFor(() => expect(repots(sent)).toHaveLength(1));
    expect(repots(sent)[0]?.body).not.toHaveProperty("potId");
    expect(planReads()).toEqual([]);
  });
});

describe("US-QS-32 · SG-SHEET-09 the repot form is a modal sheet: the task is its title, the plant's name its first line", () => {
  it("US-QS-32 a dialog named after the task with Abbrechen in its top bar and the plant's name as its first line", async () => {
    fakeRepotServer({ plan: { freePots: [{ id: "p1", name: "Topf A", diameterCm: 14 }] } });
    renderCollection();
    await chooseRepot("Umtopfen eintragen");
    await screen.findByRole("form", { name: "Pflanze umtopfen" });
    const sheet = await screen.findByRole("dialog", { name: "Pflanze umtopfen" });
    // A modal sheet with the task as its title (US-QS-32, SG-SHEET-09): no page header, no h1, no back chevron.
    expect(screen.queryAllByRole("heading", { level: 1 })).toHaveLength(0);
    expect(sheet.querySelector("[data-page-header]")).toBeNull();
    expect(within(sheet).queryByRole("button", { name: /^Zurück zu / })).toBeNull();
    // The plant's name is the first line of the task.
    expect(within(sheet).getByText("Bogenhanf", { selector: "p" })).toBeTruthy();
    // Abbrechen is in the top bar, before the title's content, and closes the sheet (SG-SHEET-04).
    const cancel = within(sheet).getByRole("button", { name: "Abbrechen" });
    expect(cancel.closest("[data-top-bar-leading]")).not.toBeNull();
    await userEvent.click(cancel);
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Pflanze umtopfen" })).toBeNull(),
    );
  });
});

describe("US-BES-19 the form of a repot waits for the pots of the plant", () => {
  it("US-BES-19 while the pots are read the form says so, and the form follows once they are read", async () => {
    fakeRepotServer({
      planDelayMs: 900,
      plan: { freePots: [{ id: "p1", name: "Topf A", diameterCm: 14 }] },
    });
    renderCollection();
    await chooseRepot("Umtopfen eintragen");
    expect(await screen.findByText("Die Töpfe werden geladen …")).toBeTruthy();
    expect(
      await screen.findByRole("form", { name: "Pflanze umtopfen" }, { timeout: 3000 }),
    ).toBeTruthy();
    expect(screen.queryByText("Die Töpfe werden geladen …")).toBeNull();
  });

  it("US-BES-19 pots that cannot be read say so with the German text of the error and offer to read them again (P-09, P-10)", async () => {
    fakeRepotServer({ planFails: true });
    renderCollection();
    await chooseRepot("Umtopfen eintragen");
    expect(await screen.findByText("Die Töpfe konnten nicht geladen werden.")).toBeTruthy();
    expect(await screen.findByRole("button", { name: "Erneut versuchen" })).toBeTruthy();
    expect(screen.queryByRole("form", { name: "Pflanze umtopfen" })).toBeNull();
  });
});
