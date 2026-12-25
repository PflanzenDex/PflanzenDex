// @vitest-environment jsdom
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Menu } from "@/shared/patterns/display/panels/menu/menu";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { AppBarSlotProvider, useAppBarSlot } from "../app-bar-slot/app-bar-slot";
import { PageHeader, type PageActions } from "../page-header";
import { BarTextAction } from "./bar-text-action/bar-text-action";

/*
 * US-QS-15, SG-HEAD-04, issue 3067: the top bar is always one row of 45 px. When the title and the actions do not fit, the
 * row yields in a fixed order: the parent's title beside the chevron goes, then the text action moves into the menu,
 * then the title takes a second line. Nothing wraps to a second row. jsdom has no layout, so the tests state which
 * stage the real browser would end in: the title "overflows" its box while the row is in an earlier stage.
 */

const BACK = { label: "Zurück zu Freunde", to: "/friends" };

/** The bar of the shell in miniature, and the page inside a router (the way back is a link). */
function Bar() {
  const bar = useAppBarSlot();
  return <div data-app-bar-slot="" ref={bar?.setElement} />;
}
function inBar(page: ReactElement) {
  return (
    <MemoryRouter initialEntries={["/friends/exchange"]}>
      <AppBarSlotProvider>
        <Bar />
        <Routes>
          <Route path="/friends/exchange" element={page} />
          <Route path="/friends/devices" element={<p>Geräte-Seite</p>} />
        </Routes>
      </AppBarSlotProvider>
    </MemoryRouter>
  );
}

/**
 * Stands in for the layout: the h1 is wider than its box (`scrollWidth` over `clientWidth`) until the row has reached the
 * stage that `stageOf` names for its text. The row is 300 px wide unless `row` says otherwise.
 */
function layout(stageOf: (title: string) => number, row = () => 300) {
  const stageOfRow = (element: HTMLElement) =>
    Number(element.closest("[data-page-header]")?.getAttribute("data-bar-stage") ?? 0);
  Object.defineProperty(HTMLElement.prototype, "scrollWidth", {
    configurable: true,
    get(this: HTMLElement) {
      return this.tagName === "H1" && stageOfRow(this) < stageOf(this.textContent ?? "")
        ? 400
        : 100;
    },
  });
  Object.defineProperty(HTMLElement.prototype, "clientWidth", {
    configurable: true,
    get(this: HTMLElement) {
      return this.hasAttribute("data-page-header") ? row() : 200;
    },
  });
}

/** A `ResizeObserver` that the test fires itself: `to` gives the row another width, as turning the phone does. */
function resizableRow(start: number) {
  let width = start;
  let notify: () => void = () => undefined;
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: () => void) {
        notify = callback;
      }
      observe() {}
      disconnect() {}
    },
  );
  const to = (next: number) => {
    width = next;
    act(() => notify());
  };
  return { width: () => width, to };
}

const stage = () => document.querySelector("[data-page-header]")?.getAttribute("data-bar-stage");
const row = () => document.querySelector("[data-page-header]") as HTMLElement;
const title = () => screen.getByRole("heading", { level: 1 });

function deviceActions(onEdit = vi.fn(), onDelete = vi.fn()): PageActions {
  return [
    <BarTextAction key="edit" label="Bearbeiten" variant="tinted" opensDialog onSelect={onEdit} />,
    <Menu
      key="more"
      label="Mehr"
      items={[{ label: "Löschen", destructive: true, onSelect: onDelete }]}
    />,
  ];
}

beforeEach(() => setViewportWidth(360));
afterEach(() => {
  cleanup();
  Reflect.deleteProperty(HTMLElement.prototype, "scrollWidth");
  Reflect.deleteProperty(HTMLElement.prototype, "clientWidth");
  vi.unstubAllGlobals();
});

