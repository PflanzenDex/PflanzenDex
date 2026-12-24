// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  barSlot,
  barWords,
  barWordsStyle,
  stackedItem,
  stackedLabel,
  stackedPill,
  DISCOVER_VIEW_KEY,
  type NavItem,
} from "../../../shared/patterns/navigation/nav-item";
import {
  isActivePath,
  SAMMLUNG_VIEW_KEY,
} from "../../../shared/patterns/navigation/navigation/reselect-link/reselect-link";
import { navItems, PATHS } from "../../../shared/patterns/navigation/navigation/navigation";
import { MobileNavBar } from "./mobile-nav-bar";

afterEach(cleanup);

const items: NavItem[] = Array.from({ length: 5 }, (_, i) => ({
  href: `/p${i}`,
  label: `Ziel ${i}`,
  icon: <svg aria-hidden="true" />,
}));

/** The forced-colors border classes of an element, e.g. `forced-colors:border`. */
const forcedBorder = (el: Element) =>
  [...el.classList].filter((c) => /^forced-colors:border(-|$)/.test(c) && !c.includes("["));

/** The classes of an element as a list, so a class is matched whole (`font-normal`, not `font-normal-x`). */
const classesOf = (el: Element | null | undefined) =>
  (el?.className ?? "").split(/\s+/).filter(Boolean);

/** The address the router shows, and whether a tap asked to keep the focus (the state `keepFocus`). */
function Probe() {
  const { pathname, search, state } = useLocation();
  const keep = (state as { keepFocus?: boolean } | null)?.keepFocus === true;
  return (
    <output data-testid="location" data-keep-focus={String(keep)}>
      {pathname + search}
    </output>
  );
}

const renderBar = (path: string, list: NavItem[]) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <MobileNavBar items={list} />
      <Probe />
    </MemoryRouter>,
  );

const barNav = () => screen.getByRole("navigation", { name: "Navigation unten" });
const bar = () => within(barNav());
const location = () => screen.getByTestId("location").textContent;

describe("MobileNavBar in forced colors (US-QS-14)", () => {
  it("US-QS-14 no slot of the bar carries a box border of its own in forced colors; the icon pill shows the state", () => {
    render(
      <MemoryRouter initialEntries={["/p0"]}>
        <MobileNavBar items={items} />
      </MemoryRouter>,
    );
    for (const link of bar().getAllByRole("link")) expect(forcedBorder(link)).toEqual([]);
  });

  it("US-QS-15 the icon pill of a destination stays inside its slot at a larger text size: its 3.5 rem width is capped by max-w-full (issue 1019)", () => {
    render(
      <MemoryRouter initialEntries={["/p0"]}>
        <MobileNavBar items={items} />
      </MemoryRouter>,
    );
    const first = bar().getAllByRole("link")[0];
    const pill = first?.querySelector("span.rounded-full");
    expect(pill?.className).toContain("w-14");
    expect(pill?.className).toContain("max-w-full");
  });
});

