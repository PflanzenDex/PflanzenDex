// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PlanForm } from "./plan-form";

afterEach(cleanup);

const SPECIMENS = [
  { id: "s1", name: "Aloe", location: "Fenster" },
  { id: "s2", name: "Monstera", location: "Balkon" },
];
const MANY = [
  ...SPECIMENS,
  { id: "s3", name: "Efeu", location: "Bad" },
  { id: "s4", name: "Farn", location: "Bad" },
  { id: "s5", name: "Ginkgo", location: "Balkon" },
];

type List = readonly (typeof SPECIMENS)[number][];
const onSend = vi.fn(async () => true);
const show = (specimens: List = SPECIMENS, plant?: string) =>
  render(
    <MemoryRouter>
      <PlanForm
        specimens={specimens}
        {...(plant ? { plant } : {})}
        running={false}
        onSend={onSend}
      />
    </MemoryRouter>,
  );

function submitPlan() {
  fireEvent.submit(screen.getByRole("form", { name: "Behandlung planen" }));
}
const box = (name: RegExp) => screen.getByRole<HTMLInputElement>("checkbox", { name });
/** The one line above the list: the chosen plants by name, or what is wrong with the choice (Q-62). */
const line = (text: string) =>
  screen.getByText((_, element) => element?.tagName === "P" && element.textContent === text);
const before = (first: Element, second: Element) =>
  Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);

const NO_REASON = "Nenne einen Grund, zum Beispiel Wollläuse.";
const NO_PLANT = "Wähle mindestens eine Pflanze.";

describe("US-BEH-01 · US-QS-32 the plan is one form (Q-61)", () => {
  it("US-BEH-01 · US-QS-32 no segments: Grund, Mittel, Datum, the course, then the plants, in this order", () => {
    show();
    expect(screen.queryByRole("button", { name: /^Termin/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Pflanzen/ })).toBeNull();
    const fields = [
      screen.getByLabelText(/^Grund/),
      screen.getByLabelText(/^Mittel/),
      screen.getByLabelText(/^Datum/),
      screen.getByRole("checkbox", { name: "Kur planen (mehrere Termine)" }),
      box(/^Aloe/),
    ];
    fields.slice(1).forEach((field, i) => expect(before(fields[i] as Element, field)).toBe(true));
  });

  it("US-BEH-01 · US-QS-32 a refused send shows every error at its field in the same round, the course ones too, and the reason takes the focus (SG-FORM-05)", async () => {
    onSend.mockClear();
    show();
    await userEvent.click(screen.getByRole("checkbox", { name: "Kur planen (mehrere Termine)" }));
    await userEvent.clear(screen.getByLabelText(/^Anzahl/));
    await userEvent.clear(screen.getByLabelText(/^Abstand/));
    submitPlan();
    expect(await screen.findByText(NO_REASON)).toBeTruthy();
    expect(screen.getByText(NO_PLANT)).toBeTruthy();
    expect(screen.getByText(/^Die Anzahl der Termine ist eine ganze Zahl/)).toBeTruthy();
    expect(screen.getByText(/^Der Abstand ist eine ganze Zahl/)).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText(/^Grund/)));
    expect(onSend).not.toHaveBeenCalled();
  });

  it("US-BEH-01 · US-QS-32 with the reason given, the count is the next invalid field before the plants", async () => {
    show();
    await userEvent.type(screen.getByLabelText(/^Grund/), "Wollläuse");
    await userEvent.click(screen.getByRole("checkbox", { name: "Kur planen (mehrere Termine)" }));
    await userEvent.clear(screen.getByLabelText(/^Anzahl/));
    submitPlan();
    expect(await screen.findByText(NO_PLANT)).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText(/^Anzahl/)));
  });

  it("US-BEH-01 · US-QS-32 with only the plant missing, the first plant takes the focus; a tick clears its message", async () => {
    show();
    await userEvent.type(screen.getByLabelText(/^Grund/), "Wollläuse");
    submitPlan();
    expect(await screen.findByText(NO_PLANT)).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(box(/^Aloe/)));
    await userEvent.click(box(/^Aloe/));
    await waitFor(() => expect(screen.queryByText(NO_PLANT)).toBeNull());
    expect(line("Gewählt: Aloe")).toBeTruthy();
  });
});

