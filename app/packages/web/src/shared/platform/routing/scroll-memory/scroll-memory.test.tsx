// @vitest-environment jsdom
// Issue 1655 (US-QS-14, NFR-13): Back returns to the place the person had scrolled to. The page is the window (SG-LIST-02),
// and a marked region in it (a side pane, a table) keeps its own place. jsdom has no layout: the offsets are plain values
// here, and the test moves them like a scroll would.
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import { ScrollMemory } from "./scroll-memory";

afterEach(cleanup);

function Back() {
  const navigate = useNavigate();
  return (
    <button type="button" onClick={() => void navigate(-1)}>
      Zurück
    </button>
  );
}

function Shell() {
  return (
    <main id="inhalt">
      <ScrollMemory />
      <Routes>
        <Route path="/today" element={<Link to="/account">Konto</Link>} />
        <Route path="/account" element={<Back />} />
      </Routes>
    </main>
  );
}

/** A view that replaces its own entry (a navigation with `replace`), then goes on to the account and Back. */
function ReplaceShell() {
  const navigate = useNavigate();
  return (
    <main id="inhalt">
      <ScrollMemory />
      <Routes>
        <Route
          path="/today"
          element={
            <>
              <button type="button" onClick={() => void navigate("/replaced", { replace: true })}>
                Ersetzen
              </button>
              <Link to="/account">Konto</Link>
            </>
          }
        />
        <Route
          path="/replaced"
          element={
            <>
              <p>Ersetzt</p>
              <Link to="/account">Konto</Link>
            </>
          }
        />
        <Route path="/account" element={<Back />} />
      </Routes>
    </main>
  );
}

/**
 * Gives the window (the page, the one scroll view of a page, SG-LIST-02) a scroll offset that keeps what is set, as a browser
 * does for a tall enough page. The scroll event of a page is fired at the document.
 */
function scrollable() {
  let top = 0;
  Object.defineProperty(window, "scrollY", { configurable: true, get: () => top });
  window.scrollTo = ((options?: ScrollToOptions | number) => {
    top = typeof options === "object" ? (options.top ?? 0) : (options ?? 0);
  }) as typeof window.scrollTo;
  return (value: number) => {
    top = value;
    fireEvent.scroll(document);
  };
}

/** Gives a box that scrolls in a page (a marked region, DS-61) a scroll offset that keeps what is set, as a browser does. */
function scrollBox(box: HTMLElement) {
  let top = 0;
  Object.defineProperty(box, "scrollTop", {
    configurable: true,
    get: () => top,
    set: (value: number) => void (top = value),
  });
  return (value: number) => {
    top = value;
    fireEvent.scroll(box);
  };
}

