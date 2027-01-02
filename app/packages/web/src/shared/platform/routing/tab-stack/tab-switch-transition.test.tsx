// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useLayoutEffect } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NavItem } from "@/shared/patterns/navigation/nav-item";
import { ReselectLink } from "@/shared/patterns/navigation/navigation/reselect-link/reselect-link";
import { BESIDE_LIST, pushedState } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { RouteFocus } from "@/shared/platform/routing/route-focus/route-focus";
import { TransitionRouter } from "@/shared/platform/routing/route-transition/transition-router/transition-router";
import { ScrollMemory } from "@/shared/platform/routing/scroll-memory/scroll-memory";

// The transition logic loads lazily (DS-08). Loaded before the tests, no load is still running when a test ends and reaches
// the teardown of the file (issue 3099).
await import("@/shared/platform/routing/route-transition/view-transitions");

// SG-NAV-03, SG-MOTION-09/10 (issue 3425): a tap on a tab is one visible change, however many steps the history takes. The
// real history of the browser (jsdom) and the real router; only the browser's view transition is a stand-in, which runs its
// update a frame later, as a browser does, and records what the screen showed at that moment (the picture of the old page).

const TABS: NavItem[] = [
  { href: "/today", label: "Heute", icon: null },
  { href: "/collection", label: "Sammlung", icon: null, start: "/collection?view=plants" },
  { href: "/account", label: "Konto", icon: null },
];

/** The addresses the screen has shown, in the order of its commits. */
const shown: string[] = [];
/** The view transitions the router asked for: the marker of the root, the old page and how long the update took. */
const transitions: { marker: string | undefined; old: string; waited: number }[] = [];

const doc = document as unknown as { startViewTransition?: unknown };

function browserTransitions() {
  doc.startViewTransition = vi.fn((update: () => Promise<void>) => {
    const marker = document.documentElement.dataset.routeTransition;
    const done = new Promise<void>((resolve) => {
      setTimeout(() => {
        const old = screen.getByTestId("where").textContent ?? "";
        const at = performance.now();
        void update().then(() => {
          transitions.push({ marker, old, waited: performance.now() - at });
          resolve();
        });
      }, 16);
    });
    return { ready: Promise.resolve(), finished: done, updateCallbackDone: done };
  });
}

function Where() {
  const { pathname, search } = useLocation();
  useLayoutEffect(() => {
    shown.push(pathname + search);
  }, [pathname, search]);
  return <p data-testid="where">{pathname + search}</p>;
}

/**
 * The pages below a tab, opened as a pushed page is opened. "Pflanze daneben" is opened beside its list (the split view from
 * 1024 px: the mark `besideList` with `keepFocus`); "Pflanze mit Fokus" keeps its focus alone (a walked card, a changed filter).
 */
function Pages() {
  const navigate = useNavigate();
  const { state } = useLocation();
  return (
    <>
      <Link to="/collection/plant/p7" state={pushedState()}>
        Pflanze
      </Link>
      <Link to="/collection/plant/p7" state={pushedState({ keepFocus: true, [BESIDE_LIST]: true })}>
        Pflanze daneben
      </Link>
      <Link to="/collection/plant/p7" state={pushedState({ keepFocus: true })}>
        Pflanze mit Fokus
      </Link>
      <Link to="/account/achievements" state={pushedState()}>
        Erfolge
      </Link>
      <Link to="/today/tasks" state={pushedState()}>
        Aufgaben
      </Link>
      <button
        type="button"
        onClick={() => void navigate("/collection/plant/p8", { replace: true, state })}
      >
        Andere Pflanze am Platz
      </button>
      <button
        type="button"
        onClick={() => void navigate("/collection?view=species", { replace: true, state })}
      >
        Ansicht Arten
      </button>
    </>
  );
}

function app() {
  return render(
    <AnnouncerProvider>
      <TransitionRouter>
        <nav>
          {TABS.map((item) => (
            <ReselectLink key={item.href} item={item} className={() => ""}>
              {item.label}
            </ReselectLink>
          ))}
        </nav>
        <main id="inhalt" tabIndex={-1}>
          <RouteFocus titleOf={(p) => `Seite ${p} – PflanzenDéx`} />
          <ScrollMemory />
          <h1>Kopf</h1>
          <Pages />
          <Where />
        </main>
      </TransitionRouter>
    </AnnouncerProvider>,
  );
}

