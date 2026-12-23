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

    const sidebarLink = sidebar.getByRole("link", { name: /Freunde/ });
    const sidebarLabel = within(sidebarLink).getByText("Freunde");
    expect(sidebarLink.textContent).toContain("Noch gesperrt");
    for (const name of WORD_BREAKING) expect(classesOf(sidebarLabel)).not.toContain(name);
    expect(classesOf(sidebarLabel)).toContain("whitespace-nowrap");
    // The row wraps as a whole: when label and mark do not fit one row, the mark moves to a line of its own.
    expect(classesOf(sidebarLink.firstElementChild as Element)).toContain("flex-wrap");
  });
});

describe("US-QS-32 the sidebar lists the five tabs and nothing else (SG-NAV-01, DS-25)", () => {
  const TABS = ["Heute", "Sammlung", "Entdecken", "Freunde", "Konto"];
  const renderAt = (path: string, who: Parameters<typeof navItems>[0] = {}) =>
    render(
      <MemoryRouter initialEntries={[path]}>
        <SideNav items={navItems(who)} />
      </MemoryRouter>,
    );
  const bars = () => [within(screen.getByRole("navigation", { name: "Hauptnavigation" }))];

  it("US-QS-32 it lists the same five destinations as the tab bar, in the same order, without Prüfliste, Betreiber or a group heading", () => {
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

  it("US-QS-32 Konto is the current destination on Prüfliste and on Betreiber in the sidebar, for an account with the roles", () => {
    for (const path of ["/review", "/operator"]) {
      renderAt(path, { reviewer: true, operator: true });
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

  it("US-QS-32 a plain keeper on /review has no current destination: Konto is current only where the account can open the page", () => {
    renderAt("/review");
    for (const nav of bars())
      expect(
        nav.getAllByRole("link").filter((l) => l.getAttribute("aria-current") === "page"),
      ).toEqual([]);
  });

  it("US-QS-32 the hairline stands before Konto whether Freunde is in the list or not, so it does not follow the switch social", () => {
    for (const who of [{}, { social: false }]) {
      renderAt("/today", who);
      const divider = within(screen.getByRole("navigation", { name: "Hauptnavigation" })).getByRole(
        "separator",
      );
      expect(divider.nextElementSibling?.textContent).toBe("Konto");
      expect(divider.previousElementSibling?.textContent).toBe(
        who.social === false ? "Freunde, Aus" : "Freunde",
      );
      cleanup();
    }
  });

  it("US-QS-32 with social off the sidebar still lists Freunde, with the note Aus, leading to the layer of Freunde in Was die App kann", () => {
    renderAt("/today", { social: false });
    for (const nav of bars()) {
      const link = nav.getByRole("link", { name: /^Freunde/ });
      expect(link.textContent).toContain("Aus");
      expect(link.getAttribute("href")).toBe("/account/functions?sheet=fn-friends");
      expect(nav.getAllByRole("link")).toHaveLength(6);
    }
  });
});

describe("US-QS-32 the sidebar from 1024 px, no navigation rail (SG-NAV-01, DS-25)", () => {
  it("US-QS-32 the sidebar shows from lg, so at 1024 px the labelled sidebar stands and below it the tab bar (no rail between)", () => {
    render(
      <MemoryRouter>
        <SideNav items={navItems({})} />
      </MemoryRouter>,
    );
    const sidebar = screen.getByRole("navigation", { name: "Hauptnavigation" });
    expect(classesOf(sidebar)).toContain("lg:flex");
    expect(classesOf(sidebar)).toContain("hidden");
    // No other width class turns it on: no `md:flex` (a rail band) and no `xl:flex` (the old threshold).
    for (const name of ["md:flex", "xl:flex", "md:block", "xl:block"])
      expect(classesOf(sidebar)).not.toContain(name);
    expect(screen.queryByRole("navigation", { name: "Navigation seitlich" })).toBeNull();
    expect(document.querySelector('[data-side-nav="rail"]')).toBeNull();
  });
});
