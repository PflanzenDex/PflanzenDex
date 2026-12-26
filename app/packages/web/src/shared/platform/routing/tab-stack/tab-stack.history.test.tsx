// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Link, useLocation } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import type { NavItem } from "@/shared/patterns/navigation/nav-item";
import { ReselectLink } from "@/shared/patterns/navigation/navigation/reselect-link/reselect-link";
import { pushedState } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { TransitionRouter } from "@/shared/platform/routing/route-transition/transition-router/transition-router";

// The transition logic loads lazily (DS-08). Loaded before the tests, no load is still running when a test ends and reaches
// the teardown of the file (issue 3099).
await import("@/shared/platform/routing/route-transition/view-transitions");

// The real history of the browser (jsdom) and the real router: a Back is `history.back()`, and a start of the app is the
// first entry of the page load, `idx` 0. Nothing is mocked that the stack depends on.

const TABS: NavItem[] = [
  { href: "/today", label: "Heute", icon: null },
  { href: "/collection", label: "Sammlung", icon: null, start: "/collection?view=plants" },
  { href: "/discover", label: "Entdecken", icon: null },
];

function Bar() {
  return (
    <nav>
      {TABS.map((item) => (
        <ReselectLink key={item.href} item={item} className={() => ""}>
          {item.label}
        </ReselectLink>
      ))}
    </nav>
  );
}

function Where() {
  const { pathname, search } = useLocation();
  return <p data-testid="where">{pathname + search}</p>;
}

function start(at: string) {
  window.history.replaceState(null, "", at);
  return render(
    <TransitionRouter>
      <Bar />
      <Link to="/collection/plant/p7" state={pushedState()}>
        Pflanze
      </Link>
      <Where />
    </TransitionRouter>,
  );
}

const idx = () => (window.history.state as { idx: number }).idx;
const where = () => screen.getByTestId("where").textContent;
const tap = (name: string) => userEvent.click(screen.getByRole("link", { name }));
const back = () => window.history.back();
async function reaches(address: string, at: number) {
  await waitFor(() => expect(where()).toBe(address));
  expect(idx()).toBe(at);
}

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
});

describe("US-QS-32 · SG-NAV-05 Back at the start page of a tab goes to Heute, Back at Heute leaves the app", () => {
  it("US-QS-32 a tab chosen from Heute is one step above it: Back goes to Heute, which is the first entry", async () => {
    start("/today");
    await tap("Sammlung");
    await reaches("/collection", 1);
    back();
    await reaches("/today", 0);
  });

  it("US-QS-32 a tab chosen from another tab replaces its entry: one Back goes to Heute, and Heute has no entry below it", async () => {
    start("/today");
    await tap("Sammlung");
    await tap("Entdecken");
    await reaches("/discover", 1);
    back();
    // Heute is the first entry of the app: another Back leaves the app, there is no further entry of its own.
    await reaches("/today", 0);
  });

  it("US-QS-32 Heute chosen from a tab goes one step back, so the history does not grow", async () => {
    start("/today");
    await tap("Sammlung");
    await tap("Heute");
    await reaches("/today", 0);
    await tap("Entdecken");
    await tap("Heute");
    await reaches("/today", 0);
  });

  it("US-QS-32 a tab chosen from a pushed page rebuilds the stack: the tab lies one step above Heute", async () => {
    start("/today");
    await tap("Sammlung");
    await tap("Pflanze");
    await reaches("/collection/plant/p7", 2);
    await tap("Entdecken");
    await reaches("/discover", 1);
    back();
    await reaches("/today", 0);
  });

  it("US-QS-32 Heute chosen from a pushed page leaves Heute as the first entry", async () => {
    start("/today");
    await tap("Sammlung");
    await tap("Pflanze");
    await tap("Heute");
    await reaches("/today", 0);
  });

  it("US-QS-32 a second tap on the current tab from a pushed page goes to its start and Back still goes to Heute", async () => {
    start("/today");
    await tap("Sammlung");
    await tap("Pflanze");
    await tap("Sammlung");
    await reaches("/collection?view=plants", 1);
    back();
    await reaches("/today", 0);
  });

  it("US-QS-32 a direct link at the first entry gets Heute below the tab that is chosen next", async () => {
    start("/discover");
    await tap("Sammlung");
    await reaches("/collection", 1);
    back();
    await reaches("/today", 0);
  });
});
