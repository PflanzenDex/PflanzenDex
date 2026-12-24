// @vitest-environment jsdom
// Issue 3216 (US-QS-32, SG-NAV-02): a tab that is chosen again shows the address it showed, with its mode and filter, at its
// scroll position. jsdom has no layout: the offset of the page is a plain value here, and the test moves it like a scroll would.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Link, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { NavItem } from "@/shared/patterns/navigation/nav-item";
import { ReselectLink } from "@/shared/patterns/navigation/navigation/reselect-link/reselect-link";
import { pushedState } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { TransitionRouter } from "@/shared/platform/routing/route-transition/transition-router/transition-router";
import { RouteFocus } from "../route-focus/route-focus";
import { ScrollMemory } from "../scroll-memory/scroll-memory";

await import("@/shared/platform/routing/route-transition/view-transitions");

const TABS: NavItem[] = [
  { href: "/today", label: "Heute", icon: null },
  { href: "/collection", label: "Sammlung", icon: null, start: "/collection?view=plants" },
];

function Where() {
  const { pathname, search } = useLocation();
  return <p data-testid="where">{pathname + search}</p>;
}

/** A step inside a page that keeps the history state, as the view switches of the app do. */
function SameStep() {
  const { state } = useLocation();
  return (
    <Link to="/collection?view=plants" replace state={state}>
      Umschalten
    </Link>
  );
}

function start(at: string) {
  window.history.replaceState(null, "", at);
  return render(
    <TransitionRouter>
      <nav>
        {TABS.map((item) => (
          <ReselectLink key={item.href} item={item} className={() => ""}>
            {item.label}
          </ReselectLink>
        ))}
      </nav>
      <main id="inhalt">
        <RouteFocus titleOf={() => "PflanzenDex"} />
        <ScrollMemory />
        <h1>Seite</h1>
        <SameStep />
        <Link to="/collection?view=species&filter=easy" replace>
          Filtern
        </Link>
        <Link to="/collection?view=species&filter=easy&sheet=filters">Blatt</Link>
        <Link to="/collection/plant/p7" state={pushedState()}>
          Pflanze
        </Link>
        <Where />
      </main>
    </TransitionRouter>,
  );
}

let offset = 0;

beforeEach(() => {
  offset = 0;
  Object.defineProperty(window, "scrollY", { configurable: true, get: () => offset });
  window.scrollTo = ((options?: ScrollToOptions | number) => {
    offset = typeof options === "object" ? (options.top ?? 0) : (options ?? 0);
  }) as typeof window.scrollTo;
});

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
});

/** The person scrolls the page to `top`. */
function scrollPage(top: number) {
  offset = top;
  fireEvent.scroll(document);
}

const where = () => screen.getByTestId("where").textContent;
const tap = (name: string) => userEvent.click(screen.getByRole("link", { name }));
const shows = (address: string) => waitFor(() => expect(where()).toBe(address));

describe("US-QS-32 · SG-NAV-02 issue 3216 a tab keeps its state", () => {
  it("US-QS-32 a tab chosen again shows its mode and filter at its scroll position, and the focus stays on the tab", async () => {
    start("/today");
    await tap("Sammlung");
    await shows("/collection");
    await tap("Filtern");
    await shows("/collection?view=species&filter=easy");
    scrollPage(320);
    await tap("Heute");
    await shows("/today");
    scrollPage(0);
    await tap("Sammlung");
    await shows("/collection?view=species&filter=easy");
    await waitFor(() => expect(window.scrollY).toBe(320));
    expect(document.activeElement).toBe(screen.getByRole("link", { name: "Sammlung" }));
  });

  it("US-QS-32 the other direction: Heute keeps its scroll position too", async () => {
    start("/today");
    scrollPage(150);
    await tap("Sammlung");
    await shows("/collection");
    // A tab shown for the first time starts as before: the focus goes to its heading.
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("heading")));
    scrollPage(0);
    await tap("Heute");
    await shows("/today");
    await waitFor(() => expect(window.scrollY).toBe(150));
  });

  it("US-QS-32 a page pushed above the tab opens again, and the start page below it keeps its place", async () => {
    start("/today");
    await tap("Sammlung");
    await shows("/collection");
    scrollPage(200);
    await tap("Pflanze");
    await shows("/collection/plant/p7");
    scrollPage(40);
    await tap("Heute");
    await shows("/today");
    scrollPage(0);
    await tap("Sammlung");
    await shows("/collection/plant/p7");
    await waitFor(() => expect(window.scrollY).toBe(40));
    window.history.back();
    await shows("/collection");
    await waitFor(() => expect(window.scrollY).toBe(200));
  });

  it("US-QS-32 an open sheet is no part of the state of a tab", async () => {
    start("/today");
    await tap("Sammlung");
    await tap("Blatt");
    await shows("/collection?view=species&filter=easy&sheet=filters");
    await tap("Heute");
    await shows("/today");
    await tap("Sammlung");
    await shows("/collection?view=species&filter=easy");
  });

  it("US-QS-32 a later step on the same page resumes nothing, although it keeps the state of the tab switch", async () => {
    start("/today");
    await tap("Sammlung");
    await shows("/collection");
    scrollPage(320);
    await tap("Heute");
    await shows("/today");
    scrollPage(0);
    await tap("Sammlung");
    await waitFor(() => expect(window.scrollY).toBe(320));
    fireEvent.click(screen.getByRole("link", { name: "Umschalten" }));
    offset = 10; // the new view places itself before the next frame
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    expect(where()).toBe("/collection?view=plants");
    expect(window.scrollY).toBe(10);
  });

  it("US-QS-32 a later view change on the same page moves the focus again, although it keeps the state of the tab switch", async () => {
    start("/today");
    await tap("Sammlung");
    await tap("Filtern");
    await shows("/collection?view=species&filter=easy");
    scrollPage(320);
    await tap("Heute");
    await shows("/today");
    await tap("Sammlung");
    await shows("/collection?view=species&filter=easy");
    expect(document.activeElement).toBe(screen.getByRole("link", { name: "Sammlung" }));
    await tap("Umschalten");
    await shows("/collection?view=plants");
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("heading")));
  });

  it("US-QS-32 · SG-NAV-03 the tab that is open already still goes to its start page and then to the top", async () => {
    start("/today");
    await tap("Sammlung");
    await tap("Filtern");
    scrollPage(320);
    await tap("Sammlung");
    await shows("/collection?view=plants");
    scrollPage(120);
    await tap("Sammlung");
    await waitFor(() => expect(window.scrollY).toBe(0));
  });
});
