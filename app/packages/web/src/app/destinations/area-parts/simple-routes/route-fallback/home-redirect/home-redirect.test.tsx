// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { Link, Route, Routes, useLocation, useNavigate } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import {
  RESTORE_WITHIN_MS,
  rememberPlace,
} from "@/shared/platform/routing/place-memory/place-store";
import { TransitionRouter } from "@/shared/platform/routing/route-transition/transition-router/transition-router";
import { forgetFriendCode, keepFriendLink } from "@/shared/platform/browser/friend-link";
import { HomeRedirect } from "./home-redirect";

// The real history of the browser (jsdom) and the real router: a cold start is the first entry of the page load at "/".

const HOUR = 60 * 60 * 1000;

function Where() {
  const { pathname, search } = useLocation();
  return <p data-testid="where">{pathname + search}</p>;
}

/** A tab chosen while the skeleton shows: the layout effect runs after the first commit and before the redirect. */
function ChosenEarly({ to }: { to: string }) {
  const navigate = useNavigate();
  const chosen = useRef(false);
  useLayoutEffect(() => {
    if (chosen.current) return;
    chosen.current = true;
    void navigate(to);
  }, [navigate, to]);
  return null;
}

function start(address = "/", account = "a1", early: ReactNode = null) {
  window.history.replaceState(null, "", address);
  return render(
    <TransitionRouter>
      <Link to="/">Zum Start</Link>
      <Link to="/discover">Entdecken</Link>
      <Routes>
        <Route path="/" element={<HomeRedirect accountId={account} />} />
        <Route path="*" element={null} />
      </Routes>
      <Where />
      {early}
    </TransitionRouter>,
  );
}

const where = () => screen.getByTestId("where").textContent;
const idx = () => (window.history.state as { idx: number }).idx;
async function reaches(address: string, at: number) {
  await waitFor(() => expect(where()).toBe(address));
  expect(idx()).toBe(at);
}
const back = () => window.history.back();

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.history.replaceState(null, "", "/");
});

describe("US-QS-32 · SG-SYS-02 a cold start restores the tab and the page the keeper left", () => {
  it("US-QS-32 within 8 h a page of a tab is restored, with the start page of its tab and Heute below it", async () => {
    rememberPlace("a1", "/collection/plant/p7", Date.now() - 2 * HOUR);
    start();
    await reaches("/collection/plant/p7", 2);
    back();
    await reaches("/collection?view=plants", 1);
    back();
    // Heute is the first entry: one more Back leaves the app.
    await reaches("/today", 0);
  });

  it("US-QS-32 within 8 h the start page of a tab is restored with its mode, one step above Heute", async () => {
    rememberPlace("a1", "/discover?view=suggestions", Date.now() - HOUR);
    start();
    await reaches("/discover?view=suggestions", 1);
    back();
    await reaches("/today", 0);
  });

  it("US-QS-32 a stored page with a search restores the same page with an empty search", async () => {
    rememberPlace("a1", "/discover?view=catalog&q=rosa", Date.now() - HOUR);
    start();
    await reaches("/discover?view=catalog", 1);
  });

  it("US-QS-32 a place just under 8 h old is still restored", async () => {
    rememberPlace("a1", "/friends", Date.now() - RESTORE_WITHIN_MS + 5000);
    start();
    await reaches("/friends", 1);
  });

  it("US-QS-32 after more than 8 h the app opens Heute as the first entry", async () => {
    rememberPlace("a1", "/collection/plant/p7", Date.now() - RESTORE_WITHIN_MS - 5000);
    start();
    await reaches("/today", 0);
  });

  it("US-QS-32 at a first start, with nothing stored, the app opens Heute as the first entry", async () => {
    start();
    await reaches("/today", 0);
  });

  it("US-QS-32 when the stored page is gone (no route knows it) the app opens Heute and forgets the place", async () => {
    rememberPlace("a1", "/collection/page-that-was-removed", Date.now() - HOUR);
    start();
    await reaches("/today", 0);
    expect(window.localStorage.getItem("pflanzendex.last-place")).toBeNull();
  });

  it("US-QS-32 the place of another account is not restored", async () => {
    rememberPlace("a2", "/friends", Date.now() - HOUR);
    start("/", "a1");
    await reaches("/today", 0);
  });

  it("US-QS-32 a stored sheet is not reopened: the start shows the page, never a dialog", async () => {
    rememberPlace("a1", "/collection/plant/p7?sheet=care", Date.now() - HOUR);
    start();
    await reaches("/collection/plant/p7", 2);
  });

  it("US-QS-32 a deep link the keeper opened wins over the stored place", async () => {
    rememberPlace("a1", "/friends", Date.now() - HOUR);
    start("/discover/species/abc");
    // The root route is not shown: the link stays where it is, at the first entry.
    expect(where()).toBe("/discover/species/abc");
    expect(idx()).toBe(0);
  });

  it("US-QS-32 the root address reached later in the session is no start: it opens Heute and ignores the place", async () => {
    start("/discover");
    await reaches("/discover", 0);
    rememberPlace("a1", "/friends", Date.now() - HOUR);
    await userEvent.click(screen.getByRole("link", { name: "Zum Start" }));
    await waitFor(() => expect(where()).toBe("/today"));
  });

  it("US-QS-32 a tab chosen before the redirect ran wins over Heute and over the stored place (issue 2324)", async () => {
    rememberPlace("a1", "/friends", Date.now() - HOUR);
    start("/", "a1", <ChosenEarly to="/discover" />);
    await waitFor(() => expect(where()).toBe("/discover"));
    expect(window.location.pathname).toBe("/discover");
  });

  it("US-SOZ-01 IL-7 · US-QS-32 a kept invitation link wins over the place and Freunde lies one step above Heute", async () => {
    window.history.replaceState(null, "", "/#friend-code=ABCDEFGHJKMNPQRSTVWXYZ01");
    keepFriendLink();
    try {
      rememberPlace("a1", "/collection/plant/p7", Date.now() - HOUR);
      start("/");
      await reaches("/friends", 1);
      back();
      await reaches("/today", 0);
    } finally {
      forgetFriendCode();
    }
  });
});