describe("US-BEH-01 · US-QS-32 the chosen plants by name (Q-62)", () => {
  it("US-BEH-01 none, then the names as they are ticked, above the list, which keeps its order", async () => {
    show(MANY);
    expect(line("Noch keine Pflanze gewählt")).toBeTruthy();
    const order = () =>
      screen
        .getAllByRole("checkbox")
        .slice(1)
        .map((b) => b.closest("label"));
    const rows = order();
    await userEvent.click(box(/^Ginkgo/));
    expect(line("Gewählt: Ginkgo")).toBeTruthy();
    await userEvent.click(box(/^Monstera/));
    expect(line("Gewählt: Monstera und Ginkgo")).toBeTruthy();
    expect(before(line("Gewählt: Monstera und Ginkgo"), box(/^Aloe/))).toBe(true);
    expect(order()).toEqual(rows);
  });

  it("US-BEH-01 three are named, a longer choice names two and counts the rest", async () => {
    show(MANY);
    for (const name of [/^Aloe/, /^Monstera/, /^Efeu/]) await userEvent.click(box(name));
    expect(line("Gewählt: Aloe, Monstera und Efeu")).toBeTruthy();
    for (const name of [/^Farn/, /^Ginkgo/]) await userEvent.click(box(name));
    expect(line("Gewählt: Aloe, Monstera und 3 weitere")).toBeTruthy();
  });

  it("US-BEH-01 long names that do not fit one line: one is named and the rest counted, so no chosen plant is cut away", async () => {
    const long = ["Adiantum raddianum", "Aglaonema commutatum", "Echinocactus grusonii"].map(
      (name, i) => ({ id: `l${i}`, name, location: "Bad" }),
    );
    show(long);
    await userEvent.click(box(/^Adiantum/));
    await userEvent.click(box(/^Aglaonema/));
    expect(line("Gewählt: Adiantum raddianum und 1 weitere")).toBeTruthy();
    await userEvent.click(box(/^Echinocactus/));
    expect(line("Gewählt: Adiantum raddianum und 2 weitere")).toBeTruthy();
  });
});

describe("US-BEH-01 · F-0101 the plan form with one plant", () => {
  it("US-BEH-01 · F-0101 with only one plant the plant is chosen already and named: no tick is needed", () => {
    show([SPECIMENS[0] as never]);
    expect(box(/^Aloe/).checked).toBe(true);
    expect(line("Gewählt: Aloe")).toBeTruthy();
  });

  it("US-BEH-01 · F-0101 with two plants none is chosen", () => {
    show();
    expect(line("Noch keine Pflanze gewählt")).toBeTruthy();
  });
});

describe("US-QS-04 the plan form with the plant a hint names", () => {
  const form = (specimens: List) => (
    <MemoryRouter>
      <PlanForm specimens={specimens} plant="s2" running={false} onSend={vi.fn(async () => true)} />
    </MemoryRouter>
  );
  const [ALOE, MONSTERA] = SPECIMENS as [(typeof SPECIMENS)[0], (typeof SPECIMENS)[0]];

  it("US-QS-04 the only listed plant is not chosen when the hint names another one", () => {
    render(form([ALOE]));
    expect(box(/^Aloe/).checked).toBe(false);
    expect(line("Noch keine Pflanze gewählt")).toBeTruthy();
  });

  it("US-QS-04 the named plant is ticked and listed first when it arrives with a later answer", async () => {
    const { rerender } = render(form([ALOE]));
    rerender(form([ALOE, MONSTERA]));
    await waitFor(() => expect(box(/^Monstera/).checked).toBe(true));
    expect(box(/^Aloe/).checked).toBe(false);
    expect(screen.getAllByRole("checkbox")[1]).toBe(box(/^Monstera/));
    expect(line("Gewählt: Monstera")).toBeTruthy();
  });

  it("US-QS-04 a late named plant keeps the keeper's own choice, and an unticked one stays unticked", async () => {
    const { rerender } = render(form([ALOE]));
    await userEvent.click(box(/^Aloe/));
    rerender(form([ALOE, MONSTERA]));
    await waitFor(() => expect(box(/^Monstera/).checked).toBe(true));
    expect(box(/^Aloe/).checked).toBe(true);
    await userEvent.click(box(/^Monstera/));
    rerender(form([{ ...ALOE }, { ...MONSTERA }]));
    expect(box(/^Monstera/).checked).toBe(false);
  });
});