describe("US-QS-15 · SG-HEAD-04 the top bar is one row: what yields, and in which order (issue 3067)", () => {
  it("US-QS-15 a title that fits keeps everything: the parent's title, the text action and the menu on one row", () => {
    layout(() => 0);
    render(inBar(<PageHeader title="Lampe" back={BACK} actions={deviceActions()} />));
    expect(stage()).toBe("0");
    expect(screen.getByRole("link", { name: "Zurück zu Freunde" }).textContent).toBe("Freunde");
    expect(within(row()).getByRole("button", { name: "Bearbeiten" })).toBeTruthy();
    expect(within(row()).getByRole("button", { name: "Mehr" })).toBeTruthy();
  });

  it("US-QS-15 · SG-HEAD-04 the parent's title goes first: the chevron stands alone, the text action stays", () => {
    layout(() => 1);
    render(inBar(<PageHeader title="Pflanzenlampe LED" back={BACK} actions={deviceActions()} />));
    expect(stage()).toBe("1");
    // The name of the way back stays whole (WCAG 2.5.3): only the visible words are gone.
    expect(screen.getByRole("link", { name: "Zurück zu Freunde" }).textContent).toBe("");
    expect(within(row()).getByRole("button", { name: "Bearbeiten" })).toBeTruthy();
  });

  it("US-QS-15 · SG-HEAD-04 then the text action moves into the menu, in front of its own entries", async () => {
    layout(() => 2);
    const onEdit = vi.fn();
    render(
      inBar(<PageHeader title="Pflanzenlampe LED" back={BACK} actions={deviceActions(onEdit)} />),
    );
    expect(stage()).toBe("2");
    expect(within(row()).queryByRole("button", { name: "Bearbeiten" })).toBeNull();
    const more = within(row()).getByRole("button", { name: "Mehr" });
    await userEvent.click(more);
    expect(screen.getAllByRole("menuitem").map((entry) => entry.textContent)).toEqual([
      "Bearbeiten",
      "Löschen",
    ]);
    await userEvent.click(screen.getByRole("menuitem", { name: "Bearbeiten" }));
    // The layer of the form returns the focus to the control that opened it: the menu's trigger, which stays.
    expect(onEdit).toHaveBeenCalledWith(more);
    expect(document.activeElement).toBe(more);
  });

  it("US-QS-15 · SG-HEAD-04 last the title takes a second line inside the bar: two lines, tight leading, no wrap of the row", () => {
    layout(() => 3);
    render(inBar(<PageHeader title="Pflanzenlampe LED" back={BACK} actions={deviceActions()} />));
    expect(stage()).toBe("3");
    const classes = title().className.split(" ");
    expect(classes).toContain("line-clamp-2");
    expect(classes).toContain("leading-[1.15]");
    expect(classes).not.toContain("whitespace-nowrap");
    expect(classes).toContain("min-w-0");
    // Two lines of 17 px at that leading are 39 px: the 44 px row holds them.
    expect(row().className.split(" ")).toContain("min-h-[44px]");
  });

  it("US-QS-15 · SG-HEAD-04 the title is one line on the row in stages 0 to 2, and the actions never wrap to a second row", () => {
    for (const at of [0, 1, 2, 3]) {
      layout(() => at);
      const view = render(
        inBar(<PageHeader title="Pflanzenlampe LED" back={BACK} actions={deviceActions()} />),
      );
      const classes = row().className.split(" ");
      expect(stage()).toBe(String(at));
      expect(classes).toContain("flex-nowrap");
      expect(classes).not.toContain("flex-wrap");
      if (at < 3) expect(title().className.split(" ")).toContain("whitespace-nowrap");
      for (const action of Array.from(row().querySelectorAll("[data-page-header] > div"))) {
        expect(action.className).toContain("shrink-0");
      }
      view.unmount();
    }
  });

  it("US-QS-15 with no text action there is nothing to move: the row goes from the chevron straight to the second line", () => {
    layout(() => 2);
    render(
      inBar(
        <PageHeader
          title="Pflanzenlampe LED"
          back={BACK}
          actions={[
            <Menu key="more" label="Mehr" items={[{ label: "Löschen", onSelect: vi.fn() }]} />,
          ]}
        />,
      ),
    );
    expect(stage()).toBe("3");
    expect(within(row()).getAllByRole("button")).toHaveLength(1);
  });

  it("US-QS-15 a text action that is alone in the row moves into a menu of its own, named 'Weitere Aktionen'", async () => {
    layout(() => 2);
    const onEdit = vi.fn();
    render(
      inBar(
        <PageHeader
          title="Pflanzenlampe LED"
          back={BACK}
          actions={[<BarTextAction key="edit" label="Bearbeiten" onSelect={onEdit} />]}
        />,
      ),
    );
    expect(within(row()).queryByRole("button", { name: "Bearbeiten" })).toBeNull();
    await userEvent.click(within(row()).getByRole("button", { name: "Weitere Aktionen" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Bearbeiten" }));
    expect(onEdit).toHaveBeenCalledOnce();
  });

  it("US-QS-15 a text action that is a link moves into the menu and still goes to its address", async () => {
    layout(() => 2);
    function Devices() {
      const navigate = useNavigate();
      return (
        <PageHeader
          title="Pflanzenlampe LED"
          back={BACK}
          actions={[
            <BarTextAction
              key="devices"
              label="Geräte"
              to="/friends/devices"
              onSelect={() => void navigate("/friends/devices")}
            />,
            <Menu key="more" label="Mehr" items={[{ label: "Löschen", onSelect: vi.fn() }]} />,
          ]}
        />
      );
    }
    render(inBar(<Devices />));
    expect(within(row()).queryByRole("link", { name: "Geräte" })).toBeNull();
    await userEvent.click(within(row()).getByRole("button", { name: "Mehr" }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Geräte" }));
    expect(screen.getByText("Geräte-Seite")).toBeTruthy();
  });

  it("US-QS-15 a text action that is a link is a link to its address while the row has room", () => {
    layout(() => 0);
    render(
      inBar(
        <PageHeader
          title="Lampe"
          back={BACK}
          actions={[
            <BarTextAction key="devices" label="Geräte" to="/friends/devices" onSelect={vi.fn()} />,
          ]}
        />,
      ),
    );
    expect(within(row()).getByRole("link", { name: "Geräte" }).getAttribute("href")).toBe(
      "/friends/devices",
    );
  });

  it("US-QS-15 · FX-44 a word wider than the title's box lets the row wrap again, so no action is out of reach at a large text size", () => {
    layout(() => 4);
    render(inBar(<PageHeader title="Zeitschaltuhr" back={BACK} actions={deviceActions()} />));
    expect(stage()).toBe("4");
    expect(row().className.split(" ")).toContain("flex-wrap");
    expect(title().className.split(" ")).toContain("min-w-min");
    expect(within(row()).getByRole("button", { name: "Mehr" })).toBeTruthy();
  });

  it("US-QS-15 a text action that is a button names the dialog it opens and hands its own element to the callback", async () => {
    layout(() => 0);
    const onEdit = vi.fn();
    render(inBar(<PageHeader title="Lampe" back={BACK} actions={deviceActions(onEdit)} />));
    const edit = within(row()).getByRole("button", { name: "Bearbeiten" });
    expect(edit.getAttribute("aria-haspopup")).toBe("dialog");
    await userEvent.click(edit);
    expect(onEdit).toHaveBeenCalledWith(edit);
  });

  it("US-QS-15 a new title starts again from the full row", () => {
    layout((text) => (text.startsWith("Lang") ? 3 : 0));
    const page = (name: string) =>
      inBar(<PageHeader title={name} back={BACK} actions={deviceActions()} />);
    const view = render(page("Lang und länger"));
    expect(stage()).toBe("3");
    view.rerender(page("Kurz"));
    expect(stage()).toBe("0");
    expect(screen.getByRole("link", { name: "Zurück zu Freunde" }).textContent).toBe("Freunde");
    view.rerender(page("Lang wieder"));
    expect(stage()).toBe("3");
  });

  it("US-QS-15 a row that gets wider or narrower starts again from the full row (turning the phone, a window resize)", () => {
    const room = resizableRow(300);
    layout(() => (room.width() < 400 ? 3 : 0), room.width);
    render(inBar(<PageHeader title="Pflanzenlampe LED" back={BACK} actions={deviceActions()} />));
    expect(stage()).toBe("3");
    room.to(500);
    expect(stage()).toBe("0");
    room.to(300);
    expect(stage()).toBe("3");
  });

  it("US-QS-12 a title that outgrows its box on a page that stands makes the row yield, at the same width (the keeper's text spacing, 1.4.12)", () => {
    const room = resizableRow(300);
    let needed = 0;
    layout(() => needed, room.width);
    render(inBar(<PageHeader title="Pflanzenlampe LED" back={BACK} actions={deviceActions()} />));
    expect(stage()).toBe("0");
    needed = 3;
    room.to(300);
    expect(stage()).toBe("3");
    // A size change that leaves the title room does not measure again: the row stays as it is.
    needed = 0;
    room.to(300);
    expect(stage()).toBe("3");
  });

  it("US-QS-15 the menu button stays the same focused element while the text action yields into the menu and returns", () => {
    const room = resizableRow(500);
    layout(() => (room.width() < 400 ? 2 : 0), room.width);
    render(inBar(<PageHeader title="Pflanzenlampe LED" back={BACK} actions={deviceActions()} />));
    const more = screen.getByRole("button", { name: "Mehr" });
    more.focus();
    for (const [width, expected] of [
      [300, "2"],
      [500, "0"],
    ] as const) {
      room.to(width);
      expect(stage()).toBe(expected);
      expect(screen.getByRole("button", { name: "Mehr" })).toBe(more);
      expect(document.activeElement).toBe(more);
    }
  });

  it("US-QS-15 an open menu stays open, with its focus, while the text action yields into it and returns", async () => {
    const room = resizableRow(500);
    layout(() => (room.width() < 400 ? 2 : 0), room.width);
    render(inBar(<PageHeader title="Pflanzenlampe LED" back={BACK} actions={deviceActions()} />));
    await userEvent.click(screen.getByRole("button", { name: "Mehr" }));
    const remove = screen.getByRole("menuitem", { name: "Löschen" });
    const entries = () => screen.queryAllByRole("menuitem").map((entry) => entry.textContent);
    room.to(300);
    expect(entries()).toEqual(["Bearbeiten", "Löschen"]);
    expect(document.activeElement).toBe(remove);
    room.to(500);
    expect(entries()).toEqual(["Löschen"]);
    expect(document.activeElement).toBe(remove);
  });

  it("US-QS-15 an action that joins the row after the menu does not mount the menu again", () => {
    layout(() => 0);
    const menu = <Menu key="more" label="Mehr" items={[{ label: "Löschen", onSelect: vi.fn() }]} />;
    const page = (actions: PageActions) =>
      inBar(<PageHeader title="Lampe" back={BACK} actions={actions} />);
    const view = render(page([menu]));
    const more = screen.getByRole("button", { name: "Mehr" });
    view.rerender(page([menu, <button key="add" type="button" aria-label="Neu" />]));
    expect(screen.getByRole("button", { name: "Mehr" })).toBe(more);
  });

  it("US-QS-15 from lg the header stays in the content: no stages, the row wraps as before and the text action stays", () => {
    setViewportWidth(1280);
    layout(() => 3);
    render(inBar(<PageHeader title="Pflanzenlampe LED" back={BACK} actions={deviceActions()} />));
    expect(row().hasAttribute("data-bar-stage")).toBe(false);
    expect(row().className.split(" ")).toContain("flex-wrap");
    expect(within(row()).getByRole("button", { name: "Bearbeiten" })).toBeTruthy();
  });
});
