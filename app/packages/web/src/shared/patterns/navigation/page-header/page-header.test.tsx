// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import {
  MemoryRouter,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useNavigationType,
} from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { composeStories } from "@storybook/react-vite";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { AppBarSlotProvider, useAppBarSlot } from "./app-bar-slot/app-bar-slot";
import { PageHeader, type PageActions } from "./page-header";
import * as stories from "./page-header.stories";
import { LayerScope } from "@/shared/ui/layer-scope";
import { pushedState } from "../pushed-page/pushed-page";

/** Renders inside a router, because the back control of a page is a link to its address. */
const inRouter = (ui: ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>);

/** The top bar of the shell in miniature: the slot element a page header goes into (the real one is GlobalHeader). */
function TestBar() {
  const bar = useAppBarSlot();
  return (
    <header>
      <div data-app-bar-slot="" ref={bar?.setElement} />
    </header>
  );
}

/** A shell with a bar and a content region, as AppShell lays them out: the bar first, the page in `main`. */
function InShell(props: { children: ReactElement }) {
  return (
    <MemoryRouter>
      <AppBarSlotProvider>
        <TestBar />
        <main>{props.children}</main>
      </AppBarSlotProvider>
    </MemoryRouter>
  );
}

afterEach(cleanup);
beforeEach(() => setViewportWidth(360));

