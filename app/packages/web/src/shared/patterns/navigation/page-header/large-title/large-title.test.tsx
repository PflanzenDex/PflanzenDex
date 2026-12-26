// @vitest-environment jsdom
import { act, cleanup, render, screen, within } from "@testing-library/react";
import type { ReactElement } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { topBar } from "../../nav-item";
import { AppBarSlotProvider, useAppBarSlot } from "../app-bar-slot/app-bar-slot";
import { BarYield } from "../app-bar-slot/app-bar-slot.yield";
import { PageHeader } from "../page-header";
import { PageTitle } from "../page-title/page-title";

/** An IntersectionObserver the test drives by hand: the real one needs a layout engine. */
class FakeObserver {
  static all: FakeObserver[] = [];
  readonly observed: Element[] = [];
  constructor(
    private readonly report: IntersectionObserverCallback,
    readonly options: IntersectionObserverInit | undefined,
  ) {
    FakeObserver.all.push(this);
  }
  observe(element: Element) {
    this.observed.push(element);
  }
  disconnect() {}
  unobserve() {}
  /** The large title is in the window, or has gone up behind the bar (its lower edge at `bottom`). */
  emit(isIntersecting: boolean, bottom: number) {
    act(() =>
      this.report(
        [{ isIntersecting, boundingClientRect: { bottom } } as IntersectionObserverEntry],
        this as unknown as IntersectionObserver,
      ),
    );
  }
}
const observer = () => FakeObserver.all[FakeObserver.all.length - 1] as FakeObserver;

/** The top bar of the shell in miniature, 52 px high: the slot a header goes into. */
function TestBar() {
  const bar = useAppBarSlot();
  return (
    <header
      ref={(el) => {
        if (el) el.getBoundingClientRect = () => ({ bottom: 52 }) as DOMRect;
      }}
    >
      <div data-app-bar-slot="" ref={bar?.setElement} />
    </header>
  );
}
const shell = (children: ReactElement) => (
  <MemoryRouter>
    <AppBarSlotProvider>
      <TestBar />
      <main>{children}</main>
    </AppBarSlotProvider>
  </MemoryRouter>
);
const bar = (container: HTMLElement) =>
  container.querySelector("[data-app-bar-slot]") as HTMLElement;
const barTitle = (container: HTMLElement) =>
  bar(container).querySelector("[data-bar-title]") as HTMLElement;

