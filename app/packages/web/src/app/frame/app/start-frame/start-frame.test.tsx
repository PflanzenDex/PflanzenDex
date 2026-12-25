// @vitest-environment jsdom
import { act, cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { likelySignedIn } from "@/account";
import { navItems, PATHS } from "@/shared/patterns/navigation/navigation/navigation";
import {
  barSlot,
  barWords,
  bottomBar,
  DEFAULT_BAR_SLOTS,
  DISCOVER_VIEW_KEY,
  isTabStart,
  startTitleOf,
  topBar,
} from "@/shared/patterns/navigation/nav-item";
import { SAMMLUNG_VIEW_KEY } from "@/shared/patterns/navigation/navigation/sammlung-address";
import { routeFallbackOf } from "@/app/destinations/area-parts/simple-routes/route-fallback/route-fallback";
import { DiscoverRouteSkeleton } from "@/app/destinations/discover-area/discover-area.skeleton";
import { FriendsRouteSkeleton } from "@/app/destinations/area-parts/simple-routes/route-fallback/route-skeletons/route-skeletons";
import { GlobalHeader } from "../../global-header/global-header";
import { MobileNavBar } from "../../mobile-nav-bar/mobile-nav-bar";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { beginAppStart } from "@/shared/ui/skeleton.delayed";
import {
  AppBarSlotProvider,
  useAppBarSlot,
} from "@/shared/patterns/navigation/page-header/app-bar-slot/app-bar-slot";
import { TodaySkeleton } from "@/today";
import type { ReactNode } from "react";
import { StartFrame, StartPageSkeleton } from "./start-frame";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

beforeEach(() => setViewportWidth(360));

/** The top bar of a frame: the element that carries the bar's own class string. */
function topBarOf(container: HTMLElement): HTMLElement | undefined {
  return Array.from(container.querySelectorAll("div")).find((d) => d.className === topBar);
}

/** The classes of an element as a list, so a class is matched whole. */
const classesOf = (el: Element) => el.className.split(/\s+/).filter(Boolean);

/** Renders the frame at the start of the app (the skeleton shows at once, SG-STATE-02) and ends the start after the test. */
function startingAt(path: string) {
  const end = beginAppStart();
  const view = frameAt(path);
  return { ...view, end };
}

function frameAt(path: string, body?: ReactNode) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <StartFrame {...(body === undefined ? {} : { body })} />
    </MemoryRouter>,
  );
}

/**
 * The title of a tab start page as the start draws it below lg (US-QS-32, SG-HEAD-01): the large title is the one h1, in the
 * content; the bar holds the hidden place of the title's copy and no h1, so nothing moves when the page puts its header there.
 */
const largeTitleOf = (container: HTMLElement) => ({
  h1: container.querySelector("main h1")?.textContent,
  bar: container.querySelector("[data-app-bar-slot] [data-bar-title]")?.textContent,
  barH1: container.querySelector("[data-app-bar-slot] h1"),
  large: container.querySelector("main h1")?.className.includes("text-large-title"),
});
const LARGE = (title: string) => ({ h1: title, bar: title, barH1: null, large: true });

describe("US-QS-32 one loading picture from the app start to the page (SG-STATE-02, F-0060, issue 1876)", () => {
  it("US-QS-32 · SG-STATE-02 the start frame draws both bars with the boxes of the shell and the page skeleton in main", async () => {
    const end = beginAppStart();
    try {
      const { container } = frameAt("/collection");
      expect(screen.getByRole("main")).toBeTruthy();
      expect(screen.getByRole("heading", { level: 1, name: "Sammlung" })).toBeTruthy();
      // The page skeleton shows at once at the start (Q-27): one status with its loading text.
      expect(await screen.findAllByRole("status")).toHaveLength(1);
      const bar = container.querySelector("[data-start-bar]");
      expect(bar?.className).toContain("tall-window:fixed");
      expect(bar?.getAttribute("aria-hidden")).toBe("true");
      // The five tabs of the real bar, at every text size, and no "Mehr" (SG-NAV-01).
      expect(bar?.children).toHaveLength(5);
    } finally {
      end();
    }
  });

  it("US-QS-32 · SG-STATE-02 the start frame holds no control: the bars are drawn, not operable", () => {
    frameAt("/");
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });

  it("US-QS-32 a device with a kept, live sign-in likely opens signed in; an expired or missing one does not", () => {
    const key = "oidc.user:https://id.example:pflanzendex";
    expect(likelySignedIn()).toBe(false);
    window.localStorage.setItem(key, JSON.stringify({ expires_at: Date.now() / 1000 - 60 }));
    expect(likelySignedIn()).toBe(false);
    window.localStorage.setItem(key, "kein JSON");
    expect(likelySignedIn()).toBe(false);
    window.localStorage.setItem(key, JSON.stringify({ expires_at: Date.now() / 1000 + 3600 }));
    expect(likelySignedIn()).toBe(true);
  });
});