describe("US-QS-14 · US-QS-15 PageHeader, the one header of a sub-page", () => {
  it("US-QS-14 renders the title as the one h1 of the page", () => {
    inRouter(<PageHeader title="Tauschbörse" />);
    const headings = screen.getAllByRole("heading", { level: 1 });
    expect(headings.map((h) => h.textContent)).toEqual(["Tauschbörse"]);
  });

  it("US-QS-14 the back link is named after its target and leads to its address", async () => {
    render(
      <MemoryRouter initialEntries={["/friends/exchange"]}>
        <Routes>
          <Route
            path="/friends/exchange"
            element={
              <PageHeader
                title="Tauschbörse"
                back={{ label: "Zurück zu Freunde", to: "/friends" }}
              />
            }
          />
          <Route path="/friends" element={<p>Freunde-Liste</p>} />
        </Routes>
      </MemoryRouter>,
    );
    const back = screen.getByRole("link", { name: "Zurück zu Freunde" });
    expect(back.getAttribute("href")).toBe("/friends");
    await userEvent.click(back);
    expect(screen.getByText("Freunde-Liste")).toBeTruthy();
  });

  it("US-QS-14 the back button has an accessible name and calls back", async () => {
    const onBack = vi.fn();
    render(<PageHeader title="Messen: Aloe" back={{ label: "Zurück zur Sammlung", onBack }} />);
    await userEvent.click(screen.getByRole("button", { name: "Zurück zur Sammlung" }));
    expect(onBack).toHaveBeenCalledOnce();
  });

  it("US-QS-14 · DS-15 the back control is a 44 px target, a chevron with the title of its parent, not a text pill", () => {
    inRouter(<PageHeader title="Profil" back={{ label: "Zurück zu Konto", to: "/account" }} />);
    const back = screen.getByRole("link", { name: "Zurück zu Konto" });
    expect(back.className).toContain("min-h-[44px]");
    expect(back.className).toContain("min-w-[44px]");
    expect(back.className).toContain("shrink-0");
  });

  it("US-QS-32 · SG-HEAD-04 the back control shows the chevron and the title of its parent as text, and its name stays the whole label", () => {
    inRouter(<PageHeader title="Profil" back={{ label: "Zurück zu Konto", to: "/account" }} />);
    const back = screen.getByRole("link", { name: "Zurück zu Konto" });
    // The visible text is the parent's title; "Zurück zu" is in the name (WCAG 2.5.3: the visible words are in the name).
    expect(back.textContent).toBe("Konto");
    expect(back.getAttribute("aria-label")).toContain(back.textContent ?? "");
    expect(back.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    // The title is hidden from the accessible tree, so a screen reader hears the label once.
    expect(within(back).queryByText("Konto")?.closest("[aria-hidden='true']")).not.toBeNull();
  });

  it("US-QS-32 · SG-HEAD-04 a way back inside a view shows the parent title on a button, too", () => {
    render(
      <PageHeader
        title="Aloe vera"
        back={{ label: "Zurück zur Sammlung", onBack: () => undefined }}
      />,
    );
    const back = screen.getByRole("button", { name: "Zurück zur Sammlung" });
    expect(back.textContent).toBe("Sammlung");
  });

  it("US-QS-32 · SG-HEAD-04 an article after 'zu' is no part of the title: 'Zurück zu den Karten' shows 'Karten'", () => {
    render(
      <PageHeader title="Aloe" back={{ label: "Zurück zu den Karten", onBack: () => undefined }} />,
    );
    expect(screen.getByRole("button", { name: "Zurück zu den Karten" }).textContent).toBe("Karten");
  });

  it("US-QS-32 · SG-HEAD-04 a way back with no parent in its name ('Zurück') is the chevron alone", () => {
    render(<PageHeader title="Konto" back={{ label: "Zurück", onBack: () => undefined }} />);
    const back = screen.getByRole("button", { name: "Zurück" });
    expect(back.textContent).toBe("");
    expect(back.className).toContain("min-w-[44px]");
  });

  it("US-QS-32 · SG-HEAD-04 the title is all or nothing: it measures itself by its length against the row, never gets cut by an ellipsis", () => {
    const long =
      "Eine sehr lange Überschrift der übergeordneten Seite, die nie neben das Zeichen passt";
    inRouter(<PageHeader title="Profil" back={{ label: `Zurück zu ${long}`, to: "/account" }} />);
    const back = screen.getByRole("link", { name: `Zurück zu ${long}` });
    expect(back.style.getPropertyValue("--back-chars")).toBe(String([...long].length));
    const shown = within(back).getByText(long).parentElement;
    // The width is a max-width of the row's share minus the title's length, 0 when it does not fit; no truncation, no wrap.
    expect(shown?.className).toContain("max-width:clamp(0px,calc((45cqi");
    expect(shown?.className).toContain("overflow-hidden");
    expect(shown?.className).toContain("whitespace-nowrap");
    expect(shown?.className).not.toContain("truncate");
    expect(shown?.className).not.toContain("text-ellipsis");
    // The row is the size container the share is measured by; the name still carries the whole label.
    expect(back.closest("[data-page-header]")?.className).toContain("container-type:inline-size");
  });

  it("US-QS-32 · SG-HEAD-04 the length of a title is counted in characters, not in UTF-16 units", () => {
    inRouter(<PageHeader title="Profil" back={{ label: "Zurück zu Äste 🌿", to: "/account" }} />);
    const back = screen.getByRole("link", { name: "Zurück zu Äste 🌿" });
    expect(back.style.getPropertyValue("--back-chars")).toBe("6");
  });

  it("US-QS-14 the optional action renders beside the title", () => {
    inRouter(<PageHeader title="Freunde" action={<button type="button">Geräte</button>} />);
    expect(screen.getByRole("heading", { level: 1, name: "Freunde" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Geräte" })).toBeTruthy();
  });

  it("US-QS-14 without a back target the header shows no back control", () => {
    inRouter(<PageHeader title="Prüfliste" />);
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("US-QS-14 a section header is a level-2 heading, so the page keeps its one h1 elsewhere", () => {
    inRouter(<PageHeader title="Profil" heading="h2" />);
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
    expect(screen.getByRole("heading", { level: 2, name: "Profil" })).toBeTruthy();
  });

  it("US-QS-15 at a large text size the action wraps below the title instead of squeezing it to nothing", () => {
    inRouter(
      <PageHeader title="Tauschbörse" action={<button type="button">Angebot anlegen</button>} />,
    );
    const row = document.querySelector("[data-page-header]");
    expect(row?.className).toContain("flex-wrap");
    const title = screen.getByRole("heading", { level: 1 });
    expect(title.className).toContain("min-w-min");
    expect(screen.getByRole("button").parentElement?.className).toContain("max-w-full");
  });

  it("NFR-13 with a way back the title claims 230 px beside the back control, so a narrower row wraps and the back control sits above the title", () => {
    inRouter(
      <PageHeader
        title="Adiantum raddianum"
        back={{ label: "Zurück zur Suche", to: "/discover" }}
      />,
    );
    const row = document.querySelector("[data-page-header]");
    expect(row?.className).toContain("flex-wrap");
    const title = screen.getByRole("heading", { level: 1 });
    expect(title.className).toContain("basis-[230px]");
    expect(title.className).toContain("grow");
    expect(title.className).not.toContain("min-w-20");
    expect(screen.getByRole("link", { name: "Zurück zur Suche" }).className).toContain("shrink-0");
  });

  it("NFR-13 a title beside a way back keeps its longest word whole at 200 % text; only a word wider than the column may break", () => {
    inRouter(
      <PageHeader
        title="Passende Angebote"
        back={{ label: "Zurück zu Freunde", to: "/friends" }}
      />,
    );
    const classes = screen.getByRole("heading", { level: 1 }).className.split(" ");
    // `anywhere` would take the word out of the flex minimum, so the title could stay narrower than its longest word.
    expect(classes).not.toContain("[overflow-wrap:anywhere]");
    expect(classes).toContain("[overflow-wrap:break-word]");
    // An explicit minimum would replace the content-based one; `max-w-full` caps that one at the column.
    expect(classes.filter((c) => c.startsWith("min-w-"))).toEqual([]);
    expect(classes).toContain("max-w-full");
  });

  it("NFR-13 the back control keeps its 44 px target and does not shrink when the title takes the row below it", () => {
    render(
      <PageHeader
        title="Messen: Aloe"
        back={{ label: "Zurück zur Sammlung", onBack: () => undefined }}
      />,
    );
    const back = screen.getByRole("button", { name: "Zurück zur Sammlung" });
    expect(back.className).toContain("shrink-0");
    expect(back.className).toContain("min-h-[44px]");
    expect(back.className).toContain("min-w-[44px]");
  });

  it("NFR-13 with an action no word of the title breaks inside: the title is at least its longest word", () => {
    inRouter(
      <PageHeader title="Tauschbörse" action={<button type="button">Angebot anlegen</button>} />,
    );
    const title = screen.getByRole("heading", { level: 1 });
    expect(title.className).toContain("min-w-min");
    expect(title.className).toContain("[overflow-wrap:normal]");
    expect(title.className).not.toContain("min-w-20");
    expect(title.className).not.toContain("anywhere");
  });

  it("NFR-13 with a way back and an action the title is at least its longest word, so the action wraps under the title (#1177)", () => {
    inRouter(
      <PageHeader
        title="Tauschbörse"
        back={{ label: "Zurück zu Freunde", to: "/friends" }}
        action={<button type="button">Angebot anlegen</button>}
      />,
    );
    expect(document.querySelector("[data-page-header]")?.className).toContain("flex-wrap");
    const title = screen.getByRole("heading", { level: 1 });
    expect(title.className).toContain("min-w-min");
    expect(title.className).not.toContain("min-w-20");
    expect(title.className).not.toContain("min-w-[230px]");
  });

  it("NFR-13 without an action the title keeps the 5 rem minimum and the anywhere wrap, so other headers do not change", () => {
    inRouter(<PageHeader title="Freunde" />);
    const title = screen.getByRole("heading", { level: 1 });
    expect(title.className).toContain("min-w-20");
    expect(title.className).toContain("[overflow-wrap:anywhere]");
    expect(title.className).not.toContain("min-w-min");
  });
});

describe("US-QS-32 PageHeader in the top bar below lg (SG-HEAD-01, SG-HEAD-04, SG-HEAD-05)", () => {
  const back = { label: "Zurück zu Freunde", to: "/friends" };

  it("US-QS-32 below md the h1, the way back and the actions go into the bar, and the content keeps none of them", () => {
    const { container } = render(
      <InShell>
        <PageHeader
          title="Tauschbörse"
          back={back}
          actions={[
            <button key="a" type="button">
              Angebot anlegen
            </button>,
            <button key="b" type="button">
              Mehr
            </button>,
          ]}
        />
      </InShell>,
    );
    const bar = container.querySelector("[data-app-bar-slot]") as HTMLElement;
    const content = container.querySelector("main") as HTMLElement;
    expect(within(bar).getByRole("heading", { level: 1 }).textContent).toBe("Tauschbörse");
    expect(within(bar).getByRole("link", { name: "Zurück zu Freunde" }).getAttribute("href")).toBe(
      "/friends",
    );
    expect(
      within(bar)
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual(["Angebot anlegen", "Mehr"]);
    expect(content.querySelector("h1")).toBeNull();
    expect(content.querySelector("[data-page-header]")).toBeNull();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });

  it("US-QS-32 · US-QS-15 below lg the bar title is Headline (17 px semibold), one line first and never cut by an ellipsis, the row is at least 44 px high", () => {
    render(
      <InShell>
        <PageHeader title="Tauschbörse" back={back} />
      </InShell>,
    );
    const title = screen.getByRole("heading", { level: 1 });
    expect(title.className).toContain("text-base");
    expect(title.className).toContain("font-semibold");
    // The row yields before the title wraps (SG-HEAD-04, issue 3067): one line first, a second one only as the last step.
    expect(title.className).toContain("whitespace-nowrap");
    expect(title.className).not.toContain("truncate");
    expect(document.querySelector("[data-page-header]")?.className).toContain("min-h-[44px]");
  });

  it("US-QS-15 · SG-HEAD-04 in the bar an action never wraps below the title: the row is one row, the title gives way, the action keeps its size (issue 3067)", () => {
    render(
      <InShell>
        <PageHeader
          title="Tauschbörse"
          back={back}
          action={<button type="button">Angebot anlegen</button>}
        />
      </InShell>,
    );
    const row = document.querySelector("[data-app-bar-slot] [data-page-header]") as HTMLElement;
    expect(row.className.split(" ")).toContain("flex-nowrap");
    expect(row.className.split(" ")).not.toContain("flex-wrap");
    const title = within(row).getByRole("heading", { level: 1 });
    expect(title.className.split(" ")).toContain("min-w-0");
    expect(title.className.split(" ")).not.toContain("min-w-min");
    expect(title.className).toContain("text-base");
    expect(within(row).getByRole("button").parentElement?.className).toContain("shrink-0");
  });

  it("US-QS-32 a bar title beside an action is never hyphenated, so a word stays whole when the title takes its second line (issue 2231)", () => {
    render(
      <InShell>
        <PageHeader title="Sammlung" action={<button type="button">Ansicht</button>} />
      </InShell>,
    );
    // The base layer hyphenates every h1 (issue 1315); a hyphenation point would break "Sammlung" into "Samm-" and "lung".
    const title = screen.getByRole("heading", { level: 1 });
    expect(title.className.split(" ")).toContain("hyphens-manual");
  });

  it("NFR-13 a content title that keeps its longest word is never hyphenated, with an action or a way back (issue 2231)", () => {
    setViewportWidth(1024);
    inRouter(
      <>
        <PageHeader title="Tauschbörse" action={<button type="button">Anbieten</button>} />
        <PageHeader title="Passende Angebote" heading="h2" back={back} />
        <PageHeader title="Freunde" heading="h2" />
      </>,
    );
    const [withAction, withBack, plain] = screen.getAllByRole("heading");
    expect(withAction?.className.split(" ")).toContain("hyphens-manual");
    expect(withBack?.className.split(" ")).toContain("hyphens-manual");
    // A title without either keeps the base layer's syllable break for a word wider than the window (issue 1315).
    expect(plain?.className.split(" ")).not.toContain("hyphens-manual");
  });

  it("US-QS-32 the bar's back control keeps its 44 px target and stays at the leading edge", () => {
    render(
      <InShell>
        <PageHeader title="Tauschbörse" back={back} />
      </InShell>,
    );
    const link = screen.getByRole("link", { name: "Zurück zu Freunde" });
    expect(link.className).toContain("min-h-[44px]");
    expect(link.className).toContain("min-w-[44px]");
    expect(link.className).toContain("shrink-0");
    expect(link.parentElement?.closest("[data-app-bar-slot]")).not.toBeNull();
    expect(link.parentElement?.firstElementChild).toBe(link);
  });

  it.each([768, 1023])(
    "US-QS-32 · SG-HEAD-01 at %i px (md to below lg) the header goes into the bar, as on a phone: the tab bar stands there too",
    (width) => {
      setViewportWidth(width);
      const { container } = render(
        <InShell>
          <PageHeader title="Tauschbörse" back={back} />
        </InShell>,
      );
      expect(container.querySelector("[data-app-bar-slot] h1")?.textContent).toBe("Tauschbörse");
      expect(container.querySelector("main h1")).toBeNull();
      expect(
        within(container.querySelector("[data-app-bar-slot]") as HTMLElement).getByRole("link", {
          name: "Zurück zu Freunde",
        }),
      ).toBeTruthy();
    },
  );

  it("US-QS-32 wide (lg and up) the header stays in the content, as before, even with a bar", () => {
    setViewportWidth(1024);
    const { container } = render(
      <InShell>
        <PageHeader title="Tauschbörse" back={back} />
      </InShell>,
    );
    expect((container.querySelector("[data-app-bar-slot]") as HTMLElement).children).toHaveLength(
      0,
    );
    expect(container.querySelector("main h1")?.textContent).toBe("Tauschbörse");
    expect(screen.getByRole("heading", { level: 1 }).className).toContain("text-xl");
  });

  it("US-QS-32 without a bar (no shell) the header stays in the content on a phone", () => {
    const { container } = inRouter(<PageHeader title="Freunde" />);
    expect(container.querySelector("h1")?.textContent).toBe("Freunde");
  });

  it("US-QS-32 a section header (h2) never goes into the bar", () => {
    const { container } = render(
      <InShell>
        <PageHeader title="Profil" heading="h2" />
      </InShell>,
    );
    expect((container.querySelector("[data-app-bar-slot]") as HTMLElement).children).toHaveLength(
      0,
    );
    expect(container.querySelector("main h2")?.textContent).toBe("Profil");
  });

  it("US-QS-32 the subject (the object's name) stays inline in the content, never in the bar", () => {
    const { container } = render(
      <InShell>
        <PageHeader title="Messen" back={back} subject="Aloe vera" />
      </InShell>,
    );
    const bar = container.querySelector("[data-app-bar-slot]") as HTMLElement;
    const content = container.querySelector("main") as HTMLElement;
    expect(within(bar).queryByText("Aloe vera")).toBeNull();
    const subject = within(content).getByText("Aloe vera");
    expect(subject.tagName).toBe("P");
    expect(subject.className).toContain("text-base");
    expect(subject.className).toContain("font-semibold");
    expect(subject.className).toContain("line-clamp-2");
    expect(subject.className).toContain("break-words");
  });

  it("US-QS-32 at most two actions: two render in the bar, the type allows no third", () => {
    const pair: PageActions = [<span key="a" />, <span key="b" />];
    // @ts-expect-error SG-HEAD-04, SG-HEAD-05: a third action is refused by the type
    const three: PageActions = [<span key="a" />, <span key="b" />, <span key="c" />];
    expect(pair.length + three.length).toBe(5);
    const { container } = render(
      <InShell>
        <PageHeader title="Sammlung" actions={pair} />
      </InShell>,
    );
    expect(
      (container.querySelector("[data-app-bar-slot]") as HTMLElement).children[0]?.querySelectorAll(
        "span",
      ),
    ).toHaveLength(2);
  });

  it("US-QS-32 · SG-HEAD-05 an action keeps its element when a further action joins the row before it, so its focus stays", () => {
    const view = <button key="view">Ansicht</button>;
    const { rerender } = render(
      <InShell>
        <PageHeader title="Sammlung" actions={[view]} />
      </InShell>,
    );
    const opener = screen.getByRole("button", { name: "Ansicht" });
    opener.focus();
    rerender(
      <InShell>
        <PageHeader title="Sammlung" actions={[<button key="add">Neu</button>, view]} />
      </InShell>,
    );
    expect(screen.getByRole("button", { name: "Ansicht" })).toBe(opener);
    expect(document.activeElement).toBe(opener);
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["Neu", "Ansicht"]);
  });

  it("US-QS-32 · SG-HEAD-02 the claim is released when the header unmounts: the bar is empty again, with no brand", () => {
    const { rerender, container } = render(
      <InShell>
        <PageHeader title="Heute" />
      </InShell>,
    );
    expect(container.querySelector("[data-app-bar-slot] h1")).not.toBeNull();
    rerender(
      <InShell>
        <p>Keine Kopfzeile</p>
      </InShell>,
    );
    expect(container.querySelector("[data-app-bar-slot] h1")).toBeNull();
    expect(container.querySelector("[data-app-bar-slot]")?.children).toHaveLength(0);
    expect(container.querySelector("header")?.textContent).toBe("");
  });
});

describe("US-QS-32 the catalog stories of PageHeader render (TE-18, DS-64)", () => {
  const {
    Default,
    WithAction,
    WithoutBack,
    SectionHeading,
    WithSubject,
    InTopBar,
    BackWithParentTitle,
    BackWithLongParentTitle,
    InTopBarWithParentTitle,
  } = composeStories(stories);

  it("US-QS-32 every story renders its heading, and InTopBar puts the h1 into the bar", () => {
    for (const Story of [
      Default,
      WithAction,
      WithoutBack,
      SectionHeading,
      WithSubject,
      BackWithParentTitle,
      BackWithLongParentTitle,
    ]) {
      const { unmount } = render(<Story />);
      expect(screen.getAllByRole("heading").length).toBeGreaterThan(0);
      unmount();
    }
    render(<InTopBar />);
    const bar = document.querySelector("[data-app-bar-slot]") as HTMLElement;
    expect(within(bar).getByRole("heading", { level: 1, name: "Tauschbörse" })).toBeTruthy();
  });

  it("US-QS-32 · SG-HEAD-04 the stories of the back control show the parent title, the long one keeps its whole name, and the bar one is in the bar", () => {
    const { unmount } = render(<BackWithParentTitle />);
    expect(screen.getByRole("link", { name: "Zurück zur Sammlung" }).textContent).toBe("Sammlung");
    unmount();
    render(<BackWithLongParentTitle />);
    const long = screen.getByRole("link", { name: /^Zurück zu Eine sehr lange/ });
    expect(long.getAttribute("aria-label")).toBe(
      "Zurück zu Eine sehr lange Überschrift der übergeordneten Seite",
    );
    cleanup();
    render(<InTopBarWithParentTitle />);
    const bar = document.querySelector("[data-app-bar-slot]") as HTMLElement;
    expect(within(bar).getByRole("link", { name: "Zurück zur Sammlung" })).toBeTruthy();
  });
});

describe("US-QS-32 · SG-LIST-02 from lg the head of a page stays at the top of the window", () => {
  it("US-QS-32 · SG-LIST-02 the head of a page is sticky from lg, and a head inside a layer or a card is not", () => {
    const { rerender } = render(<PageHeader title="Heute" />);
    expect(
      screen.getByRole("heading", { level: 1 }).closest("[data-page-header]")?.className,
    ).toContain("lg:sticky");
    rerender(<PageHeader title="Heute" sticky={false} />);
    expect(
      screen.getByRole("heading", { level: 1 }).closest("[data-page-header]")?.className,
    ).not.toContain("lg:sticky");
    rerender(<LayerHeader />);
    expect(
      screen.getByRole("heading", { level: 1 }).closest("[data-page-header]")?.className,
    ).not.toContain("lg:sticky");
  });
});

/** A header inside a layer (a sheet, a dialog or a pane): the layer scrolls, so the head does not stick. */
function LayerHeader() {
  return (
    <LayerScope.Provider value>
      <PageHeader title="Heute" />
    </LayerScope.Provider>
  );
}

describe("US-QS-32 · SG-HEAD-04 a header that is the bar of a pane (issue 1910)", () => {
  const back = { label: "Zurück zur Sammlung", onBack: vi.fn() };

  it("US-QS-32 `bar` draws the row as a bar row: the chevron and the title on one row, the title Headline (17 px semibold)", () => {
    inRouter(<PageHeader heading="h2" sticky={false} bar title="Aloe vera" back={back} />);
    const title = screen.getByRole("heading", { level: 2, name: "Aloe vera" });
    const row = title.closest("[data-page-header]") as HTMLElement;
    expect(row.className).toContain("min-h-[44px]");
    expect(title.className).toContain("text-base");
    // The content row asks 230 px for a title beside a way back and wraps; the bar row does not.
    expect(title.className).not.toContain("basis-[230px]");
    expect(within(row).getByRole("button", { name: "Zurück zur Sammlung" })).toBeTruthy();
  });

  it("US-QS-32 `bar` never takes the top bar of the shell: the row stays where the header stands, whatever the width", () => {
    render(
      <InShell>
        <PageHeader heading="h2" sticky={false} bar title="Aloe vera" back={back} />
      </InShell>,
    );
    const title = screen.getByRole("heading", { level: 2, name: "Aloe vera" });
    expect(title.closest("[data-app-bar-slot]")).toBeNull();
    // No page claimed the bar: it stays empty, and shows no brand (SG-HEAD-02).
    expect(document.querySelector("[data-app-bar-slot]")?.children).toHaveLength(0);
  });

  it("US-QS-32 without `bar` the row is the content row, as before", () => {
    inRouter(<PageHeader heading="h2" sticky={false} title="Aloe vera" back={back} />);
    const title = screen.getByRole("heading", { level: 2, name: "Aloe vera" });
    expect(title.className).toContain("basis-[230px]");
  });
});

/** Where the router stands and how it got there; a probe button takes the step that system Back takes. */
function Where() {
  const location = useLocation();
  const how = useNavigationType();
  const navigate = useNavigate();
  return (
    <div>
      <p data-testid="where">{`${location.pathname} ${how}`}</p>
      <button type="button" onClick={() => navigate(-1)}>
        System Back
      </button>
    </div>
  );
}

/** The exchange page below "Freunde", opened at the last of `entries`. */
function exchangeAt(entries: ReadonlyArray<string | { pathname: string; state: unknown }>) {
  render(
    <MemoryRouter initialEntries={[...entries]} initialIndex={entries.length - 1}>
      <Where />
      <Routes>
        <Route
          path="/friends/exchange"
          element={
            <PageHeader title="Tauschbörse" back={{ label: "Zurück zu Freunde", to: "/friends" }} />
          }
        />
        <Route path="/friends" element={<p>Freunde-Liste</p>} />
        <Route path="/start" element={<p>Start</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

const where = () => screen.getByTestId("where").textContent;

describe("US-QS-32 · SG-NAV-05 the chevron of a page goes where system Back goes (issue 2011)", () => {
  beforeEach(() => window.history.replaceState(null, "", "/"));

  it("US-QS-32 SG-NAV-05 with a page of the app below, the chevron steps back and adds no entry", async () => {
    exchangeAt(["/start", "/friends", { pathname: "/friends/exchange", state: pushedState() }]);
    await userEvent.click(screen.getByRole("link", { name: "Zurück zu Freunde" }));
    expect(await screen.findByText("Freunde-Liste")).toBeTruthy();
    expect(where()).toBe("/friends POP");
    // One entry fewer, not one more: Back from the list goes below it, never into the page the chevron left.
    await userEvent.click(screen.getByRole("button", { name: "System Back" }));
    expect(await screen.findByText("Start")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Tauschbörse" })).toBeNull();
  });

  it("US-QS-32 SG-NAV-05 without a page of the app below (a link opened directly), the chevron replaces the entry with its parent", async () => {
    exchangeAt(["/friends/exchange"]);
    await userEvent.click(screen.getByRole("link", { name: "Zurück zu Freunde" }));
    expect(await screen.findByText("Freunde-Liste")).toBeTruthy();
    expect(where()).toBe("/friends REPLACE");
  });

  it("US-QS-32 SG-NAV-05 the chevron stays a link to its parent for a new tab, and a click with a modifier key is left to the browser", async () => {
    exchangeAt(["/start", "/friends", { pathname: "/friends/exchange", state: pushedState() }]);
    const back = screen.getByRole("link", { name: "Zurück zu Freunde" });
    expect(back.getAttribute("href")).toBe("/friends");
    const user = userEvent.setup();
    await user.keyboard("{Control>}");
    await user.click(back);
    await user.keyboard("{/Control}");
    expect(where()).toBe("/friends/exchange POP");
  });
});