beforeEach(() => {
  FakeObserver.all = [];
  vi.stubGlobal("IntersectionObserver", FakeObserver);
  setViewportWidth(360);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-QS-32 · SG-HEAD-01 the large title of the start page of a tab", () => {
  it("US-QS-32 · SG-HEAD-01 below lg the large title is the page's one h1 in the content, Large Title 34 px bold, and the bar holds no h1", () => {
    const { container } = render(shell(<PageHeader large title="Sammlung" />));
    const h1 = within(container.querySelector("main") as HTMLElement).getByRole("heading", {
      level: 1,
      name: "Sammlung",
    });
    expect(h1.className).toContain("text-large-title");
    expect(h1.className).toContain("font-bold");
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(bar(container).querySelector("h1")).toBeNull();
  });

  it("US-QS-32 · SG-HEAD-01 the actions go into the bar at the trailing edge, and the bar's copy of the title is hidden from assistive technology", () => {
    const { container } = render(
      shell(
        <PageHeader
          large
          title="Sammlung"
          actions={[
            <button key="add" type="button">
              Pflanze anlegen
            </button>,
          ]}
        />,
      ),
    );
    expect(
      within(bar(container))
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual(["Pflanze anlegen"]);
    expect(container.querySelector("main button")).toBeNull();
    const copy = barTitle(container);
    expect(copy.textContent).toBe("Sammlung");
    expect(copy.getAttribute("aria-hidden")).toBe("true");
    expect(within(bar(container)).queryByRole("heading")).toBeNull();
  });

  it("US-QS-32 · SG-HEAD-01 while the large title shows, the bar's title is hidden; when the content scrolls and the title leaves, the bar shows it; back at the top it hides again", () => {
    const { container } = render(shell(<PageHeader large title="Heute" />));
    expect(barTitle(container).getAttribute("data-large")).toBe("true");
    expect(barTitle(container).className).toContain("invisible");
    observer().emit(false, 40);
    expect(barTitle(container).getAttribute("data-large")).toBe("false");
    expect(barTitle(container).className).not.toContain("invisible");
    expect(barTitle(container).className).toContain("opacity-100");
    observer().emit(true, 100);
    expect(barTitle(container).getAttribute("data-large")).toBe("true");
    expect(barTitle(container).className).toContain("invisible");
  });

  it("US-QS-32 · SG-HEAD-01 the title counts as gone behind the bar, not at the window's edge: the observer's root starts at the bar's lower edge", () => {
    const { container } = render(shell(<PageHeader large title="Heute" />));
    expect(observer().options?.rootMargin).toBe("-52px 0px 0px 0px");
    expect(observer().observed).toEqual([container.querySelector("main h1")]);
    // Out of the window below the bar's edge (not behind it) is no collapse.
    observer().emit(false, 400);
    expect(barTitle(container).getAttribute("data-large")).toBe("true");
  });

  it("US-QS-32 · SG-HEAD-01 a resize (a larger text size grows the bar) reads the bar's edge again, and a header that leaves stops observing", () => {
    const { unmount } = render(shell(<PageHeader large title="Heute" />));
    const before = FakeObserver.all.length;
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });
    expect(FakeObserver.all.length).toBe(before + 1);
    expect(observer().options?.rootMargin).toBe("-52px 0px 0px 0px");
    unmount();
    const after = FakeObserver.all.length;
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });
    expect(FakeObserver.all.length).toBe(after);
  });

  it("US-QS-32 · SG-MOTION-02 the bar's title fades by a transition that reduced motion ends", () => {
    const { container } = render(shell(<PageHeader large title="Heute" />));
    const cls = barTitle(container).className;
    expect(cls).toContain("transition-opacity");
    expect(cls).toContain("motion-reduce:transition-none");
  });

  it("US-QS-32 · SG-HEAD-01 without an observer the bar's copy of the title shows for good, so the bar is never blank, and the page keeps its one h1", () => {
    vi.unstubAllGlobals();
    const { container } = render(shell(<PageHeader large title="Heute" />));
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(barTitle(container).getAttribute("data-large")).toBe("false");
    expect(barTitle(container).className).toContain("opacity-100");
    expect(barTitle(container).className).not.toContain("invisible");
  });

  it("US-QS-32 · SG-HEAD-01 a start page has no way back and no subject: the type refuses both, so the header never drops them silently", () => {
    const refused = [
      // @ts-expect-error a large header takes no way back
      <PageHeader key="a" large title="Heute" back={{ label: "Zurück", to: "/" }} />,
      // @ts-expect-error a large header takes no subject
      <PageHeader key="b" large title="Heute" subject="Aloe" />,
    ];
    expect(refused).toHaveLength(2);
    // The same props are fine for the header of a pushed page.
    const { container } = render(
      <MemoryRouter>
        <PageHeader title="Messen" back={{ label: "Zurück", to: "/" }} subject="Aloe" />
      </MemoryRouter>,
    );
    expect(container.querySelector("a")?.getAttribute("href")).toBe("/");
  });

  it.each([768, 1023])(
    "US-QS-32 · SG-HEAD-01 at %i px (md to below lg) the large title is the one h1 in the content and the bar holds its hidden copy and the actions, as below md",
    (width) => {
      setViewportWidth(width);
      const { container } = render(
        shell(
          <PageHeader
            large
            title="Sammlung"
            actions={[
              <button key="add" type="button">
                Pflanze anlegen
              </button>,
            ]}
          />,
        ),
      );
      const h1 = screen.getByRole("heading", { level: 1, name: "Sammlung" });
      expect(container.querySelector("main")?.contains(h1)).toBe(true);
      expect(bar(container).contains(h1)).toBe(false);
      expect(bar(container).querySelector("[data-bar-title]")?.textContent).toBe("Sammlung");
      expect(within(bar(container)).getByRole("button", { name: "Pflanze anlegen" })).toBeTruthy();
      expect(container.querySelector("main [data-large-title]")?.className).not.toContain("sticky");
    },
  );

  it("US-QS-32 · SG-HEAD-01 · SG-LIST-02 from lg there is no bar: the large title and the actions stand in the content row, which stays at the top like the head of any page", () => {
    setViewportWidth(1024);
    const { container } = render(
      shell(
        <PageHeader
          large
          title="Sammlung"
          actions={[
            <button key="add" type="button">
              Pflanze anlegen
            </button>,
          ]}
        />,
      ),
    );
    const row = container.querySelector("main [data-large-title]") as HTMLElement;
    expect(within(row).getByRole("heading", { level: 1, name: "Sammlung" })).toBeTruthy();
    expect(within(row).getByRole("button", { name: "Pflanze anlegen" })).toBeTruthy();
    expect(row.className).toContain("lg:sticky");
    expect(row.className).not.toContain("md:sticky");
    expect(bar(container).childElementCount).toBe(0);
  });

  it("US-QS-32 · SG-HEAD-01 a second header (the skeleton and the page) renders nothing while the first one holds the bar: one h1 on the page", () => {
    render(
      shell(
        <>
          <PageHeader large fallback title="Heute" />
          <PageHeader large title="Heute" />
        </>,
      ),
    );
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });

  it("US-QS-32 · SG-HEAD-01 when the skeleton's title leaves, the page's header takes the bar and shows the one h1 (the start of Heute)", () => {
    const { container, rerender } = render(
      shell(
        <>
          <PageTitle large title="Heute" />
          <PageHeader large title="Heute" />
        </>,
      ),
    );
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    rerender(shell(<PageHeader large title="Heute" />));
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(barTitle(container).textContent).toBe("Heute");
    expect(screen.getByRole("heading", { level: 1 }).hasAttribute("data-route-fallback")).toBe(
      false,
    );
  });

  it("US-QS-32 · SG-HEAD-01 a header in a hidden part of the page never claims the bar, so the visible header's large title shows, also when the hidden one mounted first", () => {
    const { container } = render(
      shell(
        <>
          <div hidden>
            <BarYield hidden>
              <PageHeader large title="Heute" />
            </BarYield>
          </div>
          <PageHeader large fallback title="Heute" />
        </>,
      ),
    );
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(container.querySelector("main > h1, main > [data-large-title] h1")).not.toBeNull();
    expect(barTitle(container).textContent).toBe("Heute");
    expect(container.querySelectorAll("[data-bar-title]")).toHaveLength(1);
  });

  it("US-QS-32 · SG-HEAD-01 a part that is shown inside a hidden part stays hidden: the yield holds for everything below it", () => {
    const { container } = render(
      shell(
        <BarYield hidden>
          <BarYield hidden={false}>
            <PageHeader large title="Heute" />
          </BarYield>
        </BarYield>,
      ),
    );
    expect(barTitle(container)).toBeNull();
    expect(container.querySelector("main h1")?.textContent).toBe("Heute");
  });

  it("US-QS-32 · SG-HEAD-03 a section header (h2) is never a large title, even when `large` is set", () => {
    render(shell(<PageHeader large heading="h2" title="Profil" />));
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
    expect(screen.getByRole("heading", { level: 2 }).className).not.toContain("text-large-title");
  });

  it("US-QS-32 · SG-HEAD-01 a pushed page (no `large`) keeps its title in the bar, in Headline 17 px semibold", () => {
    const { container } = render(shell(<PageHeader title="Tauschbörse" />));
    const h1 = within(bar(container)).getByRole("heading", { level: 1 });
    expect(h1.className).toContain("text-base");
    expect(h1.className).toContain("font-semibold");
    expect(container.querySelector("main h1")).toBeNull();
  });

  it("US-QS-32 · SG-HEAD-01 the bar has no hairline and no card fill while the large title shows (the bar is the page), and gets both when the title is in the bar", () => {
    expect(topBar).toContain("has-[[data-bar-title][data-large=true]]:border-transparent");
    expect(topBar).toContain("has-[[data-bar-title][data-large=true]]:bg-background");
  });
});