describe("US-QS-32 the start frame carries a failed account load inside the frame (F-0059, Q03)", () => {
  it("US-QS-32 a body given to the start frame replaces the page skeleton in main, and both bars stay", () => {
    const { container } = frameAt(
      "/today",
      <p role="alert">Dein Konto konnte gerade nicht geladen werden.</p>,
    );
    expect(screen.getByRole("alert").textContent).toContain("Dein Konto konnte");
    expect(screen.queryAllByRole("status")).toHaveLength(0);
    expect(container.querySelector("[data-start-bar]")).not.toBeNull();
    expect(topBarOf(container)).toBeDefined();
    expect(screen.getByRole("main").contains(screen.getByRole("alert"))).toBe(true);
  });

  it("US-QS-32 without a body the start frame shows its skeleton as before", () => {
    const end = beginAppStart();
    try {
      frameAt("/today");
      expect(screen.getAllByRole("status")).toHaveLength(1);
    } finally {
      end();
    }
  });
});

describe("US-QS-32 the start frame carries the title of the page where it is shown (issue 2230)", () => {
  it("US-QS-32 below lg the title of Heute is the large title in the content, the bar holds its hidden place, and the brand is gone", () => {
    const { container } = frameAt(PATHS.today);
    expect(largeTitleOf(container)).toEqual(LARGE("Heute"));
    expect(container.textContent).not.toContain("PflanzenDéx");
  });

  it("US-QS-32 below 1024 px the index of Konto is a start page: its title is the large title, and the brand is gone", () => {
    const { container } = frameAt(PATHS.account);
    expect(largeTitleOf(container)).toEqual(LARGE("Konto"));
    expect(container.textContent).not.toContain("PflanzenDéx");
  });

  it.each([768, 1023])(
    "US-QS-32 · SG-HEAD-01 at %i px (md to below lg) the start draws the top bar as on a phone: the large title of Heute in the content, its hidden place in the bar, no brand",
    (width) => {
      setViewportWidth(width);
      const { container } = frameAt(PATHS.today);
      expect(largeTitleOf(container)).toEqual(LARGE("Heute"));
      expect(container.textContent).not.toContain("PflanzenDéx");
    },
  );

  it.each([768, 1023])(
    "US-QS-32 · SG-HEAD-01 at %i px the index of Konto is a start page and the Betreiber page shows its name in the bar",
    (width) => {
      setViewportWidth(width);
      const account = frameAt(PATHS.account);
      expect(largeTitleOf(account.container)).toEqual(LARGE("Konto"));
      account.unmount();
      const end = beginAppStart();
      try {
        const operator = frameAt(PATHS.operator);
        expect(operator.container.querySelector("[data-app-bar-slot] h1")?.textContent).toBe(
          "Betreiber",
        );
      } finally {
        end();
      }
    },
  );

  it.each([768, 1023])(
    "US-QS-32 · SG-HEAD-02 at %i px an address without a page title of its own shows no brand in the top bar: the bar stays and holds its height",
    (width) => {
      setViewportWidth(width);
      const { container } = frameAt(PATHS.review);
      expect(topBarOf(container)).not.toBeNull();
      expect(topBarOf(container)?.textContent).toBe("");
      expect(topBarOf(container)?.querySelector("[class*='min-h-[44px]']")).not.toBeNull();
    },
  );

  it("US-QS-32 from lg (1024 px) the title is the h1 of the content, and the top bar holds no title", () => {
    setViewportWidth(1024);
    const { container } = frameAt(PATHS.today);
    expect(container.querySelector("main h1")?.textContent).toBe("Heute");
    expect(container.querySelector(".top-0 h1")).toBeNull();
  });

  it("US-QS-32 the root shows the title and the body of Heute, the page it redirects to", () => {
    const { container, end } = startingAt("/");
    try {
      expect(largeTitleOf(container)).toEqual(LARGE("Heute"));
      expect(screen.getByRole("status").textContent).toContain("Heute wird geladen …");
    } finally {
      end();
    }
  });

  it("US-QS-32 the Betreiber page shows its name in the top bar and its own loading status", () => {
    const { container, end } = startingAt(PATHS.operator);
    try {
      expect(container.querySelector("[data-app-bar-slot] h1")?.textContent).toBe("Betreiber");
      expect(screen.getByRole("status").textContent).toContain("Zahlen werden geladen …");
    } finally {
      end();
    }
  });

  it("US-QS-32 · SG-HEAD-02 an address without a page title of its own shows no brand in the top bar", () => {
    const { container } = frameAt(PATHS.review);
    expect(container.querySelector("[data-app-bar-slot]")).toBeNull();
    expect(container.textContent).not.toContain("PflanzenDéx");
    expect(container.querySelector("a")).toBeNull();
  });
});

