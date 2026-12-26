// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Bell } from "lucide-react";
import { MemoryRouter, useLocation, useNavigationType } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EmptyState } from "./empty-state";

afterEach(cleanup);

describe("EmptyState (US-QS-07, DS-26, P-09)", () => {
  it("US-QS-07 · DS-26 shows title, description and the next step as a focusable 44 px button", async () => {
    const onClick = vi.fn();
    render(
      <EmptyState
        title="Noch keine Pflanzen"
        description="Lege deine erste Pflanze an."
        action={{ label: "Pflanze anlegen", onClick }}
      />,
    );
    expect(screen.getByRole("heading", { name: "Noch keine Pflanzen" })).toBeTruthy();
    expect(screen.getByText("Lege deine erste Pflanze an.")).toBeTruthy();
    const button = screen.getByRole("button", { name: "Pflanze anlegen" });
    expect(button.className).toContain("min-h-[44px]");
    await userEvent.tab();
    expect(document.activeElement).toBe(button);
    await userEvent.keyboard("{Enter}");
    expect(onClick).toHaveBeenCalledOnce();
  });

  it("US-QS-07 · DS-26 the error variant is announced as an alert and still offers an action", () => {
    render(
      <EmptyState
        variant="error"
        title="Laden fehlgeschlagen"
        action={{ label: "Erneut versuchen", onClick: () => undefined }}
      />,
    );
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Erneut versuchen" })).toBeTruthy();
  });

  it("US-QS-32 · SG-BTN-01 the error state's next step is a tinted button, not an outline one", () => {
    render(
      <EmptyState
        variant="error"
        title="Laden fehlgeschlagen"
        action={{ label: "Erneut versuchen", onClick: () => undefined }}
      />,
    );
    const classes = screen.getByRole("button", { name: "Erneut versuchen" }).className.split(/\s+/);
    expect(classes).toContain("bg-accent");
    expect(classes.some((c) => /^border(-|$)/.test(c))).toBe(false);
  });

  it("US-QS-21 compact drops the icon tile and keeps the title and the next step (issue 1343)", () => {
    const { container } = render(
      <EmptyState compact title="Leer" action={{ label: "Weiter", href: "/x" }} />,
    );
    expect(container.querySelector('[aria-hidden="true"]')).toBeNull();
    expect(screen.getByRole("heading", { name: "Leer" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Weiter" })).toBeTruthy();
  });

  it("US-QS-15 SG-STATE-09 SG-SHAPE-05 a state has 24 px padding and 16 px between its parts, compact 12 px, and no shadow", () => {
    const { container, rerender } = render(<EmptyState title="Leer" />);
    const box = () => (container.firstChild as HTMLElement).className.split(" ");
    expect(box()).toEqual(expect.arrayContaining(["p-6", "gap-4"]));
    expect(box().join(" ")).not.toContain("shadow");
    rerender(<EmptyState compact title="Leer" />);
    expect(box()).toEqual(expect.arrayContaining(["p-3", "gap-2"]));
    expect(box().join(" ")).not.toContain("shadow");
  });

  it("US-QS-32 issue 2769 item 6 a meta line sits between the title and the description, in the text size of the description", () => {
    const { container } = render(
      <EmptyState
        compact
        title="Für jetzt durch"
        meta={<span data-testid="meta">1 angefragt · 2 abgelehnt</span>}
        description="Neue Angebote erscheinen hier von selbst."
      />,
    );
    const meta = screen.getByTestId("meta");
    const description = screen.getByText("Neue Angebote erscheinen hier von selbst.");
    const title = screen.getByRole("heading", { name: "Für jetzt durch" });
    expect(meta.closest("p")?.className).toContain("text-sm");
    // Title, meta line, description: in this order inside the one card.
    expect(title.compareDocumentPosition(meta) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(
      meta.compareDocumentPosition(description) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(container.querySelectorAll("p")).toHaveLength(2);
  });

  it("US-QS-32 issue 2769 item 6 without a meta line the state has no empty paragraph", () => {
    const { container } = render(<EmptyState title="Leer" description="Nichts da." />);
    expect(container.querySelectorAll("p")).toHaveLength(1);
  });

  it("US-QS-07 · DS-26 an action can be a link", () => {
    render(<EmptyState title="Leer" action={{ label: "Zum Pokédex", href: "/pokedex" }} />);
    expect(screen.getByRole("link", { name: "Zum Pokédex" }).getAttribute("href")).toBe("/pokedex");
  });

  it("US-QS-32 · SG-NAV-09 an action can lead to another address of the app, replacing the entry of the page that has nothing to show", async () => {
    function Where() {
      const { pathname } = useLocation();
      return <p data-testid="where">{`${pathname} ${useNavigationType()}`}</p>;
    }
    render(
      <MemoryRouter initialEntries={["/collection/species/x"]}>
        <EmptyState
          variant="error"
          title="Die Art konnte nicht geladen werden"
          action={{ label: "Zurück zur Sammlung", to: "/collection", replace: true }}
        />
        <Where />
      </MemoryRouter>,
    );
    const link = screen.getByRole("link", { name: "Zurück zur Sammlung" });
    expect(link.getAttribute("href")).toBe("/collection");
    await userEvent.click(link);
    expect(screen.getByTestId("where").textContent).toBe("/collection REPLACE");
  });

  it("US-QS-14 · Greenhouse look: card surface with an icon tile and the next step", () => {
    const { container } = render(<EmptyState title="Leer" action={{ label: "Los", href: "/x" }} />);
    expect((container.firstChild as HTMLElement).className).toContain("rounded-card");
    expect(container.querySelector('[aria-hidden="true"].rounded-tile.bg-accent')).not.toBeNull();
    expect(screen.getByRole("link", { name: "Los" })).toBeTruthy();
  });

  it("US-QS-32 · SG-ICON-01 the empty mark is a lucide Sprout by default, decorative and hidden", () => {
    const { container } = render(<EmptyState title="Leer" />);
    const svg = container.querySelector("svg.lucide-sprout");
    expect(svg).not.toBeNull();
    expect(svg?.getAttribute("aria-hidden")).toBe("true");
    expect(container.textContent).not.toContain("🌱");
  });

  it("US-QS-32 · SG-ICON-01 an empty state draws the icon its caller passes", () => {
    const { container } = render(<EmptyState title="Leer" icon={Bell} />);
    expect(container.querySelector("svg.lucide-bell")).not.toBeNull();
    expect(container.querySelector("svg.lucide-sprout")).toBeNull();
  });

  it("US-QS-32 · SG-STATE-03 the error draws its own red circle mark on a neutral tile, never the green accent tile", () => {
    const { container } = render(
      <EmptyState
        variant="error"
        title="Laden fehlgeschlagen"
        action={{ label: "Erneut versuchen", onClick: () => undefined }}
      />,
    );
    const mark = container.querySelector("svg.lucide-circle-alert");
    expect(mark).not.toBeNull();
    expect(mark?.getAttribute("aria-hidden")).toBe("true");
    expect(mark?.getAttribute("class")).toContain("text-destructive");
    const tile = mark?.parentElement;
    expect(tile?.className).toContain("bg-muted");
    expect(tile?.className).not.toContain("bg-accent");
    expect(container.querySelector("svg.lucide-sprout")).toBeNull();
  });

  it("US-QS-32 · SG-STATE-03 a page-level state (level 1) is the one h1 of its view, the title keeps its size", () => {
    render(<EmptyState level={1} title="Diese Seite gibt es nicht" />);
    expect(
      screen.getByRole("heading", { level: 1, name: "Diese Seite gibt es nicht" }),
    ).toBeTruthy();
    expect(screen.queryByRole("heading", { level: 2 })).toBeNull();
  });

  it("US-QS-32 · SG-BTN-01 a secondary action is a plain button after the filled one and runs its handler", async () => {
    const onPrimary = vi.fn();
    const onSecondary = vi.fn();
    render(
      <EmptyState
        level={1}
        title="Etikett ohne Pflanze"
        action={{ label: "Pflanze anlegen", onClick: onPrimary }}
        secondary={{ label: "Zur Sammlung", onClick: onSecondary }}
      />,
    );
    const filled = screen.getByRole("button", { name: "Pflanze anlegen" });
    const plain = screen.getByRole("button", { name: "Zur Sammlung" });
    expect(filled.className.split(/\s+/)).toContain("bg-primary");
    expect(plain.className.split(/\s+/)).toContain("text-primary");
    expect(plain.className.split(/\s+/)).not.toContain("bg-accent");
    await userEvent.click(plain);
    expect(onSecondary).toHaveBeenCalledOnce();
    expect(onPrimary).not.toHaveBeenCalled();
  });

  it("US-QS-32 · SG-BTN-01 without a secondary action the state shows only its primary button (callers unchanged)", () => {
    render(<EmptyState title="Leer" action={{ label: "Los", href: "/x" }} />);
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("US-QS-32 a secondary action can be a link to its target", () => {
    render(
      <EmptyState
        title="Etikett ohne Pflanze"
        action={{ label: "Pflanze anlegen", href: "/collection/new" }}
        secondary={{ label: "Zur Sammlung", href: "/collection" }}
      />,
    );
    expect(screen.getByRole("link", { name: "Zur Sammlung" }).getAttribute("href")).toBe(
      "/collection",
    );
  });

  it("US-QS-32 · SG-ICON-01 no exclamation mark and no emoji stand in for an icon", () => {
    const { container } = render(
      <EmptyState
        variant="error"
        title="Laden fehlgeschlagen"
        action={{ label: "Erneut versuchen", onClick: () => undefined }}
      />,
    );
    expect(container.textContent).not.toContain("!");
    expect(container.textContent).not.toContain("🌱");
    const empty = render(<EmptyState title="Leer" />);
    expect(empty.container.textContent).not.toContain("🌱");
  });
});

describe("US-QS-30 an empty state whose next step writes at once", () => {
  afterEach(() => vi.restoreAllMocks());

  it("US-QS-30 · offline the step does not run and says why next to it", async () => {
    vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
    const onClick = vi.fn();
    render(
      <EmptyState
        title="Keine Zonen"
        action={{ label: "Zonen anlegen", onClick, needsNetwork: true }}
      />,
    );
    const button = screen.getByRole("button", { name: "Zonen anlegen" });
    await userEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
    const reason = document.getElementById(button.getAttribute("aria-describedby") ?? "");
    expect(reason?.textContent).toBe("Du bist offline. Das geht erst wieder mit Verbindung.");
  });
});
