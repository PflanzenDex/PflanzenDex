// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Context, type Api } from "@/shared/platform/announcer/context";
import type { EquipmentRow } from "../../../equipment-api";
import { Supply } from "./supply";

const consumable = (extra: Partial<EquipmentRow> = {}): EquipmentRow => ({
  id: "c1",
  type: "Plant agent",
  name: "Neem",
  status: null,
  manufacturer: null,
  model: null,
  productId: null,
  priceEur: null,
  boughtAt: null,
  note: null,
  lightZoneId: null,
  powerW: null,
  luxStatement: null,
  inOperationSince: null,
  checkIntervalDays: null,
  lastCheckedOn: null,
  lifetimeValue: null,
  lifetimeSource: null,
  supply: "available",
  agentLink: null,
  assignedSpecimenId: null,
  assignedLocationId: null,
  diameterCm: null,
  heightCm: null,
  material: null,
  drainage: null,
  ...extra,
});

const actions = () => ({ busy: false, onSupply: vi.fn(async () => true), onLink: vi.fn() });

afterEach(cleanup);

describe("US-EQU-05 supply of a consumable", () => {
  it("US-EQU-05 marks the current level and sends the tapped one", async () => {
    const a = actions();
    render(<Supply item={consumable({ supply: "low" })} actions={a} />);
    expect(screen.getByRole("button", { name: "Wird knapp" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    await userEvent.setup().click(screen.getByRole("button", { name: "Leer" }));
    expect(a.onSupply).toHaveBeenCalledWith(expect.objectContaining({ id: "c1" }), "empty");
  });

  it("US-QS-32 the three levels are one full-width row of equal columns, the shared segmented control", () => {
    render(<Supply item={consumable()} actions={actions()} />);
    const group = screen.getByRole("group", { name: "Vorrat von Neem" });
    expect(group.className).toContain("w-full");
    expect(group.className).toContain("auto-cols-fr");
    expect(group.querySelectorAll("button")).toHaveLength(3);
  });

  it("US-QS-32 the supply has a visible label Vorrat above its group", () => {
    const { container } = render(<Supply item={consumable()} actions={actions()} />);
    const label = screen.getByText("Vorrat", { exact: true });
    const group = screen.getByRole("group", { name: "Vorrat von Neem" });
    expect(label.compareDocumentPosition(group) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(container.contains(label)).toBe(true);
  });

  it("US-QS-32 the chosen level is the pressed one and no level is a filled primary button", () => {
    render(<Supply item={consumable({ supply: "empty" })} actions={actions()} />);
    expect(screen.getByRole("button", { name: "Leer" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Vorhanden" }).getAttribute("aria-pressed")).toBe(
      "false",
    );
    for (const name of ["Vorhanden", "Wird knapp", "Leer"])
      expect(screen.getByRole("button", { name }).className).not.toContain("bg-primary");
  });

  it("US-QS-32 while an action runs no level can be tapped (busy handling as before)", async () => {
    const a = { ...actions(), busy: true };
    render(<Supply item={consumable()} actions={a} />);
    expect(screen.getByRole("button", { name: "Vorhanden" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    for (const name of ["Vorhanden", "Wird knapp", "Leer"])
      expect((screen.getByRole("button", { name }) as HTMLButtonElement).disabled).toBe(true);
    await userEvent.setup().click(screen.getByRole("button", { name: "Leer" }));
    expect(a.onSupply).not.toHaveBeenCalled();
  });

  it("US-EQU-05 tapping the current level sends nothing", async () => {
    const a = actions();
    render(<Supply item={consumable()} actions={a} />);
    await userEvent.setup().click(screen.getByRole("button", { name: "Vorhanden" }));
    expect(a.onSupply).not.toHaveBeenCalled();
  });

  it("US-EQU-05 a device shows no supply", () => {
    const { container } = render(
      <Supply
        item={consumable({ type: "Timer", status: "active", supply: null })}
        actions={actions()}
      />,
    );
    expect(container.textContent).toBe("");
  });

  it("US-QS-32 the link note is one line at 14 px; the rest sits behind Mehr erfahren", async () => {
    render(<Supply item={consumable()} actions={actions()} />);
    const line = screen.getByText("Dein Behandlungstext bleibt, wie er ist.");
    expect(line.parentElement?.className).toContain("text-sm");
    expect(line.parentElement?.className).not.toContain("text-xs");
    expect(line.closest("details")?.querySelector("details")).not.toBeNull();
    const more = line.parentElement?.querySelector("details");
    expect(more?.textContent).toContain("Die Verknüpfung findet nur den Vorrat dazu.");
  });

  it("US-EQU-05 a plant agent can be linked, an empty text removes the link; other consumables cannot", async () => {
    const a = actions();
    const { rerender } = render(<Supply item={consumable()} actions={a} />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("Text in der Behandlung (optional)"), " Neemöl ");
    await user.click(screen.getByRole("button", { name: "Verknüpfung sichern" }));
    expect(a.onLink).toHaveBeenLastCalledWith(expect.objectContaining({ id: "c1" }), "Neemöl");
    rerender(<Supply item={consumable({ agentLink: "Neemöl" })} actions={a} />);
    await user.clear(screen.getByLabelText("Text in der Behandlung (optional)"));
    await user.click(screen.getByRole("button", { name: "Verknüpfung sichern" }));
    expect(a.onLink).toHaveBeenLastCalledWith(expect.objectContaining({ id: "c1" }), null);
    rerender(<Supply item={consumable({ type: "Substrate" })} actions={a} />);
    expect(screen.queryByLabelText("Text in der Behandlung (optional)")).toBeNull();
  });
});

describe("US-QS-32 · SG-FEED-01 · SG-FEED-03 the new level shows under the control, with its undo", () => {
  /** The line under the segmented control. */
  const lineOf = () =>
    screen.getByRole("group", { name: "Vorrat von Neem" }).nextElementSibling as HTMLElement;

  it("US-QS-32 · F-0160 the line is reserved at rest: one text line, empty, so nothing moves when the result comes", () => {
    render(<Supply item={consumable()} actions={actions()} />);
    expect(lineOf().textContent).toBe("");
    expect(lineOf().className.split(" ")).toContain("min-h-[1lh]");
  });

  it("US-QS-32 · SG-FEED-03 a saved level says 'Vorrat: Wird knapp · Rückgängig' under the control, no toast shows it", async () => {
    const a = actions();
    render(<Supply item={consumable()} actions={a} />);
    await userEvent.setup().click(screen.getByRole("button", { name: "Wird knapp" }));
    await waitFor(() => expect(lineOf().textContent).toBe("Vorrat: Wird knapp · Rückgängig"));
    expect(screen.queryByRole("button", { name: "Meldung schließen" })).toBeNull();
    expect(a.onSupply).toHaveBeenCalledWith(expect.objectContaining({ id: "c1" }), "low");
  });

  it("US-QS-32 · SG-FEED-03 the undo sends the level from before again and clears the line", async () => {
    const a = actions();
    render(<Supply item={consumable()} actions={a} />);
    await userEvent.setup().click(screen.getByRole("button", { name: "Leer" }));
    await waitFor(() => expect(lineOf().textContent).toContain("Vorrat: Leer"));
    await userEvent.setup().click(within(lineOf()).getByRole("button", { name: /^Rückgängig/ }));
    await waitFor(() => expect(a.onSupply).toHaveBeenCalledTimes(2));
    expect(a.onSupply).toHaveBeenLastCalledWith(expect.objectContaining({ id: "c1" }), "available");
    await waitFor(() => expect(lineOf().textContent).toBe(""));
  });

  it("US-QS-32 · P-10 a refused write leaves the line empty: the refusal shows in the layer", async () => {
    const a = { ...actions(), onSupply: vi.fn(async () => false) };
    render(<Supply item={consumable()} actions={a} />);
    await userEvent.setup().click(screen.getByRole("button", { name: "Leer" }));
    await waitFor(() => expect(a.onSupply).toHaveBeenCalled());
    expect(lineOf().textContent).toBe("");
  });

  it("US-QS-32 · SG-FEED-04 the result and the undo are announced once through the shared live region", async () => {
    const announce = vi.fn();
    const api: Api = { announce, buffer: vi.fn(), note: null };
    render(
      <Context.Provider value={api}>
        <Supply item={consumable()} actions={actions()} />
      </Context.Provider>,
    );
    await userEvent.setup().click(screen.getByRole("button", { name: "Wird knapp" }));
    await waitFor(() =>
      expect(announce).toHaveBeenCalledWith("Vorrat von „Neem“ ist jetzt „Wird knapp“."),
    );
    await userEvent.setup().click(within(lineOf()).getByRole("button", { name: /^Rückgängig/ }));
    await waitFor(() => expect(announce).toHaveBeenCalledWith("Vorrat von „Neem“ zurückgesetzt."));
    expect(announce).toHaveBeenCalledTimes(2);
  });
});

describe("US-QS-15 SG-SHAPE-07 SG-SHAPE-09 the distances of a consumable (issue 3073, W-08 to W-10)", () => {
  const classesOf = (el: Element | null | undefined) => el?.className.split(" ") ?? [];

  /** The result line under the segmented control. */
  const lineOf = () => screen.getByRole("group", { name: "Vorrat von Neem" }).nextElementSibling;

  it("US-QS-15 SG-SHAPE-09 the reserved line takes the place of the gap to the next block: nothing else stands there", () => {
    render(<Supply item={consumable({ type: "Substrate" })} actions={actions()} />);
    const line = lineOf();
    expect(classesOf(line).filter((c) => /^-?m[tby]-/.test(c))).toEqual([]);
    expect(line?.nextElementSibling).toBeNull();
    const root = line?.parentElement?.parentElement;
    expect(classesOf(root)).toContain("mt-3");
    expect(classesOf(root).filter((c) => c.startsWith("gap-"))).toEqual([]);
  });

  it("US-QS-15 SG-TOUCH-01 the line lies above its neighbours, so they do not take taps from its undo", () => {
    render(<Supply item={consumable()} actions={actions()} />);
    const column = lineOf()?.parentElement;
    expect(column?.lastElementChild).toBe(lineOf());
    expect(classesOf(column)).toEqual(
      expect.arrayContaining(["[&>:last-child]:relative", "[&>:last-child]:z-10"]),
    );
  });

  it("US-QS-15 the disclosure row of a plant agent takes no margin and keeps 12 px when open", () => {
    render(<Supply item={consumable()} actions={actions()} />);
    const details = lineOf()?.parentElement?.nextElementSibling;
    expect(details?.tagName).toBe("DETAILS");
    expect(classesOf(details)).toContain("open:mb-3");
    expect(classesOf(details).filter((c) => /^-?m[ty]-/.test(c))).toEqual([]);
  });

  it("US-QS-15 the fields of the link form are 12 px apart; the button follows the help's disclosure row without a margin", () => {
    render(<Supply item={consumable()} actions={actions()} />);
    const form = screen.getByRole("form", { name: "Verknüpfung für Neem", hidden: true });
    expect(classesOf(form)).toContain("gap-3");
    expect(classesOf(form).filter((c) => /^-?m[ty]-/.test(c))).toEqual([]);
    const save = screen.getByRole("button", { name: "Verknüpfung sichern", hidden: true });
    expect(classesOf(save.parentElement).filter((c) => /^(gap|mt)-/.test(c))).toEqual([]);
    expect(classesOf(save.previousElementSibling)).toContain("[&>details[open]]:mb-3");
  });
});
