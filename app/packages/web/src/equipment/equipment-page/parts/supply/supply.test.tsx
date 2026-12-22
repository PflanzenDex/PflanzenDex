// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent, { type UserEvent } from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Context, type Api } from "@/shared/platform/announcer/context";
import { UNDO_MS } from "@/shared/feedback/undo-row/use-undo";
import type { EquipmentRow, SupplyLevel } from "../../../equipment-api";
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

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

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
      expect(screen.getByRole("button", { name }).getAttribute("aria-disabled")).toBe("true");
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

describe("US-QS-32 · SG-FEED-01 · SG-FEED-03 a saved level shows its undo at the end of the row of 'Vorrat'", () => {
  const undo = () => screen.getByRole("button", { name: /^Rückgängig/ });
  const noUndo = () => screen.queryByRole("button", { name: /^Rückgängig/ });
  const tap = (name: string) => userEvent.setup().click(screen.getByRole("button", { name }));

  it("US-QS-15 · SG-FEED-03 a saved level shows only 'Rückgängig', no result text and no toast", async () => {
    const a = actions();
    const { container } = render(<Supply item={consumable()} actions={a} />);
    await tap("Wird knapp");
    await waitFor(() => expect(undo().textContent).toBe("Rückgängig"));
    expect(container.textContent).not.toContain("Vorrat:");
    expect(screen.queryByRole("button", { name: "Meldung schließen" })).toBeNull();
    expect(a.onSupply).toHaveBeenCalledWith(expect.objectContaining({ id: "c1" }), "low");
  });

  it("US-QS-32 · SG-FEED-03 the undo sends the level from before again and takes the button away", async () => {
    const a = actions();
    render(<Supply item={consumable()} actions={a} />);
    await tap("Leer");
    await userEvent.setup().click(await screen.findByRole("button", { name: /^Rückgängig/ }));
    await waitFor(() => expect(a.onSupply).toHaveBeenCalledTimes(2));
    expect(a.onSupply).toHaveBeenLastCalledWith(expect.objectContaining({ id: "c1" }), "available");
    await waitFor(() => expect(noUndo()).toBeNull());
  });

  it("US-QS-32 · P-10 a refused write shows no undo: the refusal shows in the layer", async () => {
    const a = { ...actions(), onSupply: vi.fn(async () => false) };
    render(<Supply item={consumable()} actions={a} />);
    await tap("Leer");
    await waitFor(() => expect(a.onSupply).toHaveBeenCalled());
    expect(noUndo()).toBeNull();
  });

  it("US-QS-32 · SG-FEED-04 the result and the undo are announced once through the shared live region", async () => {
    const announce = vi.fn();
    const api: Api = { announce, buffer: vi.fn(), note: null };
    render(
      <Context.Provider value={api}>
        <Supply item={consumable()} actions={actions()} />
      </Context.Provider>,
    );
    await tap("Wird knapp");
    await waitFor(() =>
      expect(announce).toHaveBeenCalledWith("Vorrat von „Neem“ ist jetzt „Wird knapp“."),
    );
    await userEvent.setup().click(undo());
    await waitFor(() => expect(announce).toHaveBeenCalledWith("Vorrat von „Neem“ zurückgesetzt."));
    expect(announce).toHaveBeenCalledTimes(2);
  });
});

