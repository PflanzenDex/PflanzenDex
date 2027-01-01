// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Dialog, DialogContent } from "@/shared/ui/dialog";
import { Sheet, SheetContent } from "@/shared/ui/sheet";
import { Popover } from "../popover/popover";
import {
  layOut,
  setVisualViewport,
  setWindowHeight,
  type Layout,
} from "../popover/use-popup.test-helpers";
import { Menu } from "./menu";

beforeAll(() => {
  // jsdom has no matchMedia, Vaul reads it.
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
    onchange: null,
  })) as unknown as typeof window.matchMedia;
});

afterEach(cleanup);

const setup = () => {
  const onEdit = vi.fn();
  const onDelete = vi.fn();
  render(
    <Menu
      label="Weitere Aktionen"
      items={[
        { label: "Bearbeiten", onSelect: onEdit },
        { label: "Archivieren", onSelect: () => undefined, disabled: true },
        { label: "Löschen", onSelect: onDelete, destructive: true },
      ]}
    />,
  );
  return {
    onEdit,
    onDelete,
    trigger: () => screen.getByRole("button", { name: "Weitere Aktionen" }),
  };
};

describe("Menu (US-QS-07, DS-34)", () => {
  it("US-QS-07 the trigger is a named menu button and the menu is absent while closed", () => {
    const { trigger } = setup();
    expect(trigger().getAttribute("aria-haspopup")).toBe("menu");
    expect(trigger().getAttribute("aria-expanded")).toBe("false");
    expect(trigger().className).toContain("min-h-[44px]");
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("US-QS-07 opening by click or ArrowDown focuses the first item of the named menu", async () => {
    const user = userEvent.setup();
    const { trigger } = setup();
    await user.click(trigger());
    expect(screen.getByRole("menu", { name: "Weitere Aktionen" })).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "Bearbeiten" }));
    await user.keyboard("{Escape}");
    await user.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "Bearbeiten" }));
  });

  it("US-QS-07 arrow keys, Home and End move over enabled items only and wrap", async () => {
    const user = userEvent.setup();
    const { trigger } = setup();
    await user.click(trigger());
    await user.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "Löschen" }));
    await user.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "Bearbeiten" }));
    await user.keyboard("{ArrowUp}");
    expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "Löschen" }));
    await user.keyboard("{Home}");
    expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "Bearbeiten" }));
    await user.keyboard("{End}");
    expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "Löschen" }));
  });

  it("US-QS-07 Enter runs the action, closes the menu and returns focus to the trigger", async () => {
    const user = userEvent.setup();
    const { trigger, onDelete } = setup();
    await user.click(trigger());
    await user.keyboard("{ArrowDown}{Enter}");
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(trigger());
  });

  it("US-QS-07 Escape closes without an action and returns focus; a press outside closes too", async () => {
    const user = userEvent.setup();
    const { trigger, onEdit } = setup();
    await user.click(trigger());
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(trigger());
    expect(onEdit).not.toHaveBeenCalled();
    await user.click(trigger());
    await user.click(document.body);
    expect(screen.queryByRole("menu")).toBeNull();
  });
});

const items = [
  { label: "Bearbeiten", onSelect: () => undefined },
  { label: "Löschen", onSelect: () => undefined, destructive: true },
];
const menuTrigger = () => screen.getByRole("button", { name: "Weitere Aktionen" });

/** Radix registers its press-outside listener after a timer; let it run before the press. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** The DOM rectangle of a panel, as jsdom has no layout. */
const rectAt = (left: number, width: number): DOMRect =>
  ({
    left,
    right: left + width,
    top: 0,
    bottom: 40,
    width,
    height: 40,
    x: left,
    y: 0,
    toJSON: () => ({}),
  }) as DOMRect;

/** jsdom has no layout: the panel (role menu or dialog) gets the rectangle of the test, every other element none. */
function placePanel(rect: () => DOMRect) {
  return vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (
    this: Element,
  ) {
    return this.matches('[role="menu"], [role="dialog"]') ? rect() : rectAt(0, 0);
  });
}

function setWindowWidth(width: number) {
  Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: width });
}

