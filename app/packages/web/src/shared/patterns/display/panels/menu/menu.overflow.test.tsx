// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Menu } from "./menu";
import { MenuOverflow } from "./menu.overflow";

afterEach(cleanup);

describe("US-QS-15 · SG-HEAD-04 a Menu takes the entries that the bar's row could not fit (issue 3067)", () => {
  it("US-QS-15 the yielded entries stand first, the menu's own entries follow after a separator", async () => {
    const onEdit = vi.fn();
    render(
      <MenuOverflow value={[{ label: "Bearbeiten", onSelect: onEdit }]}>
        <Menu
          label="Weitere Aktionen"
          items={[{ label: "Löschen", destructive: true, onSelect: vi.fn() }]}
        />
      </MenuOverflow>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Weitere Aktionen" }));
    const entries = screen.getAllByRole("menuitem");
    expect(entries.map((entry) => entry.textContent)).toEqual(["Bearbeiten", "Löschen"]);
    expect(screen.getByRole("menu").querySelector("hr")).not.toBeNull();
    await userEvent.click(entries[0] as HTMLElement);
    expect(onEdit).toHaveBeenCalledOnce();
  });

  it("US-QS-15 without a provider, and with no yielded entry, the menu is the same as before", async () => {
    render(
      <>
        <Menu label="Eins" items={[{ label: "A", onSelect: vi.fn() }]} />
        <MenuOverflow value={[]}>
          <Menu label="Zwei" items={[{ label: "B", onSelect: vi.fn() }]} />
        </MenuOverflow>
      </>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Eins" }));
    expect(screen.getAllByRole("menuitem").map((entry) => entry.textContent)).toEqual(["A"]);
    expect(screen.getByRole("menu").querySelector("hr")).toBeNull();
    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByRole("button", { name: "Zwei" }));
    expect(screen.getAllByRole("menuitem").map((entry) => entry.textContent)).toEqual(["B"]);
    expect(screen.getByRole("menu").querySelector("hr")).toBeNull();
  });

  it("US-QS-15 a yielded entry runs after the menu closed and returned the focus to its trigger", async () => {
    const seen: (Element | null)[] = [];
    render(
      <MenuOverflow
        value={[{ label: "Bearbeiten", onSelect: () => seen.push(document.activeElement) }]}
      >
        <Menu label="Weitere Aktionen" items={[]} />
      </MenuOverflow>,
    );
    const trigger = screen.getByRole("button", { name: "Weitere Aktionen" });
    await userEvent.click(trigger);
    await userEvent.click(screen.getByRole("menuitem", { name: "Bearbeiten" }));
    expect(seen).toEqual([trigger]);
  });
});
