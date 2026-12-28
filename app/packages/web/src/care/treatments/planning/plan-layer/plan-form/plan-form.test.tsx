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

function submitPlan() {
  fireEvent.submit(screen.getByRole("form", { name: "Behandlung planen" }));
}

describe("US-BEH-01 the plan form marks the segments of a refused send (US-QS-32 · F-0106)", () => {
  it("US-QS-32 · F-0106 a refused send marks both segments with their counts, the messages stay at their fields, and the first segment with an error opens with its focus", async () => {
    const onSend = vi.fn(async () => true);
    render(
      <MemoryRouter>
        <PlanForm specimens={SPECIMENS} running={false} onSend={onSend} />
      </MemoryRouter>,
    );
    submitPlan();
    expect(
      await screen.findByRole("button", { name: "Pflanzen (0), 1 Angabe fehlt" }),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Termin, 1 Angabe fehlt" })).toBeTruthy();
    expect(
      screen
        .getByRole("button", { name: "Pflanzen (0), 1 Angabe fehlt" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(screen.getByText("Wähle mindestens eine Pflanze.")).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(screen.getAllByRole("checkbox")[0]));
    expect(onSend).not.toHaveBeenCalled();
  });

  it("US-QS-32 · F-0106 a plant chosen and the reason missing: only the term is marked, and the reason takes the focus", async () => {
    const onSend = vi.fn(async () => true);
    render(
      <MemoryRouter>
        <PlanForm specimens={SPECIMENS} running={false} onSend={onSend} />
      </MemoryRouter>,
    );
    await userEvent.click(screen.getByRole("checkbox", { name: /^Aloe/ }));
    submitPlan();
    expect(await screen.findByRole("button", { name: "Termin, 1 Angabe fehlt" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Pflanzen (1)" })).toBeTruthy();
    // The text is committed before the view moves and the reason takes the focus, one commit later: wait for the focus.
    await waitFor(() => expect(screen.getByLabelText(/Grund/)).toBe(document.activeElement));
    expect(screen.getByText("Nenne einen Grund, zum Beispiel Wollläuse.")).toBeTruthy();
    await userEvent.type(screen.getByLabelText(/Grund/), "Wollläuse");
    await waitFor(() => expect(screen.getByRole("button", { name: "Termin" })).toBeTruthy());
    expect(onSend).not.toHaveBeenCalled();
  });
});

describe("US-BEH-01 · F-0101 the plan form with one plant", () => {
  it("US-BEH-01 · F-0101 with only one plant the plant is chosen already: the count says 1 and no tick is needed", () => {
    render(
      <MemoryRouter>
        <PlanForm
          specimens={[SPECIMENS[0] as never]}
          running={false}
          onSend={vi.fn(async () => true)}
        />
      </MemoryRouter>,
    );
    expect((screen.getByRole("checkbox", { name: /^Aloe/ }) as HTMLInputElement).checked).toBe(
      true,
    );
    expect(screen.getByRole("button", { name: "Pflanzen (1)" })).toBeTruthy();
  });

  it("US-BEH-01 · F-0101 with two plants none is chosen", () => {
    render(
      <MemoryRouter>
        <PlanForm specimens={SPECIMENS} running={false} onSend={vi.fn(async () => true)} />
      </MemoryRouter>,
    );
    expect(screen.getByRole("button", { name: "Pflanzen (0)" })).toBeTruthy();
  });
});

describe("US-QS-04 the plan form with the plant a hint names", () => {
  const form = (specimens: readonly (typeof SPECIMENS)[number][]) => (
    <MemoryRouter>
      <PlanForm specimens={specimens} plant="s2" running={false} onSend={vi.fn(async () => true)} />
    </MemoryRouter>
  );
  const [ALOE, MONSTERA] = SPECIMENS as [(typeof SPECIMENS)[0], (typeof SPECIMENS)[0]];
  const box = (name: RegExp) => screen.getByRole<HTMLInputElement>("checkbox", { name });

  it("US-QS-04 the only listed plant is not chosen when the hint names another one", () => {
    render(form([ALOE]));
    expect(box(/^Aloe/).checked).toBe(false);
    expect(screen.getByRole("button", { name: "Pflanzen (0)" })).toBeTruthy();
  });

  it("US-QS-04 the named plant is ticked and listed first when it arrives with a later answer", async () => {
    const { rerender } = render(form([ALOE]));
    rerender(form([ALOE, MONSTERA]));
    await waitFor(() => expect(box(/^Monstera/).checked).toBe(true));
    expect(box(/^Aloe/).checked).toBe(false);
    expect(screen.getAllByRole("checkbox")[0]).toBe(box(/^Monstera/));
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
