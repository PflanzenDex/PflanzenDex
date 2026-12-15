// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Menu, type MenuItem } from "./menu";

afterEach(cleanup);

/** The menu "Ansicht" of a list: the arrangement with the current choice checked, a separator, secondary lists. */
function setup(overrides?: { triggerText?: string; items?: readonly MenuItem[] }) {
  const onGroup = vi.fn();
  const onArchive = vi.fn();
  const items: readonly MenuItem[] = overrides?.items ?? [
    { label: "Alle", checked: true, onSelect: () => undefined },
    { label: "Nach Pflegephase", checked: false, onSelect: onGroup },
    { label: "Archiv", separated: true, onSelect: onArchive },
    { label: "Standorte und Lichtzonen verwalten", onSelect: () => undefined },
  ];
  render(<Menu label="Ansicht" triggerText={overrides?.triggerText ?? "Ansicht"} items={items} />);
  return { onGroup, onArchive, trigger: () => screen.getByRole("button", { name: "Ansicht" }) };
}

describe("Menu with a text trigger and choices (US-QS-32, SG-HEAD-05, SG-CTRL-02)", () => {
  it("US-QS-32 a text trigger shows its words, is named by them and still announces a menu", () => {
    const { trigger } = setup();
    expect(trigger().textContent).toBe("Ansicht");
    expect(trigger().getAttribute("aria-label")).toBeNull();
    expect(trigger().getAttribute("aria-haspopup")).toBe("menu");
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
    expect(trigger().className).toContain("min-h-[44px]");
    expect(trigger().querySelector("svg")).toBeNull();
  });

  it("US-QS-32 without a text trigger the trigger stays the named icon button", () => {
    render(
      <Menu
        label="Weitere Aktionen"
        items={[{ label: "Bearbeiten", onSelect: () => undefined }]}
      />,
    );
    const trigger = screen.getByRole("button", { name: "Weitere Aktionen" });
    expect(trigger.getAttribute("aria-label")).toBe("Weitere Aktionen");
    expect(trigger.querySelector("svg")).not.toBeNull();
  });

  it("US-QS-32 an entry with a choice is a menu radio with its state, the others stay menu items", async () => {
    const user = userEvent.setup();
    const { trigger } = setup();
    await user.click(trigger());
    const alle = screen.getByRole("menuitemradio", { name: "Alle" });
    expect(alle.getAttribute("aria-checked")).toBe("true");
    expect(
      screen.getByRole("menuitemradio", { name: "Nach Pflegephase" }).getAttribute("aria-checked"),
    ).toBe("false");
    expect(screen.getByRole("menuitem", { name: "Archiv" })).toBeTruthy();
    expect(screen.queryByRole("menuitemradio", { name: "Archiv" })).toBeNull();
  });

  it("US-QS-32 the check mark is a decorative icon on the chosen entry and every entry keeps the room for it", async () => {
    const user = userEvent.setup();
    const { trigger } = setup();
    await user.click(trigger());
    const alle = screen.getByRole("menuitemradio", { name: "Alle" });
    const mark = alle.querySelector("svg");
    expect(mark?.getAttribute("aria-hidden")).toBe("true");
    expect(mark?.getAttribute("class")).toContain("opacity-100");
    const other = screen.getByRole("menuitemradio", { name: "Nach Pflegephase" });
    expect(other.querySelector("svg")?.getAttribute("class")).toContain("opacity-0");
    // The secondary lists carry no mark and no gap: they are pages, not choices.
    expect(screen.getByRole("menuitem", { name: "Archiv" }).querySelector("svg")).toBeNull();
  });

  it("US-QS-32 a separated entry stands after a separator that is not a stop of the keyboard", async () => {
    const user = userEvent.setup();
    const { trigger } = setup();
    await user.click(trigger());
    const menu = screen.getByRole("menu", { name: "Ansicht" });
    const separators = within(menu).getAllByRole("separator");
    expect(separators).toHaveLength(1);
    expect(separators[0]?.nextElementSibling).toBe(
      screen.getByRole("menuitem", { name: "Archiv" }),
    );
    expect(separators[0]?.getAttribute("tabindex")).toBeNull();
  });

  it("US-QS-32 opening puts the focus on the chosen entry, not on the first one", async () => {
    const user = userEvent.setup();
    const { trigger } = setup({
      items: [
        { label: "Alle", checked: false, onSelect: () => undefined },
        { label: "Nach Pflegephase", checked: true, onSelect: () => undefined },
        { label: "Archiv", separated: true, onSelect: () => undefined },
      ],
    });
    await user.click(trigger());
    expect(document.activeElement).toBe(
      screen.getByRole("menuitemradio", { name: "Nach Pflegephase" }),
    );
  });

  it("US-QS-32 without a chosen entry the focus lands on the first entry as before", async () => {
    const user = userEvent.setup();
    const { trigger } = setup({
      items: [
        { label: "Archiv", onSelect: () => undefined },
        { label: "Standorte", onSelect: () => undefined },
      ],
    });
    await user.click(trigger());
    expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "Archiv" }));
  });

  it("US-QS-32 the arrow keys walk over radios and items alike, skip the separator and wrap", async () => {
    const user = userEvent.setup();
    const { trigger } = setup();
    await user.click(trigger());
    expect(document.activeElement).toBe(screen.getByRole("menuitemradio", { name: "Alle" }));
    await user.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(
      screen.getByRole("menuitemradio", { name: "Nach Pflegephase" }),
    );
    await user.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "Archiv" }));
    await user.keyboard("{End}");
    expect(document.activeElement).toBe(
      screen.getByRole("menuitem", { name: "Standorte und Lichtzonen verwalten" }),
    );
    await user.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(screen.getByRole("menuitemradio", { name: "Alle" }));
  });

  it("US-QS-32 choosing a radio runs its action, closes the menu and returns the focus to the trigger", async () => {
    const user = userEvent.setup();
    const { trigger, onGroup } = setup();
    await user.click(trigger());
    await user.click(screen.getByRole("menuitemradio", { name: "Nach Pflegephase" }));
    expect(onGroup).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(trigger());
  });

  it("US-QS-32 choosing a secondary list runs its action and closes the menu", async () => {
    const user = userEvent.setup();
    const { trigger, onArchive } = setup();
    await user.click(trigger());
    await user.click(screen.getByRole("menuitem", { name: "Archiv" }));
    expect(onArchive).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu")).toBeNull();
  });
});
