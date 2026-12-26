// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { AppBarSlotProvider } from "@/shared/patterns/navigation/page-header/app-bar-slot/app-bar-slot";
import { PageHeader } from "@/shared/patterns/navigation/page-header/page-header";
import { GlobalHeader } from "./global-header";

/** The shell's bar with a page under it: the page's header claims the bar while it is mounted. */
function Shell(props: { page?: boolean }) {
  return (
    <MemoryRouter>
      <AppBarSlotProvider>
        <GlobalHeader />
        <main>
          {props.page ? (
            <PageHeader title="Tauschbörse" back={{ label: "Zurück zu Freunde", to: "/friends" }} />
          ) : (
            <p>Inhalt</p>
          )}
        </main>
      </AppBarSlotProvider>
    </MemoryRouter>
  );
}

const brand = () => screen.queryByRole("link", { name: "PflanzenDéx, zu Heute" });
const slot = () => document.querySelector("[data-app-bar-slot]") as HTMLElement;

afterEach(cleanup);
beforeEach(() => setViewportWidth(360));

describe("US-QS-32 · SG-HEAD-02 GlobalHeader: the top bar shows no brand, claimed or not", () => {
  it.each([360, 768, 1023])(
    "US-QS-32 · SG-HEAD-02 at %i px the bar shows no brand while no page claims it: it stays, empty, and holds its height",
    (width) => {
      setViewportWidth(width);
      render(<Shell />);
      const bar = screen.getByRole("banner");
      expect(brand()).toBeNull();
      expect(within(bar).queryAllByRole("link")).toHaveLength(0);
      expect(bar.textContent).toBe("");
      expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
      expect(slot().children).toHaveLength(0);
      // The slot keeps the height of a page's title row, so the bar does not jump when a page claims it (US-QS-14).
      expect(slot().className).toContain("min-h-[44px]");
      expect(slot().className).not.toContain("empty:hidden");
    },
  );

  it("US-QS-32 · SG-HEAD-02 the bar carries the title of a page header and no brand while a page claims it", () => {
    render(<Shell page />);
    expect(brand()).toBeNull();
    expect(slot().querySelector("h1")?.textContent).toBe("Tauschbörse");
  });

  it("US-QS-32 · SG-HEAD-02 the bar is empty again, and shows no brand, once the page with the header is gone", () => {
    const { rerender } = render(<Shell page />);
    expect(brand()).toBeNull();
    rerender(<Shell />);
    expect(brand()).toBeNull();
    expect(screen.getByRole("banner").textContent).toBe("");
    expect(slot().children).toHaveLength(0);
  });

  it.each([768, 1023])(
    "US-QS-32 · SG-HEAD-01 at %i px (md to below lg) the page's title and its way back stand in the bar, and no brand",
    (width) => {
      setViewportWidth(width);
      render(<Shell page />);
      expect(brand()).toBeNull();
      expect(slot().querySelector("h1")?.textContent).toBe("Tauschbörse");
      expect(within(slot()).getByRole("link", { name: "Zurück zu Freunde" })).toBeTruthy();
      expect(document.querySelector("main h1")).toBeNull();
    },
  );

  it("US-QS-32 · DS-25 the bar is hidden from lg (1024 px) and not from md: no `md:hidden`, `lg:hidden` instead", () => {
    render(<Shell />);
    const classes = screen.getByRole("banner").className.split(" ");
    expect(classes).toContain("lg:hidden");
    expect(classes).not.toContain("md:hidden");
  });

  it("US-QS-32 from lg (1024 px) the header is not in the bar at all: the page keeps its header in the content, and no brand is in the DOM", () => {
    setViewportWidth(1024);
    render(<Shell page />);
    expect(brand()).toBeNull();
    expect(slot().children).toHaveLength(0);
    expect(document.querySelector("main h1")?.textContent).toBe("Tauschbörse");
  });
});