describe("US-QS-15 SG-SHAPE-07 SG-SHAPE-09 the distances of a consumable (issues 3073 and 3119)", () => {
  const classesOf = (el: Element | null | undefined) => el?.className.split(" ") ?? [];

  /** The block of the label row and the control. */
  const fieldOf = () =>
    screen.getByRole("group", { name: "Vorrat von Neem" }).parentElement?.parentElement;

  it("US-QS-15 SG-SHAPE-09 at rest nothing is reserved below the control: the next block follows 12 px later, as after any field", () => {
    const { container } = render(
      <Supply item={consumable({ type: "Substrate" })} actions={actions()} />,
    );
    const root = container.firstElementChild;
    expect(root?.querySelector('[class*="min-h-[1lh]"]')).toBeNull();
    expect(root?.lastElementChild).toBe(fieldOf());
    expect(classesOf(root)).toEqual(expect.arrayContaining(["mt-3", "not-last:mb-3"]));
    expect(classesOf(root).filter((c) => c.startsWith("gap-"))).toEqual([]);
  });

  it("US-QS-15 SG-SHAPE-07 the disclosure row of a plant agent follows the control without a margin and keeps 12 px when open", () => {
    const { container } = render(<Supply item={consumable()} actions={actions()} />);
    const details = fieldOf()?.nextElementSibling;
    expect(details?.tagName).toBe("DETAILS");
    expect(classesOf(details)).toContain("open:mb-3");
    expect(classesOf(details).filter((c) => /^-?m[ty]-/.test(c))).toEqual([]);
    expect(classesOf(container.firstElementChild)).not.toContain("not-last:mb-3");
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

/** The supply as the page runs it: a write keeps the actions busy until it is answered, then the reload shows its level. */
function WrittenSupply(props: { send: (level: SupplyLevel) => Promise<void> }) {
  const [item, setItem] = useState(consumable());
  const [busy, setBusy] = useState(false);
  const onSupply = async (_: EquipmentRow, supply: SupplyLevel) => {
    setBusy(true);
    await props.send(supply);
    setItem((i) => ({ ...i, supply }));
    setBusy(false);
    return true;
  };
  return <Supply item={item} actions={{ busy, onSupply, onLink: vi.fn() }} />;
}

/** Writes that stay unresolved until `finish` answers the oldest one. */
function pending() {
  const open: (() => void)[] = [];
  const sent: SupplyLevel[] = [];
  return {
    sent,
    send: (level: SupplyLevel) => {
      sent.push(level);
      return new Promise<void>((resolve) => open.push(resolve));
    },
    finish: () => act(async () => open.shift()?.()),
  };
}

async function tabTo(user: UserEvent, target: HTMLElement) {
  for (let i = 0; i < 20 && document.activeElement !== target; i++) await user.tab();
  expect(document.activeElement).toBe(target);
}

describe("US-QS-15 the keyboard focus stays on the supply while it is saved and undone (issue 3130)", () => {
  const level = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
  const undo = () => screen.getByRole("button", { name: /^Rückgängig/ });

  it("US-QS-15 a keyboard save keeps the focus on the chosen segment, during the write and after it, and a second Enter sends nothing", async () => {
    const write = pending();
    render(<WrittenSupply send={write.send} />);
    const user = userEvent.setup();
    await tabTo(user, level("Wird knapp"));
    await user.keyboard("{Enter}");
    expect(document.activeElement).toBe(level("Wird knapp"));
    expect(level("Wird knapp").disabled).toBe(false);
    expect(level("Wird knapp").getAttribute("aria-disabled")).toBe("true");
    await user.keyboard("{Enter}");
    expect(write.sent).toEqual(["low"]);
    await write.finish();
    expect(document.activeElement).toBe(level("Wird knapp"));
    expect(level("Wird knapp").getAttribute("aria-pressed")).toBe("true");
    expect(level("Wird knapp").getAttribute("aria-disabled")).toBeNull();
  });

  it("US-QS-15 Enter on 'Rückgängig' puts the focus on the level that comes back, during the undo write and after it", async () => {
    const write = pending();
    render(<WrittenSupply send={write.send} />);
    const user = userEvent.setup();
    await tabTo(user, level("Leer"));
    await user.keyboard("{Enter}");
    await write.finish();
    await tabTo(user, undo());
    await user.keyboard("{Enter}");
    // The focus is not on the level pressed when the undo was taken ("Leer"), but on the restored one.
    expect(document.activeElement).toBe(level("Vorhanden"));
    expect(level("Vorhanden").disabled).toBe(false);
    await write.finish();
    expect(write.sent).toEqual(["empty", "available"]);
    expect(document.activeElement).toBe(level("Vorhanden"));
    expect(level("Vorhanden").getAttribute("aria-pressed")).toBe("true");
  });

  it("US-QS-15 when the undo window ends with the focus on 'Rückgängig', the focus goes to the chosen level", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const write = pending();
    render(<WrittenSupply send={write.send} />);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await tabTo(user, level("Wird knapp"));
    await user.keyboard("{Enter}");
    await write.finish();
    await tabTo(user, undo());
    await act(async () => {
      vi.advanceTimersByTime(UNDO_MS);
    });
    expect(screen.queryByRole("button", { name: /^Rückgängig/ })).toBeNull();
    expect(document.activeElement).toBe(level("Wird knapp"));
  });
});
