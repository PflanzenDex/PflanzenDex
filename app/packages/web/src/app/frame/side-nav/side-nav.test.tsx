// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import { navItems } from "../../../shared/patterns/navigation/navigation/navigation";
import { SideNav } from "./side-nav";

afterEach(cleanup);

/** Classes that let a browser break a word inside a label or shrink it below its word (US-QS-15, issue 1576). */
const WORD_BREAKING = [
  "break-words",
  "break-all",
  "break-anywhere",
  "min-w-0",
  "hyphens-auto",
  "truncate",
  "text-ellipsis",
];

const classesOf = (el: Element) => el.className.split(/\s+/);

describe("US-QS-15 side navigation with a text mark", () => {
  it("US-QS-15 the label Freunde stays whole next to the badge Noch gesperrt: no class breaks words and the row wraps (issue 1576)", () => {
    render(
      <MemoryRouter>
        <SideNav items={navItems({ locks: { friends: "Noch gesperrt" } })} />
      </MemoryRouter>,
    );
    const sidebar = within(screen.getByRole("navigation", { name: "Hauptnavigation" }));
    const rail = within(screen.getByRole("navigation", { name: "Navigation seitlich" }));

    const sidebarLink = sidebar.getByRole("link", { name: /Freunde/ });
    const sidebarLabel = within(sidebarLink).getByText("Freunde");
    expect(sidebarLink.textContent).toContain("Noch gesperrt");
    for (const name of WORD_BREAKING) expect(classesOf(sidebarLabel)).not.toContain(name);
    expect(classesOf(sidebarLabel)).toContain("whitespace-nowrap");
    // The row wraps as a whole: when label and mark do not fit one row, the mark moves to a line of its own.
    expect(classesOf(sidebarLink)).toContain("flex-wrap");

    const railLink = rail.getByRole("link", { name: /Freunde/ });
    const railLabel = within(railLink).getByText("Freunde");
    expect(railLink.textContent).toContain("Noch gesperrt");
    for (const name of WORD_BREAKING) expect(classesOf(railLabel)).not.toContain(name);
    expect(classesOf(railLabel)).toContain("whitespace-nowrap");
  });
});

describe("US-QS-32 the sidebar and the rail list the five tabs and nothing else (SG-NAV-01, DS-25)", () => {
  const TABS = ["Heute", "Sammlung", "Entdecken", "Freunde", "Konto"];
  const renderAt = (path: string) =>
    render(
      <MemoryRouter initialEntries={[path]}>
        <SideNav items={navItems({})} />
      </MemoryRouter>,
    );
  const bars = () => [
    within(screen.getByRole("navigation", { name: "Hauptnavigation" })),
    within(screen.getByRole("navigation", { name: "Navigation seitlich" })),
  ];

  it("US-QS-32 both list the same five destinations as the tab bar, in the same order, without Prüfliste, Betreiber or a group heading", () => {
    renderAt("/today");
    for (const nav of bars()) {
      // The brand link leads the list; the five destinations follow it.
      const links = nav.getAllByRole("link");
      expect(links).toHaveLength(6);
      expect(links.slice(1).map((l) => l.textContent)).toEqual(TABS);
      expect(nav.queryByRole("link", { name: /Prüfliste|Betreiber/ })).toBeNull();
    }
    expect(screen.queryByText("Verwaltung")).toBeNull();
    expect(screen.queryByRole("group")).toBeNull();
  });

  it("US-QS-32 Konto is the current destination on Prüfliste and on Betreiber in the sidebar and in the rail", () => {
    for (const path of ["/review", "/operator"]) {
      renderAt(path);
      for (const nav of bars())
        expect(
          nav
            .getAllByRole("link")
            .filter((l) => l.getAttribute("aria-current") === "page")
            .map((l) => l.textContent),
          path,
        ).toEqual(["Konto"]);
      cleanup();
    }
  });
});
