// @vitest-environment jsdom
// Issue 3249 (US-QS-32, SG-NAV-05; the sign-in count of US-ACC-01, issue 3243): a brought-back chain keeps the steps back.
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Link, useLocation } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import { stepsBack } from "@/account/api/sign-in-history";
import { AccountIdProvider } from "@/shared/data/client/account-id/account-id";
import type { NavItem } from "@/shared/patterns/navigation/nav-item";
import { ReselectLink } from "@/shared/patterns/navigation/navigation/reselect-link/reselect-link";
import { pushedState } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { TransitionRouter } from "@/shared/platform/routing/route-transition/transition-router/transition-router";
import { ScrollMemory } from "@/shared/platform/routing/scroll-memory/scroll-memory";

await import("@/shared/platform/routing/route-transition/view-transitions");

// Its own file: jsdom keeps one history for every test of a file, and the sign-in count stops at 50 entries.

const TABS: NavItem[] = [
  { href: "/today", label: "Heute", icon: null },
  { href: "/collection", label: "Sammlung", icon: null, start: "/collection?view=plants" },
];

const PLANT = "/collection/plant/p7";
const VERLAUF = `${PLANT}?page=verlauf`;

/** The page at the address, shown as text: the test reads where it is from `where`. */
function Here() {
  const { pathname, search } = useLocation();
  return <p data-testid="where">{pathname + search}</p>;
}

function Shell() {
  return (
    <AnnouncerProvider>
      <AccountIdProvider account="a">
        <nav>
          {TABS.map((item) => (
            <ReselectLink key={item.href} item={item} className={() => ""}>
              {item.label}
            </ReselectLink>
          ))}
        </nav>
        <main id="inhalt">
          <ScrollMemory />
          <Link to={PLANT} state={pushedState()}>
            Pflanze
          </Link>
          <Link to={VERLAUF} state={pushedState()}>
            Verlauf
          </Link>
          <Here />
        </main>
      </AccountIdProvider>
    </AnnouncerProvider>
  );
}

function start(at: string) {
  window.history.replaceState(null, "", at);
  return render(
    <TransitionRouter>
      <Shell />
    </TransitionRouter>,
  );
}

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
});

const idx = () => (window.history.state as { idx: number }).idx;
const where = () => screen.getByTestId("where").textContent;
const tap = (name: string) => userEvent.click(screen.getByRole("link", { name }));
async function reaches(address: string, at: number) {
  await waitFor(() => expect(where()).toBe(address));
  expect(idx()).toBe(at);
}

describe("US-QS-32 · US-ACC-01 issue 3249 the steps back of a sign-in count the pages a tab brought back", () => {
  it("US-QS-32 · US-ACC-01 a sign-in that starts on a brought-back page returns one step back to that page", async () => {
    start("/today");
    await tap("Sammlung");
    await tap("Pflanze");
    await tap("Verlauf");
    await reaches(VERLAUF, 3);
    await tap("Heute");
    await reaches("/today", 0);
    await tap("Sammlung");
    await reaches(VERLAUF, 3);

    // The push of startSignIn (sign-in-history.ts): one entry under the app's address, and its count is the length after it.
    window.history.pushState(window.history.state, "", window.location.href);
    const entry = window.history.length;
    expect(stepsBack(entry, window.history.length)).toBe(1);

    // processReturn goes back the counted steps: the entry it lands on is the page the sign-in began on.
    window.history.back();
    await reaches(VERLAUF, 3);
  });
});