describe("Menu inside a layer, sheet or dialog (US-QS-32, F-0356)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    setWindowWidth(1024);
  });

  it("US-QS-32 Escape in an open menu inside a dialog closes the menu only and returns focus to the trigger", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(
      <Dialog defaultOpen onOpenChange={onOpenChange}>
        <DialogContent title="Pflanze">
          <Menu label="Weitere Aktionen" items={items} />
        </DialogContent>
      </Dialog>,
    );
    await settle();
    await user.click(menuTrigger());
    expect(screen.getByRole("menu")).toBeTruthy();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(screen.getByRole("dialog", { name: "Pflanze" })).toBeTruthy();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
    expect(document.activeElement).toBe(menuTrigger());
  });

  it("US-QS-32 Escape in an open menu inside a sheet closes the menu only and returns focus to the trigger", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(
      <Sheet defaultOpen onOpenChange={onOpenChange}>
        <SheetContent title="Pflanze">
          <Menu label="Weitere Aktionen" items={items} />
        </SheetContent>
      </Sheet>,
    );
    expect(await screen.findByRole("dialog", { name: "Pflanze" })).toBeTruthy();
    await settle();
    await user.click(menuTrigger());
    expect(screen.getByRole("menu")).toBeTruthy();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(screen.getByRole("dialog", { name: "Pflanze" })).toBeTruthy();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
    await waitFor(() => expect(document.activeElement).toBe(menuTrigger()));
  });

  it("US-QS-32 a press on the backdrop outside an open menu inside a dialog closes the menu only", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(
      <Dialog defaultOpen onOpenChange={onOpenChange}>
        <DialogContent title="Pflanze">
          <Menu label="Weitere Aktionen" items={items} />
        </DialogContent>
      </Dialog>,
    );
    await settle();
    await user.click(menuTrigger());
    expect(screen.getByRole("menu")).toBeTruthy();
    await settle();
    const backdrop = document.querySelector<HTMLElement>(".bg-scrim");
    expect(backdrop).not.toBeNull();
    await user.click(backdrop as HTMLElement);
    expect(screen.queryByRole("menu")).toBeNull();
    expect(screen.getByRole("dialog", { name: "Pflanze" })).toBeTruthy();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });

  it("US-QS-32 a press on the backdrop outside an open menu inside a sheet closes the menu only", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(
      <Sheet defaultOpen onOpenChange={onOpenChange}>
        <SheetContent title="Pflanze">
          <Menu label="Weitere Aktionen" items={items} />
        </SheetContent>
      </Sheet>,
    );
    await screen.findByRole("dialog", { name: "Pflanze" });
    await settle();
    await user.click(menuTrigger());
    expect(screen.getByRole("menu")).toBeTruthy();
    await settle();
    const backdrop = document.querySelector<HTMLElement>(".bg-scrim");
    expect(backdrop).not.toBeNull();
    await user.click(backdrop as HTMLElement);
    expect(screen.queryByRole("menu")).toBeNull();
    expect(screen.getByRole("dialog", { name: "Pflanze" })).toBeTruthy();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });

  it("US-QS-32 a press on another control of the same dialog reaches it, and the open menu closes", async () => {
    const user = userEvent.setup();
    const onPointerDown = vi.fn();
    render(
      <Dialog defaultOpen>
        <DialogContent title="Pflanze">
          <Menu label="Weitere Aktionen" items={items} />
          <button type="button" onPointerDown={onPointerDown}>
            Gießen
          </button>
        </DialogContent>
      </Dialog>,
    );
    await settle();
    await user.click(menuTrigger());
    expect(screen.getByRole("menu")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Gießen" }));
    expect(onPointerDown).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu")).toBeNull();
    expect(screen.getByRole("dialog", { name: "Pflanze" })).toBeTruthy();
  });

  it("US-QS-32 a press outside a menu with no layer around it reaches its target and closes the menu", async () => {
    const user = userEvent.setup();
    const onPointerDown = vi.fn();
    render(
      <>
        <Menu label="Weitere Aktionen" items={items} />
        <button type="button" onPointerDown={onPointerDown}>
          Draußen
        </button>
      </>,
    );
    await user.click(menuTrigger());
    expect(screen.getByRole("menu")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Draußen" }));
    expect(onPointerDown).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("US-QS-32 Escape with a menu open inside a popover closes the menu only; a second Escape closes the popover", async () => {
    const user = userEvent.setup();
    render(
      <Popover label="Zur Pflanze">
        <Menu label="Weitere Aktionen" items={items} />
      </Popover>,
    );
    const popoverTrigger = screen.getByRole("button", { name: "Zur Pflanze" });
    await user.click(popoverTrigger);
    const menuButton = menuTrigger();
    await user.click(menuButton);
    expect(screen.getByRole("menu")).toBeTruthy();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(screen.getByRole("dialog", { name: "Zur Pflanze" })).toBeTruthy();
    expect(document.activeElement).toBe(menuButton);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Zur Pflanze" })).toBeNull();
    expect(document.activeElement).toBe(popoverTrigger);
  });

  it("US-QS-32 Escape with the menu closed still closes the dialog around it", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(
      <Dialog defaultOpen onOpenChange={onOpenChange}>
        <DialogContent title="Pflanze">
          <Menu label="Weitere Aktionen" items={items} />
        </DialogContent>
      </Dialog>,
    );
    await settle();
    await user.keyboard("{Escape}");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("US-QS-32 an open menu that sticks out at the left window edge moves in until 16 px separate it from the edge", async () => {
    setWindowWidth(360);
    placePanel(() => rectAt(-40, 300));
    const user = userEvent.setup();
    render(<Menu label="Weitere Aktionen" items={items} />);
    await user.click(menuTrigger());
    expect(screen.getByRole("menu").style.transform).toBe("translateX(56px)");
  });

  it("US-QS-32 an open menu that sticks out at the right window edge moves in until 16 px separate it from the edge", async () => {
    setWindowWidth(360);
    placePanel(() => rectAt(300, 200));
    const user = userEvent.setup();
    render(<Menu label="Weitere Aktionen" items={items} />);
    await user.click(menuTrigger());
    expect(screen.getByRole("menu").style.transform).toBe("translateX(-156px)");
  });

  it("US-QS-32 an open menu that lies inside the window is not moved", async () => {
    setWindowWidth(360);
    placePanel(() => rectAt(100, 150));
    const user = userEvent.setup();
    render(<Menu label="Weitere Aktionen" items={items} />);
    await user.click(menuTrigger());
    expect(screen.getByRole("menu").style.transform).toBe("");
  });

  it("US-QS-32 the window clamp is measured again when the window is resized", async () => {
    setWindowWidth(360);
    let rect = rectAt(100, 150);
    placePanel(() => rect);
    const user = userEvent.setup();
    render(<Menu label="Weitere Aktionen" items={items} />);
    await user.click(menuTrigger());
    expect(screen.getByRole("menu").style.transform).toBe("");
    setWindowWidth(200);
    rect = rectAt(100, 150);
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });
    expect(screen.getByRole("menu").style.transform).toBe("translateX(-66px)");
  });

  it("US-QS-32 the panel is at most 100vw minus 32 px wide and its rows wrap their text", async () => {
    const user = userEvent.setup();
    render(<Menu label="Weitere Aktionen" items={items} />);
    await user.click(menuTrigger());
    const panel = screen.getByRole("menu");
    expect(panel.className).toContain("max-w-[min(20rem,calc(100vw-32px))]");
    expect(panel.className).toContain("min-w-[min(12rem,calc(100vw-32px))]");
    for (const row of screen.getAllByRole("menuitem"))
      expect(row.className).toContain("whitespace-normal");
  });
});

/** A phone of 360 px width with the "Mehr" menu of a plant at half layer height: the trigger at 468 to 512, the panel below it. */
const PHONE: Layout = {
  root: { left: 300, top: 468, width: 44, height: 44 },
  panel: { left: 152, top: 520, width: 192, height: 206 },
};
const menuPanel = () => screen.queryByRole("menu");
const styleOf = () => (screen.getByRole("menu") as HTMLElement).style;

async function openMenu(layout: Layout, windowHeight: number, around?: "region") {
  setWindowWidth(360);
  setWindowHeight(windowHeight);
  layOut(layout, menuPanel);
  const user = userEvent.setup();
  const menu = <Menu label="Weitere Aktionen" items={items} />;
  render(
    around ? (
      <div data-testid="region" style={{ overflowY: "auto" }}>
        {menu}
      </div>
    ) : (
      menu
    ),
  );
  await user.click(menuTrigger());
}

describe("Menu keeps every entry inside the window (US-QS-32, SG-SHEET-02, SG-TOUCH-01, issue 2700)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    setWindowWidth(1024);
    setWindowHeight(768);
    setVisualViewport(null);
  });

  it("US-QS-32 a menu that fits below its trigger opens below it, in the flow of the page", async () => {
    await openMenu(PHONE, 900);
    expect(styleOf().position).toBe("");
    expect(styleOf().top).toBe("");
    expect(styleOf().maxHeight).toBe("");
  });

  it("US-QS-32 a menu that does not fit below its trigger but above it opens above it, 8 px from it", async () => {
    await openMenu(PHONE, 640);
    expect(styleOf().position).toBe("fixed");
    expect(styleOf().top).toBe("254px");
    expect(styleOf().left).toBe("152px");
    expect(styleOf().width).toBe("192px");
    expect(styleOf().maxHeight).toBe("");
    expect(styleOf().margin).toBe("0px");
  });

  it("US-QS-32 the Mehr menu of a plant at 360 x 716 lies inside the window with all entries", async () => {
    const layout: Layout = {
      root: { left: 300, top: 506, width: 44, height: 44 },
      panel: { left: 152, top: 558, width: 192, height: 206 },
    };
    await openMenu(layout, 716);
    const top = Number.parseFloat(styleOf().top);
    expect(top).toBeGreaterThanOrEqual(16);
    expect(top + layout.panel.height).toBeLessThanOrEqual(716 - 16);
    expect(screen.getAllByRole("menuitem")).toHaveLength(items.length);
  });

  it("US-QS-32 a menu that fits neither below nor above takes the side with more room, as tall as that room, and scrolls", async () => {
    const layout: Layout = {
      root: { left: 300, top: 120, width: 44, height: 44 },
      panel: { left: 152, top: 172, width: 192, height: 206 },
    };
    await openMenu(layout, 300);
    expect(styleOf().position).toBe("fixed");
    expect(styleOf().top).toBe("172px");
    expect(styleOf().maxHeight).toBe("112px");
    expect(styleOf().overflowY).toBe("auto");
    expect(styleOf().overscrollBehavior).toBe("contain");
  });

  it("US-QS-32 a capped menu with more room above opens above its trigger and ends 8 px above it", async () => {
    const layout: Layout = {
      root: { left: 300, top: 200, width: 44, height: 44 },
      panel: { left: 152, top: 252, width: 192, height: 206 },
    };
    await openMenu(layout, 300);
    expect(styleOf().maxHeight).toBe("176px");
    expect(styleOf().top).toBe("16px");
    expect(styleOf().overflowY).toBe("auto");
  });

  it("US-QS-32 the height of the window is the height of the visual viewport when the browser has one", async () => {
    setVisualViewport(300);
    const layout: Layout = {
      root: { left: 300, top: 120, width: 44, height: 44 },
      panel: { left: 152, top: 172, width: 192, height: 206 },
    };
    await openMenu(layout, 900);
    expect(styleOf().maxHeight).toBe("112px");
    expect(styleOf().top).toBe("172px");
  });

  it("US-QS-32 a scroll region around the menu does not cut it: the menu leaves it and takes the room of the window", async () => {
    const region = {
      element: () => screen.getByTestId("region"),
      box: { left: 0, top: 400, width: 360, height: 240 },
    };
    await openMenu({ ...PHONE, regions: [region] }, 900, "region");
    expect(styleOf().position).toBe("fixed");
    expect(styleOf().top).toBe("520px");
    expect(styleOf().maxHeight).toBe("");
  });

  it("US-QS-32 a scroll region that has room for the menu keeps it in the flow", async () => {
    const region = {
      element: () => screen.getByTestId("region"),
      box: { left: 0, top: 400, width: 360, height: 500 },
    };
    await openMenu({ ...PHONE, regions: [region] }, 900, "region");
    expect(styleOf().position).toBe("");
  });

  it("US-QS-32 a transformed ancestor, such as a centred dialog, is the origin of the coordinates of a menu above its trigger", async () => {
    await openMenu({ ...PHONE, origin: { left: 30, top: 100 } }, 640);
    expect(styleOf().top).toBe("154px");
    expect(styleOf().left).toBe("122px");
  });

  it("US-QS-32 the vertical placement is measured again when the window is resized, and the old one is reset", async () => {
    await openMenu(PHONE, 640);
    expect(styleOf().position).toBe("fixed");
    setWindowHeight(900);
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });
    expect(styleOf().position).toBe("");
    expect(styleOf().top).toBe("");
    expect(styleOf().width).toBe("");
    expect(styleOf().margin).toBe("");
  });

  it("US-QS-32 the menu follows its trigger when a region scrolls, but not when its own entries scroll", async () => {
    const layout: Layout = { ...PHONE, root: { ...PHONE.root } };
    await openMenu(layout, 640);
    expect(styleOf().top).toBe("254px");
    layout.root = { left: 300, top: 400, width: 44, height: 44 };
    act(() => {
      screen.getByRole("menu").dispatchEvent(new Event("scroll"));
    });
    expect(styleOf().top).toBe("254px");
    act(() => {
      window.dispatchEvent(new Event("scroll"));
    });
    expect(styleOf().top).toBe("186px");
  });
});