describe("US-QS-32 the bottom bar: selection cue, icons, labels, lock mark (FX-14, SG-COLOR-05, SG-ICON-01, SG-NAV-07)", () => {
  it("US-QS-32 the selected label is semibold, the others normal; the shared item class carries no weight (F-0054)", () => {
    renderBar("/p1", items);
    const [first, second] = bar().getAllByRole("link");
    expect(stackedItem).not.toMatch(/font-(normal|medium|semibold|bold)/);
    expect(classesOf(second)).toContain("font-semibold");
    expect(classesOf(first)).toContain("font-normal");
    expect(classesOf(first)).not.toContain("font-semibold");
    expect(stackedLabel(true)).toContain("font-semibold");
    expect(stackedLabel(false)).toContain("font-normal");
  });

  it("US-QS-32 the selected pill keeps its accent fill and draws a 1 px boundary in primary, an unselected pill none (F-0054, SG-COLOR-05)", () => {
    renderBar("/p1", items);
    const [first, second] = bar().getAllByRole("link");
    const selected = second?.querySelector(":scope > span.rounded-full");
    const plain = first?.querySelector(":scope > span.rounded-full");
    expect(classesOf(selected)).toEqual(expect.arrayContaining(["bg-accent", "border-primary"]));
    expect(classesOf(plain)).not.toContain("border-primary");
    expect(classesOf(plain)).toContain("border-transparent");
    expect(stackedPill(true)).toContain("border-primary");
    expect(stackedPill(false)).not.toContain("border-primary");
  });

  it("US-QS-32 the icons are 24 px, set in px (F-0056, SG-ICON-01): the pill sizes its direct icon, no 22 px class is left", () => {
    expect(stackedPill(true)).toContain("[&>svg]:size-[24px]");
    expect(stackedPill(false)).toContain("[&>svg]:size-[24px]");
    expect(stackedPill(true) + stackedPill(false)).not.toMatch(/22px|size-\[22/);
  });

  it("US-QS-32 no label leaves the view at a larger text size: no sr-only, no nowrap; a label wraps at spaces and never inside a word (SG-NAV-07, issue 2245)", () => {
    renderBar("/p0", items);
    const slots = bar().getAllByRole("link");
    expect(slots).toHaveLength(5);
    for (const slot of slots) {
      const word = [...slot.querySelectorAll("span")].find(
        (s) => s.children.length === 0 && s.textContent?.trim(),
      );
      expect(word, slot.textContent ?? "").toBeTruthy();
      expect(classesOf(word)).not.toContain("sr-only");
      expect(classesOf(word)).not.toContain("whitespace-nowrap");
      expect(classesOf(word)).toEqual(expect.arrayContaining(barWords.split(" ")));
      expect(word?.className).not.toMatch(/hyphens-auto|overflow-wrap|break-|@max-|truncate/);
      // The slot is a size container, so the word shrinks by the slot's width; the custom property sits on the bar, not on the word.
      expect(classesOf(slot)).toEqual(expect.arrayContaining(barSlot.split(" ")));
      expect(word?.style.getPropertyValue("--bar-word")).toBe("");
    }
    expect(barNav().style.getPropertyValue("--bar-word")).toBe("4");
    expect(slots.map((l) => l.textContent)).toEqual(items.map((i) => i.label));
  });

  it("US-QS-32 a slot keeps no side room, so a label has the whole slot of a 320 px bar (SG-NAV-07, issue 3177)", () => {
    renderBar("/p0", items);
    for (const slot of bar().getAllByRole("link"))
      // px-0 must be there: without it the px-0.5 of `stackedItem` comes back.
      expect(classesOf(slot).filter((c) => /^(p|px|pl|pr|ps|pe)-/.test(c))).toEqual(["px-0"]);
  });

  it("US-QS-32 the custom property of a bar is the character count of the longest word of all its labels, so one long word sizes every label (SG-NAV-07, issue 2245, issue 2806)", () => {
    expect(barWordsStyle(["Heute"])).toEqual({ "--bar-word": 5 });
    expect(barWordsStyle(["Heute", "Noch gesperrt"])).toEqual({ "--bar-word": 8 });
    expect(barWordsStyle(["Heute", "Sammlung", "Entdecken", "Freunde", "Konto"])).toEqual({
      "--bar-word": 9,
    });
    expect(barWordsStyle(["Prüfliste"])).toEqual({ "--bar-word": 9 });
    expect(barWordsStyle([""])).toEqual({ "--bar-word": 1 });
    expect(barWordsStyle([])).toEqual({ "--bar-word": 1 });
  });

  it("US-QS-32 the five labels share one size: the bar carries --bar-word of Entdecken (9), no label carries one, with and without a note (SG-NAV-07, issue 2806)", () => {
    for (const locks of [{}, { friends: "Noch gesperrt" }]) {
      renderBar("/today", navItems({ locks }));
      expect(barNav().style.getPropertyValue("--bar-word")).toBe("9");
      const words = [...barNav().querySelectorAll<HTMLElement>("a > span:last-child")];
      expect(words.length).toBeGreaterThanOrEqual(5);
      for (const word of words) {
        expect(word.style.getPropertyValue("--bar-word"), word.textContent ?? "").toBe("");
        expect(word.hasAttribute("style")).toBe(false);
      }
      cleanup();
    }
  });

  it("US-QS-32 the lock mark is a 12 px badge with an 8 px glyph inside the pill, the pill stays the link's first child (F-0055)", () => {
    const list = navItems({ locks: { friends: "Noch gesperrt" } });
    render(
      <MemoryRouter initialEntries={["/"]}>
        <MobileNavBar items={list} />
      </MemoryRouter>,
    );
    const link = bar().getByRole("link", { name: "Freunde, Noch gesperrt" });
    expect(link.firstElementChild?.className).toContain("rounded-full");
    const mark = link.querySelector("[data-lock-mark]");
    expect(mark?.getAttribute("data-lock-mark")).toBe("locked");
    expect(mark?.parentElement).toBe(link.firstElementChild);
    expect(classesOf(mark)).toEqual(expect.arrayContaining(["size-[12px]", "absolute"]));
    const glyph = mark?.querySelector("svg");
    expect(glyph?.getAttribute("class")).toContain("size-[8px]");
    expect(mark?.getAttribute("aria-hidden")).toBe("true");
  });

  it("US-QS-32 the accessible name reads Freunde, Noch gesperrt and Freunde, Bald with no blank before the comma (F-0055)", () => {
    const locked = render(
      <MemoryRouter initialEntries={["/"]}>
        <MobileNavBar items={navItems({ locks: { friends: "Noch gesperrt" } })} />
      </MemoryRouter>,
    );
    expect(bar().getByRole("link", { name: "Freunde, Noch gesperrt" })).toBeTruthy();
    locked.unmount();
    render(
      <MemoryRouter initialEntries={["/"]}>
        <MobileNavBar items={navItems({ locks: { friends: "Bald" } })} />
      </MemoryRouter>,
    );
    expect(bar().getByRole("link", { name: "Freunde, Bald" })).toBeTruthy();
  });
});

const TABS = ["Heute", "Sammlung", "Entdecken", "Freunde", "Konto"];

describe("US-QS-32 the tab bar has five fixed tabs at every text size (SG-NAV-01, SG-NAV-07)", () => {
  it("US-QS-32 the bar renders exactly the five links Heute, Sammlung, Entdecken, Freunde and Konto in this order, and no Mehr", () => {
    renderBar("/today", navItems({}));
    expect(
      bar()
        .getAllByRole("link")
        .map((l) => l.textContent),
    ).toEqual(TABS);
    expect(bar().queryAllByRole("button")).toEqual([]);
    expect(screen.queryByText("Mehr")).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("US-QS-32 no tab moves or hides with the width of the bar: no container query, no hidden class, no second slot list (SG-NAV-01)", () => {
    renderBar("/today", navItems({}));
    const nav = screen.getByRole("navigation", { name: "Navigation unten" });
    expect(classesOf(nav).some((c) => c.startsWith("@container"))).toBe(false);
    const slots = bar().getAllByRole("link");
    expect(slots).toHaveLength(5);
    for (const slot of slots)
      expect(
        classesOf(slot).filter((c) => /^@|(^|:)hidden$/.test(c)),
        slot.textContent ?? "",
      ).toEqual([]);
    // Entdecken, the tab that used to move into Mehr at a large text size, is a link like the others.
    expect(bar().getByRole("link", { name: "Entdecken" }).getAttribute("href")).toBe("/discover");
  });

  it("US-QS-32 the roles add no destination: Prüfliste and Betreiber are no entry of the list that bar and sidebar render (SG-NAV-01)", () => {
    const list = navItems({});
    expect(list.map((i) => i.label)).toEqual(TABS);
    expect(list.map((i) => i.href)).not.toContain(PATHS.review);
    expect(list.map((i) => i.href)).not.toContain(PATHS.operator);
    expect(list.some((i) => "group" in i)).toBe(false);
  });

  it("US-QS-32 Konto is the current tab on the role pages the account can open, and no other tab is (aria-current, SG-NAV-01)", () => {
    const roles = navItems({ reviewer: true, operator: true });
    for (const path of ["/review", "/operator", "/account", "/account/settings"]) {
      renderBar(path, roles);
      expect(
        bar()
          .getAllByRole("link")
          .filter((l) => l.getAttribute("aria-current") === "page")
          .map((l) => l.textContent),
        path,
      ).toEqual(["Konto"]);
      cleanup();
    }
    renderBar("/today", roles);
    expect(bar().getByRole("link", { name: "Konto" }).getAttribute("aria-current")).toBeNull();
  });

  it("US-QS-32 Konto is current only on the role pages the account can open: a plain keeper on /review has no current tab, a reviewer none on /operator", () => {
    const current = (path: string, list: NavItem[]) => {
      renderBar(path, list);
      const names = bar()
        .getAllByRole("link")
        .filter((l) => l.getAttribute("aria-current") === "page")
        .map((l) => l.textContent);
      cleanup();
      return names;
    };
    expect(current("/review", navItems({}))).toEqual([]);
    expect(current("/operator", navItems({}))).toEqual([]);
    expect(current("/review", navItems({ reviewer: true }))).toEqual(["Konto"]);
    expect(current("/operator", navItems({ reviewer: true }))).toEqual([]);
    expect(current("/operator", navItems({ operator: true }))).toEqual(["Konto"]);
    expect(current("/review", navItems({ operator: true }))).toEqual([]);
  });

  it("US-QS-32 the selected look of Konto on Prüfliste is the one of any current tab: a semibold label on an accent pill", () => {
    renderBar("/review", navItems({ reviewer: true }));
    const konto = bar().getByRole("link", { name: "Konto" });
    expect(classesOf(konto)).toContain("font-semibold");
    expect(classesOf(konto.querySelector(":scope > span.rounded-full"))).toEqual(
      expect.arrayContaining(["bg-accent", "border-primary"]),
    );
  });

  it("US-QS-32 a tap on Konto while a page of its stack is open goes to its start, the Konto index (SG-NAV-03)", () => {
    renderBar("/operator", navItems({ operator: true }));
    fireEvent.click(bar().getByRole("link", { name: "Konto" }));
    expect(location()).toBe("/account");
    expect(screen.getByTestId("location").getAttribute("data-keep-focus")).toBe("true");
  });

  it("US-QS-32 a destination that is still locked stays in the bar, in its place, with its note (SG-NAV-06)", () => {
    renderBar("/today", navItems({ locks: { friends: "Noch gesperrt" } }));
    const links = bar().getAllByRole("link");
    expect(links).toHaveLength(5);
    expect(links[3]).toBe(bar().getByRole("link", { name: "Freunde, Noch gesperrt" }));
    expect(links.map((l) => l.getAttribute("href"))).toEqual([
      "/today",
      "/collection",
      "/discover",
      "/friends",
      "/account",
    ]);
  });
});

describe("US-QS-32 the function group social is off: Freunde stays in the bar and says so (SG-NAV-01, SG-NAV-06)", () => {
  const off = () => navItems({ social: false });

  it("US-QS-32 the bar still has the five tabs in their order, no tab hidden and no Mehr", () => {
    renderBar("/today", off());
    const links = bar().getAllByRole("link");
    expect(links).toHaveLength(5);
    expect(links.map((l) => l.getAttribute("href"))).toEqual([
      "/today",
      "/collection",
      "/discover",
      "/account/functions?sheet=fn-friends",
      "/account",
    ]);
    expect(links[3]).toBe(bar().getByRole("link", { name: "Freunde, Aus" }));
    for (const name of ["Heute", "Sammlung", "Entdecken", "Konto"])
      expect(bar().getByRole("link", { name })).toBeTruthy();
    expect(bar().queryAllByRole("button")).toEqual([]);
    for (const link of links) expect(classesOf(link)).not.toContain("hidden");
  });

  it("US-QS-32 Freunde reads Freunde, Aus, carries the mark of a switched-off tab and leads to Konto › Was die App kann", () => {
    renderBar("/today", off());
    const friends = bar().getByRole("link", { name: "Freunde, Aus" });
    expect(friends.getAttribute("href")).toBe("/account/functions?sheet=fn-friends");
    const mark = friends.querySelector("[data-lock-mark]");
    expect(mark?.getAttribute("data-lock-mark")).toBe("off");
    expect(mark?.getAttribute("aria-hidden")).toBe("true");
    expect(mark?.parentElement).toBe(friends.firstElementChild);
    // The other four have no mark and keep their own addresses.
    expect(bar().getByRole("link", { name: "Heute" }).querySelector("[data-lock-mark]")).toBeNull();
    expect(bar().getByRole("link", { name: "Konto" }).getAttribute("href")).toBe("/account");
  });

  it("US-QS-32 a tap on Freunde goes to the section Was die App kann, where Konto, not Freunde, is the current tab", () => {
    renderBar("/today", off());
    fireEvent.click(bar().getByRole("link", { name: "Freunde, Aus" }));
    expect(location()).toBe("/account/functions?sheet=fn-friends");
    const current = bar()
      .getAllByRole("link")
      .filter((l) => l.getAttribute("aria-current") === "page")
      .map((l) => l.textContent);
    expect(current).toEqual(["Konto"]);
  });

  it("US-QS-32 the off note takes the place of a lock note: the other destinations keep theirs (SG-NAV-06)", () => {
    const list = navItems({
      social: false,
      locks: { friends: "Noch gesperrt", collection: "Bald" },
    });
    expect(list.map((i) => i.note)).toEqual([undefined, "Bald", undefined, "Aus", undefined]);
  });
});

/**
 * The device's reduced-motion setting for one test: `matchMedia` answers `(prefers-reduced-motion: reduce)` with `reduced`.
 * Returns the restore of the window's own `matchMedia`.
 */
function deviceMotion(reduced: boolean): () => void {
  const original = window.matchMedia;
  window.matchMedia = ((query: string) => ({
    matches: query.includes("reduce") ? reduced : false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
    onchange: null,
  })) as unknown as typeof window.matchMedia;
  return () => {
    window.matchMedia = original;
  };
}

describe("US-QS-32 a tap on the selected destination (SG-NAV-03, owner answer Q07)", () => {
  beforeEach(() => {
    window.localStorage.clear();
    delete document.documentElement.dataset.motion;
  });

  it("US-QS-32 the start of Sammlung is its plants and of Entdecken its suggestions; the others start at their own address", () => {
    const byLabel = (label: string) => navItems({}).find((i) => i.label === label);
    expect(byLabel("Sammlung")?.start).toBe("/collection?view=plants");
    expect(byLabel("Sammlung")?.remember).toEqual({
      key: SAMMLUNG_VIEW_KEY,
      value: "plants",
    });
    expect(byLabel("Entdecken")?.start).toBe("/discover?view=suggestions");
    expect(byLabel("Heute")?.start).toBeUndefined();
    expect(byLabel("Heute")?.remember).toBeUndefined();
  });

  it("US-QS-32 a tap on Sammlung away from its start goes to the plant mode and remembers it; the link keeps its address /collection", () => {
    renderBar("/collection?view=equipment", navItems({}));
    const sammlung = bar().getByRole("link", { name: "Sammlung" });
    expect(sammlung.getAttribute("href")).toBe("/collection");
    expect(sammlung.getAttribute("aria-current")).toBe("page");
    fireEvent.click(sammlung);
    expect(location()).toBe("/collection?view=plants");
    expect(window.localStorage.getItem(SAMMLUNG_VIEW_KEY)).toBe("plants");
    expect(sammlung.getAttribute("href")).toBe("/collection");
  });

  it("US-QS-32 a second tap on the start address scrolls to the top and keeps the address", () => {
    const scroll = vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
    // The test setup answers every reduced-motion query as true (its matchMedia mock has no width); this test is the device without it.
    const restore = deviceMotion(false);
    try {
      renderBar("/collection?view=equipment", navItems({}));
      const sammlung = bar().getByRole("link", { name: "Sammlung" });
      fireEvent.click(sammlung);
      expect(scroll).not.toHaveBeenCalled();
      fireEvent.click(sammlung);
      expect(scroll).toHaveBeenCalledWith({ top: 0, behavior: "smooth" });
      expect(location()).toBe("/collection?view=plants");
    } finally {
      restore();
      scroll.mockRestore();
    }
  });

  it("US-QS-32 under reduced motion the scroll to the top is not smooth (behavior auto)", () => {
    const scroll = vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
    document.documentElement.dataset.motion = "reduced";
    try {
      renderBar("/collection?view=plants", navItems({}));
      fireEvent.click(bar().getByRole("link", { name: "Sammlung" }));
      expect(scroll).toHaveBeenCalledWith({ top: 0, behavior: "auto" });
    } finally {
      scroll.mockRestore();
    }
  });

  it("US-QS-32 a tap on an unselected destination navigates as a link, scrolls nothing and remembers nothing", () => {
    const scroll = vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
    try {
      renderBar("/today", navItems({}));
      fireEvent.click(bar().getByRole("link", { name: "Sammlung" }));
      expect(location()).toBe("/collection");
      expect(scroll).not.toHaveBeenCalled();
      expect(window.localStorage.getItem(SAMMLUNG_VIEW_KEY)).toBeNull();
    } finally {
      scroll.mockRestore();
    }
  });

  it("US-QS-32 Entdecken on its own page goes to the suggestions and remembers them", () => {
    renderBar("/discover?view=catalog", navItems({}));
    fireEvent.click(bar().getByRole("link", { name: "Entdecken" }));
    expect(location()).toBe("/discover?view=suggestions");
    expect(window.localStorage.getItem(DISCOVER_VIEW_KEY)).toBe("suggestions");
  });

  it("US-QS-32 the tap keeps the focus on its link (the state keepFocus, RouteFocus moves nothing)", () => {
    renderBar("/collection?view=equipment", navItems({}));
    fireEvent.click(bar().getByRole("link", { name: "Sammlung" }));
    expect(screen.getByTestId("location").getAttribute("data-keep-focus")).toBe("true");
  });

  it("US-QS-32 a modified click (a new tab) is left to the link, so the tap does not intercept it", () => {
    const scroll = vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
    // Read at the window, after the page's handlers ran, then the default is stopped: jsdom cannot load another page and
    // prints "navigation to another Document" for the link. The return value of fireEvent cannot tell, so the flag is read.
    const seen: { prevented?: boolean } = {};
    const stop = (event: MouseEvent) => {
      seen.prevented = event.defaultPrevented;
      event.preventDefault();
    };
    window.addEventListener("click", stop);
    try {
      renderBar("/collection?view=plants", navItems({}));
      fireEvent.click(bar().getByRole("link", { name: "Sammlung" }), { metaKey: true });
      expect(seen.prevented).toBe(false);
      expect(scroll).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener("click", stop);
      scroll.mockRestore();
    }
  });

  it("US-QS-32 isActivePath decides the selected destination, the sub-pages of a destination included", () => {
    expect(isActivePath("/collection/new", "/collection")).toBe(true);
    expect(isActivePath("/collections", "/collection")).toBe(false);
    expect(isActivePath("/", "/")).toBe(true);
    expect(isActivePath("/today", "/")).toBe(false);
  });
});

describe("US-QS-32 a lock view keeps the destination it was opened from selected (issue 1949, Q-161, SG-NAV-06)", () => {
  const current = () =>
    bar()
      .getAllByRole("link")
      .filter((link) => link.getAttribute("aria-current") === "page")
      .map((link) => link.textContent);

  it.each([
    ["/account/functions?sheet=fn-swapping", "Konto"],
    ["/collection?view=plants", "Sammlung"],
    ["/today/locked", "Heute"],
    ["/friends", "Freunde"],
  ])("US-QS-32 opened from %s, the lock view keeps %s selected", (lockOrigin, label) => {
    render(
      <MemoryRouter initialEntries={[{ pathname: "/unlock/swapping", state: { lockOrigin } }]}>
        <MobileNavBar items={navItems({})} />
      </MemoryRouter>,
    );
    expect(current()).toEqual([label]);
  });

  it.each([
    ["a direct link", undefined],
    ["a state with another origin", { lockOrigin: "https://example.org/collection" }],
    ["a protocol-relative origin", { lockOrigin: "//example.org/collection" }],
  ])("US-QS-32 with %s the lock view belongs to Heute", (_, state) => {
    render(
      <MemoryRouter initialEntries={[{ pathname: "/unlock/swapping", state }]}>
        <MobileNavBar items={navItems({})} />
      </MemoryRouter>,
    );
    expect(current()).toEqual(["Heute"]);
  });
});

describe("US-BES-17 · SG-NAV-06 the page of one pot label keeps Sammlung selected (issue 2755)", () => {
  it("US-BES-17 /label/<id>, opened by a scan, belongs to Sammlung: aria-current is on that tab", () => {
    renderBar("/label/e1", navItems({}));
    const current = bar()
      .getAllByRole("link")
      .filter((link) => link.getAttribute("aria-current") === "page")
      .map((link) => link.textContent);
    expect(current).toEqual(["Sammlung"]);
  });
});