describe("US-QS-32 · SG-HEAD-01 the start page of a tab: one condition for its title and its large look", () => {
  const ADDRESSES = [
    "/",
    "/today",
    "/collection",
    "/discover",
    "/friends",
    "/account",
    "/operator",
    "/review",
    "/collection/species/x",
  ];

  it.each([true, false])(
    "US-QS-32 the start frame and the skeleton draw a large title exactly where an address has the title of a start page (narrow %s)",
    (narrow) => {
      for (const path of ADDRESSES) {
        // "Betreiber" has a title in the bar and is a pushed page, so it is the one address with a title that is not large.
        const large = path !== "/operator" && startTitleOf(path, narrow) !== null;
        expect(isTabStart(path, narrow), `${path}, narrow ${narrow}`).toBe(large);
      }
      // "Konto" is a start page only while its index is the page (below 1024 px).
      expect(isTabStart("/account", true)).toBe(true);
      expect(isTabStart("/account", false)).toBe(false);
      expect(startTitleOf("/", false)).toBe("Heute");
    },
  );

  it("US-QS-32 · SG-HEAD-01 the start frame follows the scroll: the bar's copy of the title shows once the large title has gone behind the bar, as it does in the shell", () => {
    let report: IntersectionObserverCallback = () => undefined;
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(callback: IntersectionObserverCallback) {
          report = callback;
        }
        observe() {}
        disconnect() {}
      },
    );
    try {
      const { container } = frameAt(PATHS.today);
      const copy = () => container.querySelector("[data-bar-title]");
      expect(copy()?.getAttribute("data-large")).toBe("true");
      act(() =>
        report(
          [
            {
              isIntersecting: false,
              boundingClientRect: { bottom: 0 },
            } as IntersectionObserverEntry,
          ],
          {} as IntersectionObserver,
        ),
      );
      expect(copy()?.getAttribute("data-large")).toBe("false");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("US-QS-32 the start frame and the shell draw the bars alike (issue 2230)", () => {
  it("US-QS-32 the top bar has the class string of the shell's top bar", () => {
    const { container: start } = frameAt(PATHS.today);
    const shell = render(
      <MemoryRouter>
        <GlobalHeader />
      </MemoryRouter>,
    );
    expect(topBarOf(start)?.className).toBe(topBar);
    expect(shell.container.querySelector("header")?.className).toBe(topBar);
  });

  it("US-QS-32 the bottom bar and its words have the class strings of the shell's bottom bar", () => {
    const { container: start } = frameAt(PATHS.today);
    const shell = render(
      <MemoryRouter>
        <MobileNavBar items={navItems({})} />
      </MemoryRouter>,
    );
    const startBar = start.querySelector<HTMLElement>("[data-start-bar]");
    expect(startBar?.className).toBe(bottomBar);
    expect(shell.container.querySelector("nav[data-bottom-bar]")?.className).toBe(bottomBar);
    const realWords = shell.container.querySelector("nav[data-bottom-bar] a > span:last-child");
    expect(realWords?.className).toContain(barWords);
    expect(startBar?.querySelector("span > span:last-child")?.className).toContain(barWords);
  });

  it("US-QS-32 the start bar's slots are size containers and its words share one size, set by the longest word of the five, as the shell's do (SG-NAV-07, issue 2245, issue 2806)", () => {
    const { container } = frameAt(PATHS.today);
    const slots = Array.from(container.querySelectorAll<HTMLElement>("[data-start-bar] > span"));
    const tokens = barSlot.split(" ");
    expect(slots.map((s) => tokens.every((t) => s.className.split(" ").includes(t)))).toEqual(
      slots.map(() => true),
    );
    // One size for all five (issue 2806): the bar holds the longest word of the five ("Entdecken", 9), the words hold none.
    const words = slots.map((s) => s.querySelector<HTMLElement>("span:last-child"));
    expect(words.map((w) => w?.style.getPropertyValue("--bar-word"))).toEqual(["", "", "", "", ""]);
    expect(
      container
        .querySelector<HTMLElement>("[data-start-bar]")
        ?.style.getPropertyValue("--bar-word"),
    ).toBe("9");
  });

  it("US-QS-32 DEFAULT_BAR_SLOTS are the five tabs of the real bar, so the start draws what the shell draws (SG-NAV-01)", () => {
    expect(DEFAULT_BAR_SLOTS).toEqual(navItems({}).map((i) => i.label));
    // Also with the function group social off: the bar keeps all five, so the start does not jump (SG-NAV-01).
    expect(DEFAULT_BAR_SLOTS).toEqual(navItems({ social: false }).map((i) => i.label));
    expect(DEFAULT_BAR_SLOTS).toEqual(["Heute", "Sammlung", "Entdecken", "Freunde", "Konto"]);
  });

  it("US-QS-32 the start bar draws the five slots of the real bar in the same order, with the same classes and no Mehr (SG-NAV-01)", () => {
    const shown = (root: Element, selector: string) =>
      Array.from(root.querySelectorAll<HTMLElement>(selector), (slot) => [
        slot.textContent,
        classesOf(slot).filter((c) => c.startsWith("@") || c === "hidden"),
      ]);
    const start = frameAt(PATHS.today);
    const real = render(
      <MemoryRouter>
        <MobileNavBar items={navItems({})} />
      </MemoryRouter>,
    );
    const drawn = shown(start.container, "[data-start-bar] > span");
    expect(drawn).toHaveLength(5);
    expect(drawn).toEqual(shown(real.container, "nav[data-bottom-bar] > *"));
    expect(drawn.map(([label]) => label)).not.toContain("Mehr");
  });
});

describe("US-QS-32 the shell's start skeleton hands the title over to the route's skeleton (issue 2230)", () => {
  /** The shell's bar and main in miniature: the bar element a title claims, then the content (AppShell lays them out so). */
  function ShellBar() {
    const bar = useAppBarSlot();
    return (
      <header>
        {bar?.claimed ? null : <span>PflanzenDéx</span>}
        <div data-app-bar-slot="" ref={bar?.setElement} />
      </header>
    );
  }
  const shellAt = (path: string, content: ReactNode) => (
    <MemoryRouter initialEntries={[path]}>
      <AppBarSlotProvider>
        <ShellBar />
        <main>{content}</main>
      </AppBarSlotProvider>
    </MemoryRouter>
  );
  const shell = (content: ReactNode) => shellAt(PATHS.today, content);

  it("US-QS-32 below lg the start's title is the large title in the content, the bar holds its place, and no brand shows", () => {
    const { container } = render(shell(<StartPageSkeleton />));
    expect(largeTitleOf(container)).toEqual(LARGE("Heute"));
    expect(container.textContent).not.toContain("PflanzenDéx");
  });

  it("US-QS-32 the route's skeleton takes the title over without a second title or a move of the row", () => {
    const { container, rerender } = render(shell(<StartPageSkeleton />));
    const rowBefore = container.querySelector("[data-app-bar-slot] [data-page-header]")?.className;
    rerender(shell(<TodaySkeleton />));
    expect(container.querySelectorAll("h1")).toHaveLength(1);
    expect(largeTitleOf(container)).toEqual(LARGE("Heute"));
    expect(container.querySelector("[data-app-bar-slot] [data-page-header]")?.className).toBe(
      rowBefore,
    );
  });
});

/**
 * The loading picture of a region as its shape: each status and each block by its classes (the text is checked apart). The
 * page header is not part of the body, so its blocks are left out.
 */
const shapeOf = (root: Element) =>
  Array.from(root.querySelectorAll("[role='status'], .animate-pulse"))
    .filter((el) => el.closest("[data-page-header]") === null)
    .map((el) => el.className);

/** Every function on, as before the shell loads (no feature state): the route's fallback reads the same switches. */
const fallbackState = { suggestionsOn: true, offered: () => true };

describe("US-QS-32 the start frame draws the body of Freunde and Entdecken as their routes do (issue 2243)", () => {
  it("US-QS-32 · issue 2243 /friends: the start frame draws the body of the route's skeleton of Freunde, its large title in the content below lg", () => {
    const { container, end } = startingAt(PATHS.friends);
    try {
      const main = container.querySelector("main") as HTMLElement;
      expect(largeTitleOf(container)).toEqual(LARGE("Freunde"));
      expect(within(main).getByRole("status").textContent).toContain("Freunde werden geladen …");
      const route = render(
        <MemoryRouter>{routeFallbackOf(PATHS.friends, "", fallbackState)}</MemoryRouter>,
      );
      expect(shapeOf(main)).toEqual(shapeOf(route.container));
    } finally {
      end();
    }
  });

  it("US-QS-32 · issue 2243 /discover: the start frame draws the body of Entdecken in the mode the address names, its title in the bar", () => {
    const { container, end } = startingAt(`${PATHS.discover}?view=catalog`);
    try {
      const main = container.querySelector("main") as HTMLElement;
      expect(largeTitleOf(container)).toEqual(LARGE("Entdecken"));
      expect(within(main).getByRole("status").textContent).toContain("Katalog wird geladen …");
      const route = render(
        <MemoryRouter>
          {routeFallbackOf(PATHS.discover, "?view=catalog", fallbackState)}
        </MemoryRouter>,
      );
      expect(shapeOf(main)).toEqual(shapeOf(route.container));
    } finally {
      end();
    }
  });

  it("US-QS-32 · issue 2243 /discover without an address shows the suggestions, and the mode remembered on this device when there is one", () => {
    const first = startingAt(PATHS.discover);
    try {
      expect(screen.getByRole("status").textContent).toContain("Vorschläge werden geladen …");
    } finally {
      first.end();
      cleanup();
    }
    window.localStorage.setItem(DISCOVER_VIEW_KEY, "catalog");
    const second = startingAt(PATHS.discover);
    try {
      expect(screen.getByRole("status").textContent).toContain("Katalog wird geladen …");
    } finally {
      second.end();
    }
  });

  it("US-QS-32 · issue 2243 the body of Freunde and of Entdecken holds one loading status at the start, as the route's skeleton does (DS-56)", () => {
    for (const path of [PATHS.friends, PATHS.discover]) {
      const { container, end } = startingAt(path);
      try {
        expect(container.querySelectorAll("[role='status']"), path).toHaveLength(1);
      } finally {
        end();
        cleanup();
      }
    }
  });
});

describe("US-QS-32 the start hands the body of Freunde and Entdecken over to the route's skeleton (issue 2243)", () => {
  function ShellBar() {
    const bar = useAppBarSlot();
    return (
      <header>
        {bar?.claimed ? null : <span>PflanzenDéx</span>}
        <div data-app-bar-slot="" ref={bar?.setElement} />
      </header>
    );
  }
  const shellAt = (path: string, content: ReactNode) => (
    <MemoryRouter initialEntries={[path]}>
      <AppBarSlotProvider>
        <ShellBar />
        <main>{content}</main>
      </AppBarSlotProvider>
    </MemoryRouter>
  );

  it("US-QS-32 · issue 2243 from the start of /friends to its route's skeleton: the same body, one h1, the large title stays", () => {
    const end = beginAppStart();
    try {
      const { container, rerender } = render(shellAt(PATHS.friends, <StartPageSkeleton />));
      const before = shapeOf(container.querySelector("main") as HTMLElement);
      rerender(shellAt(PATHS.friends, <FriendsRouteSkeleton />));
      expect(container.querySelectorAll("h1")).toHaveLength(1);
      expect(largeTitleOf(container)).toEqual(LARGE("Freunde"));
      expect(shapeOf(container.querySelector("main") as HTMLElement)).toEqual(before);
    } finally {
      end();
    }
  });

  it("US-QS-32 · issue 2243 from the start of /discover to its route's skeleton: the same body, one h1, the large title stays", () => {
    const end = beginAppStart();
    try {
      const { container, rerender } = render(shellAt(PATHS.discover, <StartPageSkeleton />));
      const before = shapeOf(container.querySelector("main") as HTMLElement);
      rerender(shellAt(PATHS.discover, <DiscoverRouteSkeleton view="suggestions" />));
      expect(container.querySelectorAll("h1")).toHaveLength(1);
      expect(largeTitleOf(container)).toEqual(LARGE("Entdecken"));
      expect(shapeOf(container.querySelector("main") as HTMLElement)).toEqual(before);
    } finally {
      end();
    }
  });
});

/** A cold start of `/collection` and the route's fallback of the same address, as the shell takes the picture over. */
async function coldSammlung(search: string) {
  const start = startingAt(`${PATHS.collection}${search}`);
  const main = start.container.querySelector("main") as HTMLElement;
  // The body of the mode is a chunk of its own, what stands before it is in `start-frame.cold.test.tsx`.
  await within(main).findByRole("status");
  const route = render(
    <MemoryRouter>{routeFallbackOf(PATHS.collection, search, fallbackState)}</MemoryRouter>,
  );
  return { ...start, main, route };
}

describe("US-QS-32 a cold start of Sammlung shows one skeleton in the final shape of the page (SG-STATE-02, issue 2252)", () => {
  const MODES = [
    ["the plants", "?view=plants", "Sammlung wird geladen …"],
    ["the plants by care phase", "?view=plants&group=phase", "Pflegephasen werden geladen …"],
    ["the species", "?view=species", "Arten werden geladen …"],
    ["the wishlist", "?view=wishlist", "Wunschliste wird geladen …"],
    ["the equipment", "?view=equipment", "Geräte werden geladen …"],
  ] as const;

  it.each(MODES)(
    'US-QS-32 · SG-STATE-02 %s (%s): the large title, the room of "+" and of the switch, then the body the route draws',
    async (_name, search, label) => {
      const { container, main, route, end } = await coldSammlung(search);
      try {
        expect(largeTitleOf(container)).toEqual(LARGE("Sammlung"));
        expect(container.querySelectorAll("h1")).toHaveLength(1);
        expect(within(main).getByRole("status").textContent).toContain(label);
        expect(main.querySelector(".h-\\[52px\\]")).not.toBeNull();
        // "+" of the loaded page stands in the bar: its room is there from the first frame (SG-HEAD-05).
        expect(container.querySelector("[data-app-bar-slot] .size-11")).not.toBeNull();
        expect(shapeOf(main)).toEqual(shapeOf(route.container));
      } finally {
        end();
      }
    },
  );

  it("US-QS-32 · SG-STATE-02 the management of locations: its title in the bar with the room of the way back, no large title, its own body", async () => {
    const { container, main, route, end } = await coldSammlung("?view=plants&manage=locations");
    try {
      const bar = container.querySelector("[data-app-bar-slot]") as HTMLElement;
      expect(bar.querySelector("h1")?.textContent).toBe("Standorte und Lichtzonen");
      expect(main.querySelector(".text-large-title")).toBeNull();
      expect(bar.querySelector(".h-11.w-11")).not.toBeNull();
      expect(bar.querySelector(".size-11")).toBeNull();
      expect(within(main).getByRole("status").textContent).toContain(
        "Standorte und Lichtzonen werden geladen …",
      );
      expect(shapeOf(main)).toEqual(shapeOf(route.container));
      expect(route.container.querySelector("h1")?.textContent).toBe("Standorte und Lichtzonen");
    } finally {
      end();
    }
  });

  it("US-QS-32 the species: the start keeps the place of the two rows above the search, so nothing moves when they arrive", async () => {
    const { main, end } = await coldSammlung("?view=species");
    try {
      const rank = main.querySelector("[data-skeleton='rank']");
      expect(rank?.querySelectorAll("li")).toHaveLength(2);
      expect(rank?.nextElementSibling?.querySelector(".h-11")).not.toBeNull();
    } finally {
      end();
    }
  });

  it("US-QS-32 /collection without a mode in the address shows the mode remembered on this device", async () => {
    window.localStorage.setItem(SAMMLUNG_VIEW_KEY, "wishlist");
    const { main, end } = await coldSammlung("");
    try {
      expect(within(main).getByRole("status").textContent).toContain("Wunschliste wird geladen …");
    } finally {
      end();
    }
  });

  it("US-QS-32 a failed account load on /collection keeps the title and draws no room for a control", () => {
    const { container } = frameAt(PATHS.collection, <p role="alert">Konto nicht geladen.</p>);
    expect(largeTitleOf(container)).toEqual(LARGE("Sammlung"));
    expect(container.querySelector(".size-11")).toBeNull();
  });

  it("US-QS-32 · issue 2252 /discover?view=catalog: the switch keeps the loaded height, the catalog its rows of thumbnails", () => {
    const { container, end } = startingAt(`${PATHS.discover}?view=catalog`);
    try {
      const main = container.querySelector("main") as HTMLElement;
      expect(main.querySelector(".h-\\[52px\\]")).not.toBeNull();
      expect(main.querySelectorAll('[class~="size-[56px]"]')).toHaveLength(3);
    } finally {
      end();
    }
  });
});