describe("US-QS-30 a menu entry that writes at once", () => {
  afterEach(() => vi.restoreAllMocks());

  const open = async (onSelect: () => void) => {
    render(
      <Menu
        label="Weitere Aktionen"
        items={[{ label: "Pflanze archivieren", onSelect, needsNetwork: true }]}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Weitere Aktionen" }));
    return screen.getByRole("menuitem", { name: "Pflanze archivieren" });
  };

  it("US-QS-30 · offline it keeps the menu open, does not run and says why inside the entry", async () => {
    vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
    const onSelect = vi.fn();
    const entry = await open(onSelect);
    expect(document.activeElement).toBe(entry);
    await userEvent.click(entry);
    expect(onSelect).not.toHaveBeenCalled();
    expect(screen.getByRole("menu")).toBeTruthy();
    expect(entry.getAttribute("aria-disabled")).toBe("true");
    const reason = document.getElementById(entry.getAttribute("aria-describedby") ?? "");
    expect(reason?.textContent).toBe("Du bist offline. Das geht erst wieder mit Verbindung.");
    expect(entry.contains(reason ?? null)).toBe(true);
  });

  it("US-QS-30 · SG-BTN-05 offline a choice keeps its check mark beside a neutral label, not a faded one (issue 3466)", async () => {
    vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
    render(
      <Menu
        label="Weitere Aktionen"
        items={[{ label: "Nach Art", onSelect: vi.fn(), checked: true, needsNetwork: true }]}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Weitere Aktionen" }));
    const entry = screen.getByRole("menuitemradio", { name: "Nach Art" });
    expect(entry.getAttribute("aria-checked")).toBe("true");
    const mark = entry.querySelector("svg")?.getAttribute("class") ?? "";
    expect(mark).toContain("opacity-100");
    expect(mark).not.toContain("text-primary");
    expect(entry.className.split(/\s+/)).toContain("aria-disabled:text-muted-foreground");
    expect(entry.className).not.toContain("opacity-");
    expect(entry.querySelector(".opacity-50")).toBeNull();
  });

  it("US-QS-30 · online the entry runs and has no reason", async () => {
    vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(true);
    const onSelect = vi.fn();
    const entry = await open(onSelect);
    expect(entry.hasAttribute("aria-disabled")).toBe(false);
    expect(entry.hasAttribute("aria-describedby")).toBe(false);
    await userEvent.click(entry);
    expect(onSelect).toHaveBeenCalledTimes(1);
  });
});
