// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Link, useLocation } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import { TransitionRouter } from "@/shared/platform/routing/route-transition/transition-router/transition-router";
import { HomeLink } from "./home-link";

// The transition logic loads lazily (DS-08). Loaded before the tests, no load is still running when a test ends and reaches
// the teardown of the file (issue 3099).
await import("@/shared/platform/routing/route-transition/view-transitions");

function Where() {
  const { pathname } = useLocation();
  return <p data-testid="where">{pathname}</p>;
}

const idx = () => (window.history.state as { idx: number }).idx;

/**
 * Listens for a click at the window, after the page's handlers ran: it records whether one of them prevented the default,
 * then prevents the default itself, because jsdom cannot load another page (it prints "navigation to another Document").
 */
function watchLinkClick() {
  const seen: { prevented?: boolean } = {};
  const stop = (event: MouseEvent) => {
    seen.prevented = event.defaultPrevented;
    event.preventDefault();
  };
  window.addEventListener("click", stop);
  return { seen, release: () => window.removeEventListener("click", stop) };
}

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
});

describe("US-QS-32 · SG-NAV-05 the brand link leads to Heute as the first entry", () => {
  it("US-QS-32 from a tab the brand link goes back to Heute, so Heute has nothing of the app below it", async () => {
    window.history.replaceState(null, "", "/today");
    render(
      <TransitionRouter>
        <HomeLink aria-label="Zu Heute">Marke</HomeLink>
        <Link to="/collection" state={{ aboveHome: true }}>
          Sammlung
        </Link>
        <Where />
      </TransitionRouter>,
    );
    await userEvent.click(screen.getByRole("link", { name: "Sammlung" }));
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe("/collection"));
    expect(idx()).toBe(1);
    await userEvent.click(screen.getByRole("link", { name: "Zu Heute" }));
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe("/today"));
    expect(idx()).toBe(0);
  });

  it("US-QS-32 a click with a modifier is left to the link (a new tab)", async () => {
    window.history.replaceState(null, "", "/collection");
    render(
      <TransitionRouter>
        <HomeLink aria-label="Zu Heute">Marke</HomeLink>
        <Where />
      </TransitionRouter>,
    );
    const user = userEvent.setup();
    await user.keyboard("{Control>}");
    const watch = watchLinkClick();
    try {
      await user.click(screen.getByRole("link", { name: "Zu Heute" }));
    } finally {
      watch.release();
    }
    await user.keyboard("{/Control}");
    expect(watch.seen.prevented).toBe(false);
    expect(screen.getByTestId("where").textContent).toBe("/collection");
    expect(screen.getByRole("link", { name: "Zu Heute" }).getAttribute("href")).toBe("/today");
  });
});