describe("US-QS-32 · SG-TYPE-04 the large title at a large text size", () => {
  it("US-QS-32 · SG-TYPE-04 the title sizes itself by its row: at most Large Title, at least Title 2, the longest word fitting the row", () => {
    const { container } = render(shell(<PageHeader large title="Entdecken" />));
    const h1 = container.querySelector("main h1") as HTMLElement;
    // "Entdecken" has 9 characters: the row's width over 9 characters times 0.7 em.
    expect(h1.style.fontSize).toBe(
      "min(var(--text-large-title), max(var(--text-xl), calc(100cqi / 9 / 0.7)))",
    );
    expect((h1.parentElement as HTMLElement).className).toContain("[container-type:inline-size]");
  });

  it("US-QS-32 · SG-TYPE-04 a title of several words takes the longest word, and a title that is no text takes no size of its own", () => {
    const { container, rerender } = render(shell(<PageHeader large title="Mein schöner Garten" />));
    expect((container.querySelector("main h1") as HTMLElement).style.fontSize).toContain(
      "calc(100cqi / 7 / 0.7)",
    );
    rerender(shell(<PageHeader large title={<>Heute</>} />));
    expect((container.querySelector("main h1") as HTMLElement).style.fontSize).toBe("");
  });
});

describe("US-QS-32 · SG-HEAD-01 the large title of a loading page (PageTitle)", () => {
  it("US-QS-32 the skeleton of a tab start page draws the large title in the content and the hidden place of the title in the bar, so nothing moves when the page arrives", () => {
    const skeleton = render(shell(<PageTitle large title="Heute" />));
    const page = render(shell(<PageHeader large title="Heute" />));
    const h1 = (c: HTMLElement) => c.querySelector("main h1") as HTMLElement;
    expect(h1(skeleton.container).className).toBe(h1(page.container).className);
    expect(h1(skeleton.container).hasAttribute("data-route-fallback")).toBe(true);
    expect(barTitle(skeleton.container).className).toContain("invisible");
    expect(barTitle(skeleton.container).getAttribute("data-large")).toBe("true");
    expect(bar(skeleton.container).querySelector("h1")).toBeNull();
  });

  it("US-QS-32 · SG-HEAD-01 the loading title follows the scroll like the page's header: its copy in the bar shows when the large title has gone behind the bar, and the bar styling flips with it", () => {
    const { container } = render(shell(<PageTitle large title="Heute" />));
    expect(barTitle(container).getAttribute("data-large")).toBe("true");
    observer().emit(false, 40);
    expect(barTitle(container).getAttribute("data-large")).toBe("false");
    expect(barTitle(container).className).toContain("opacity-100");
    observer().emit(true, 100);
    expect(barTitle(container).getAttribute("data-large")).toBe("true");
  });

  it("US-QS-32 a loading page that is no start page of a tab keeps its title in the bar", () => {
    const { container } = render(shell(<PageTitle title="Betreiber" />));
    expect(bar(container).querySelector("h1")?.textContent).toBe("Betreiber");
    expect(container.querySelector("main h1")).toBeNull();
  });

  it.each([768, 1023])(
    "US-QS-32 at %i px (md to below lg) the loading title of a tab start page is the large title in the content, and the bar holds its place",
    (width) => {
      setViewportWidth(width);
      const { container } = render(shell(<PageTitle large title="Heute" />));
      expect(container.querySelector("main h1")?.className).toContain("text-large-title");
      expect(barTitle(container).getAttribute("data-large")).toBe("true");
    },
  );

  it("US-QS-32 from lg the loading title of a tab start page is the large title in the content", () => {
    setViewportWidth(1024);
    const { container } = render(shell(<PageTitle large title="Heute" />));
    expect(container.querySelector("main h1")?.className).toContain("text-large-title");
    expect(bar(container).childElementCount).toBe(0);
  });
});