async function start(at: string) {
  window.history.replaceState(null, "", at);
  app();
  // The transition code loads lazily; give it a tick, as the first paint does in the app.
  await pause(30);
}

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const where = () => screen.getByTestId("where").textContent;
const link = (name: string) => screen.getByRole("link", { name });
const tap = (name: string) => userEvent.click(link(name));
const idx = () => (window.history.state as { idx: number }).idx;

async function reaches(address: string, at: number) {
  await waitFor(() => expect(where()).toBe(address));
  await waitFor(() => expect(idx()).toBe(at));
}

/** Opens a page and forgets what the screen did on the way there, so a test sees only what its tap does. */
async function open(...names: string[]) {
  for (const name of names) {
    await tap(name);
    await pause(60);
  }
  shown.length = 0;
  transitions.length = 0;
}

/** Waits past the longest wait of a transition, so a late one and a late render are seen too. */
const settled = () => pause(400);

// React renders as in the browser here, not in the queue of `act`: how long a transition waits for the new view is measured.
const react = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean | undefined };
let actEnvironment: boolean | undefined;

beforeEach(() => {
  actEnvironment = react.IS_REACT_ACT_ENVIRONMENT;
  react.IS_REACT_ACT_ENVIRONMENT = false;
  window.matchMedia = (() => ({ matches: false })) as unknown as typeof window.matchMedia;
  browserTransitions();
});

afterEach(() => {
  cleanup();
  react.IS_REACT_ACT_ENVIRONMENT = actEnvironment;
  delete doc.startViewTransition;
  delete document.documentElement.dataset.routeTransition;
  window.history.replaceState(null, "", "/");
  shown.length = 0;
  transitions.length = 0;
});

/** One transition, a pop, from the old page to `to`, at once; no other step was on screen. */
function oneSlideBack(old: string, to: string) {
  expect(shown).toEqual([to]);
  expect(transitions.map((t) => [t.marker, t.old])).toEqual([["pop", old]]);
  // Far below the 300 ms a transition waits for a view that never comes.
  expect(transitions[0]?.waited).toBeLessThan(150);
}