describe("US-QS-14 Back restores the scroll position of a view (issue 1655)", () => {
  it("US-QS-14 a view scrolled to 320 px is at 320 px again after another destination and Back", async () => {
    render(
      <MemoryRouter initialEntries={["/today"]}>
        <Shell />
      </MemoryRouter>,
    );
    const scrollTo = scrollable();
    scrollTo(320);
    act(() => screen.getByRole("link", { name: "Konto" }).click());
    scrollTo(0);
    act(() => screen.getByRole("button", { name: "Zurück" }).click());
    await screen.findByRole("link", { name: "Konto" });
    await waitFor(() => expect(window.scrollY).toBe(320));
  });

  it("US-QS-32 · SG-NAV-02 a scroll while the address already names the next entry is no place of the view: Back still restores 320 px", async () => {
    render(
      <MemoryRouter initialEntries={["/today"]}>
        <Shell />
      </MemoryRouter>,
    );
    const scrollTo = scrollable();
    scrollTo(320);
    // A navigation in flight: the address names the next entry before the view shows it; the scroll it causes (a focus, a clamp)
    // must not overwrite the place of the view that is left.
    window.history.replaceState({ key: "next-entry" }, "");
    try {
      scrollTo(0);
      act(() => screen.getByRole("link", { name: "Konto" }).click());
      scrollTo(0);
      act(() => screen.getByRole("button", { name: "Zurück" }).click());
      await screen.findByRole("link", { name: "Konto" });
      await waitFor(() => expect(window.scrollY).toBe(320));
    } finally {
      window.history.replaceState(null, "");
    }
  });

  it("US-QS-32 · SG-NAV-02 a navigation that never completes does not stop the record: after the hold the place is kept again", async () => {
    render(
      <MemoryRouter initialEntries={["/today"]}>
        <Shell />
      </MemoryRouter>,
    );
    const scrollTo = scrollable();
    window.history.replaceState({ key: "blocked-entry" }, "");
    try {
      scrollTo(0);
      await new Promise((resolve) => setTimeout(resolve, 450));
      scrollTo(150);
      act(() => screen.getByRole("link", { name: "Konto" }).click());
      scrollTo(0);
      act(() => screen.getByRole("button", { name: "Zurück" }).click());
      await screen.findByRole("link", { name: "Konto" });
      await waitFor(() => expect(window.scrollY).toBe(150));
    } finally {
      window.history.replaceState(null, "");
    }
  });

  it("US-QS-32 · SG-NAV-02 a replace keeps the place of the replaced entry, and Back returns to it", async () => {
    render(
      <MemoryRouter initialEntries={["/today"]}>
        <ReplaceShell />
      </MemoryRouter>,
    );
    const scrollTo = scrollable();
    scrollTo(320);
    act(() => screen.getByRole("button", { name: "Ersetzen" }).click());
    await screen.findByText("Ersetzt");
    await new Promise((resolve) => setTimeout(resolve, 450));
    scrollTo(180);
    act(() => screen.getByRole("link", { name: "Konto" }).click());
    scrollTo(0);
    act(() => screen.getByRole("button", { name: "Zurück" }).click());
    await screen.findByText("Ersetzt");
    await waitFor(() => expect(window.scrollY).toBe(180));
  });

  it("US-QS-14 a new visit of a view (not Back) starts at the top", async () => {
    render(
      <MemoryRouter initialEntries={["/today"]}>
        <Shell />
      </MemoryRouter>,
    );
    const scrollTo = scrollable();
    scrollTo(320);
    act(() => screen.getByRole("link", { name: "Konto" }).click());
    scrollTo(0);
    await screen.findByRole("button", { name: "Zurück" });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(window.scrollY).toBe(0);
  });

  it("US-QS-15 · SG-NAV-02 a list scrolled in its own box is at its place again after Back, and the address holds no position", async () => {
    function Where() {
      return <span data-testid="address">{useLocation().search}</span>;
    }
    render(
      <MemoryRouter initialEntries={["/collection"]}>
        <main id="inhalt">
          <ScrollMemory />
          <Routes>
            <Route
              path="/collection"
              element={
                <>
                  <ul aria-label="Pflanzen" data-scroll-region="">
                    <li>Pflanze 1</li>
                  </ul>
                  <Link to="/account">Konto</Link>
                </>
              }
            />
            <Route path="/account" element={<Back />} />
          </Routes>
        </main>
        <Where />
      </MemoryRouter>,
    );
    const box = screen.getByRole("list", { name: "Pflanzen" });
    const scrollTo = scrollBox(box);
    scrollTo(180);
    act(() => screen.getByRole("link", { name: "Konto" }).click());
    await screen.findByRole("button", { name: "Zurück" });
    act(() => screen.getByRole("button", { name: "Zurück" }).click());
    const again = await screen.findByRole("list", { name: "Pflanzen" });
    // The list mounts again as a new element: its box starts at the top and is put back (no `?from=` for it).
    scrollBox(again);
    await waitFor(() => expect(again.scrollTop).toBe(180));
    expect(screen.getByTestId("address").textContent).toBe("");
  });

  it("US-QS-15 · SG-NAV-02 a list of a new visit (not Back) starts at the top", async () => {
    render(
      <MemoryRouter initialEntries={["/collection"]}>
        <main id="inhalt">
          <ScrollMemory />
          <Routes>
            <Route
              path="/collection"
              element={
                <>
                  <ul aria-label="Pflanzen" data-scroll-region="">
                    <li>Pflanze 1</li>
                  </ul>
                  <Link to="/account">Konto</Link>
                </>
              }
            />
            <Route path="/account" element={<Link to="/collection">Sammlung</Link>} />
          </Routes>
        </main>
      </MemoryRouter>,
    );
    scrollBox(screen.getByRole("list", { name: "Pflanzen" }))(180);
    act(() => screen.getByRole("link", { name: "Konto" }).click());
    act(() => screen.getByRole("link", { name: "Sammlung" }).click());
    const fresh = await screen.findByRole("list", { name: "Pflanzen" });
    scrollBox(fresh);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(fresh.scrollTop).toBe(0);
  });
});

/** Back and Forward of the view, on both pages: the Konto link goes from /today to /account. */
function Walk() {
  const navigate = useNavigate();
  return (
    <main id="inhalt">
      <ScrollMemory />
      <button type="button" onClick={() => void navigate(-1)}>
        Zurück
      </button>
      <button type="button" onClick={() => void navigate(1)}>
        Vor
      </button>
      <Routes>
        <Route path="/today" element={<Link to="/account">Konto</Link>} />
        <Route path="/account" element={<p>Konto</p>} />
      </Routes>
    </main>
  );
}

describe("US-QS-32 · SG-NAV-05 the place of a view survives the scroll that a Back causes (issue 3249)", () => {
  it("US-QS-32 · SG-NAV-05 a scroll to 0 between a Back and its view is no place of the view left: Forward is at 320 px again", async () => {
    render(
      <MemoryRouter initialEntries={["/today"]}>
        <Walk />
      </MemoryRouter>,
    );
    const scrollTo = scrollable();
    act(() => screen.getByRole("link", { name: "Konto" }).click());
    scrollTo(320);
    // The browser moves the scroll to the entry it goes to before the router shows it (a popstate, then the scroll event).
    window.dispatchEvent(new PopStateEvent("popstate"));
    scrollTo(0);
    act(() => screen.getByRole("button", { name: "Zurück" }).click());
    await screen.findByRole("link", { name: "Konto" });
    act(() => screen.getByRole("button", { name: "Vor" }).click());
    await screen.findByText("Konto", { selector: "p" });
    await waitFor(() => expect(window.scrollY).toBe(320));
  });
});