describe("US-QS-14 · SG-NAV-03 · SG-MOTION-10 a tap on the selected tab from a pushed page is one slide back", () => {
  it("US-QS-14 Konto: from a page below it, with Heute at the bottom, the start page comes with one pop and nothing between", async () => {
    await start("/today");
    await open("Konto", "Erfolge");
    await tap("Konto");
    await settled();
    oneSlideBack("/account/achievements", "/account");
    await reaches("/account", 1);
    expect(document.activeElement).toBe(link("Konto"));
  });

  it("US-QS-14 Sammlung: from the page of a plant the list comes with one pop, and Back goes to Heute", async () => {
    await start("/today");
    await open("Sammlung", "Pflanze");
    await tap("Sammlung");
    await settled();
    oneSlideBack("/collection/plant/p7", "/collection?view=plants");
    await reaches("/collection?view=plants", 1);
    expect(document.activeElement).toBe(link("Sammlung"));
    shown.length = 0;
    transitions.length = 0;
    window.history.back();
    await settled();
    await reaches("/today", 0);
    expect(shown).toEqual(["/today"]);
  });

  it("US-QS-14 Heute: from a page below it the same one pop, and the focus stays on the tab", async () => {
    await start("/today");
    await open("Aufgaben");
    await tap("Heute");
    await settled();
    oneSlideBack("/today/tasks", "/today");
    await reaches("/today", 0);
    expect(document.activeElement).toBe(link("Heute"));
  });

  it("US-QS-14 a direct link to the page of a plant: no walk, the same one pop to the list", async () => {
    await start("/collection/plant/p7");
    await open();
    await tap("Sammlung");
    await settled();
    oneSlideBack("/collection/plant/p7", "/collection?view=plants");
    await reaches("/collection?view=plants", 1);
  });

  it("US-QS-14 a page that took the place of the entry above Heute: the replace is one pop too", async () => {
    await start("/today");
    await open("Sammlung");
    await userEvent.click(screen.getByRole("button", { name: "Andere Pflanze am Platz" }));
    await open();
    await tap("Sammlung");
    await settled();
    oneSlideBack("/collection/plant/p8", "/collection?view=plants");
    await reaches("/collection?view=plants", 1);
  });

  it("US-QS-14 no walk answers in time: the tab is pushed as a plain link, with the same one pop", async () => {
    await start("/today");
    await open("Sammlung", "Pflanze");
    const go = vi.spyOn(window.history, "go").mockImplementation(() => undefined);
    try {
      await tap("Sammlung");
      await pause(1100);
      oneSlideBack("/collection/plant/p7", "/collection?view=plants");
    } finally {
      go.mockRestore();
    }
  });

  it("US-QS-14 a page opened beside its list cuts, as its Back does", async () => {
    await start("/today");
    await open("Sammlung", "Pflanze daneben");
    await tap("Sammlung");
    await settled();
    expect(transitions).toEqual([]);
    expect(shown).toEqual(["/collection?view=plants"]);
  });

  it("US-QS-14 from a page that kept its focus alone (a walked card, a changed filter) the tap on the selected tab is one slide back", async () => {
    await start("/today");
    await open("Sammlung", "Pflanze mit Fokus");
    await tap("Sammlung");
    await settled();
    oneSlideBack("/collection/plant/p7", "/collection?view=plants");
    await reaches("/collection?view=plants", 1);
    expect(document.activeElement).toBe(link("Sammlung"));
  });

  it("US-QS-14 from another mode of the start page the tap changes the mode with a cut", async () => {
    await start("/today");
    await open("Sammlung");
    await userEvent.click(screen.getByRole("button", { name: "Ansicht Arten" }));
    await open();
    await tap("Sammlung");
    await settled();
    expect(transitions).toEqual([]);
    expect(shown).toEqual(["/collection?view=plants"]);
  });

  it("US-QS-33 · SG-MOTION-02 with reduced motion no transition starts and the start page shows once", async () => {
    window.matchMedia = (() => ({ matches: true })) as unknown as typeof window.matchMedia;
    await start("/today");
    await open("Sammlung", "Pflanze");
    await tap("Sammlung");
    await settled();
    expect(transitions).toEqual([]);
    expect(shown).toEqual(["/collection?view=plants"]);
  });

  it("US-QS-14 a tap before the transition code has loaded shows the start page once", async () => {
    window.history.replaceState(null, "", "/collection/plant/p7");
    app();
    shown.length = 0;
    fireEvent.click(link("Sammlung"));
    await settled();
    expect(transitions).toEqual([]);
    expect(shown).toEqual(["/collection?view=plants"]);
  });
});

describe("US-QS-14 · SG-MOTION-09 a switch to another tab from a pushed page cuts", () => {
  it("US-QS-14 from the page of a plant to Konto: no transition and no Heute between", async () => {
    await start("/today");
    await open("Sammlung", "Pflanze");
    await tap("Konto");
    await settled();
    expect(transitions).toEqual([]);
    expect(shown).toEqual(["/account"]);
    await reaches("/account", 1);
  });

  it("US-QS-14 from the page of a plant to Heute, where the walk back is the last step: no slide", async () => {
    await start("/today");
    await open("Sammlung", "Pflanze");
    await tap("Heute");
    await settled();
    expect(transitions).toEqual([]);
    expect(shown).toEqual(["/today"]);
    await reaches("/today", 0);
  });

  it("US-QS-14 to a tab that brings its page back: one cut to that page, none of the steps on the way", async () => {
    await start("/today");
    await open("Sammlung", "Pflanze", "Konto", "Erfolge");
    await tap("Sammlung");
    await settled();
    expect(transitions).toEqual([]);
    expect(shown).toEqual(["/collection/plant/p7"]);
    await reaches("/collection/plant/p7", 2);
  });
});
