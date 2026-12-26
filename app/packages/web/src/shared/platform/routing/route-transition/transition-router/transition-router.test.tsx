// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Link, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { RouteFocus } from "@/shared/platform/routing/route-focus/route-focus";
import { TransitionRouter } from "./transition-router";

// The transition logic loads lazily (DS-08). Loaded before the tests, no load is still running when a test ends and reaches
// the teardown of the file (issue 3099).
await import("../view-transitions");

const doc = document as unknown as { startViewTransition?: unknown };
afterEach(() => {
  cleanup();
  delete doc.startViewTransition;
  window.history.replaceState(null, "", "/");
});

function app() {
  return render(
    <AnnouncerProvider>
      <TransitionRouter>
        <Link to="/b">Zweite</Link>
        <main id="inhalt" tabIndex={-1}>
          <RouteFocus titleOf={(p) => `Seite ${p} – PflanzenDéx`} />
          <Routes>
            <Route path="/" element={<h1>Erste Seite</h1>} />
            <Route path="/b" element={<h1>Zweite Seite</h1>} />
          </Routes>
        </main>
      </TransitionRouter>
    </AnnouncerProvider>,
  );
}

describe("US-QS-14 · TransitionRouter keeps focus and announcements", () => {
  it("US-QS-14 inside a view transition the heading still takes the focus and the title is announced", async () => {
    const started = vi.fn((update: () => Promise<void>) => {
      void update();
      return {
        ready: Promise.resolve(),
        finished: Promise.resolve(),
        updateCallbackDone: Promise.resolve(),
      };
    });
    doc.startViewTransition = started;
    window.matchMedia = (() => ({ matches: false })) as unknown as typeof window.matchMedia;
    app();
    // The transition code loads lazily; give it a tick, as the first paint does in the app.
    await new Promise((r) => setTimeout(r, 50));
    await userEvent.click(screen.getByRole("link", { name: "Zweite" }));
    const heading = await screen.findByRole("heading", { name: "Zweite Seite" });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    await waitFor(() =>
      expect(document.querySelector("[aria-live=polite]")?.textContent).toBe(
        "Seite /b – PflanzenDéx",
      ),
    );
    expect(started).toHaveBeenCalledOnce();
  });

  it("US-QS-14 without browser support the view changes as before, focus and announcement included", async () => {
    app();
    await new Promise((r) => setTimeout(r, 50));
    await userEvent.click(screen.getByRole("link", { name: "Zweite" }));
    const heading = await screen.findByRole("heading", { name: "Zweite Seite" });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    expect(document.title).toBe("Seite /b – PflanzenDéx");
  });
});

/** A browser whose view transition runs at once; it records the marker that the router has set when the transition starts. */
function recording() {
  const markers: (string | undefined)[] = [];
  doc.startViewTransition = vi.fn((update: () => Promise<void>) => {
    markers.push(document.documentElement.dataset.routeTransition);
    void update();
    return {
      ready: Promise.resolve(),
      finished: Promise.resolve(),
      updateCallbackDone: Promise.resolve(),
    };
  });
  return markers;
}

describe("US-QS-14 · the router gives the transition its direction from the history", () => {
  it("US-QS-14 SG-MOTION-09 a link opens the page as a push and Back leaves it as a pop", async () => {
    const markers = recording();
    window.matchMedia = (() => ({ matches: false })) as unknown as typeof window.matchMedia;
    app();
    await new Promise((r) => setTimeout(r, 50));
    await userEvent.click(screen.getByRole("link", { name: "Zweite" }));
    await screen.findByRole("heading", { name: "Zweite Seite" });
    expect(markers).toEqual(["push"]);
    await act(async () => {
      window.history.back();
      await new Promise((r) => setTimeout(r, 50));
    });
    await screen.findByRole("heading", { name: "Erste Seite" });
    expect(markers).toEqual(["push", "pop"]);
  });

  it("US-QS-33 with reduced motion the router starts no view transition and sets no marker, and the page still changes", async () => {
    const markers = recording();
    window.matchMedia = (() => ({ matches: true })) as unknown as typeof window.matchMedia;
    app();
    await new Promise((r) => setTimeout(r, 50));
    await userEvent.click(screen.getByRole("link", { name: "Zweite" }));
    await screen.findByRole("heading", { name: "Zweite Seite" });
    expect(doc.startViewTransition).not.toHaveBeenCalled();
    expect(markers).toEqual([]);
    expect(document.documentElement.dataset.routeTransition).toBeUndefined();
  });
});

describe("US-QS-32 · SG-NAV-05 a Back right after a push is not lost to the push (FX-07)", () => {
  it("US-QS-32 the view transition of a push runs one frame late; a Back in that frame still wins, so the screen shows the page the address names", async () => {
    // A browser that starts the update callback of a view transition only at the next frame: here, when the test says so.
    const waiting: (() => Promise<void>)[] = [];
    doc.startViewTransition = vi.fn((update: () => Promise<void>) => {
      waiting.push(update);
      return {
        ready: Promise.resolve(),
        finished: Promise.resolve(),
        updateCallbackDone: Promise.resolve(),
      };
    });
    window.matchMedia = (() => ({ matches: false })) as unknown as typeof window.matchMedia;
    app();
    await new Promise((r) => setTimeout(r, 50));
    await userEvent.click(screen.getByRole("link", { name: "Zweite" }));
    expect(waiting).toHaveLength(1);
    // Back, before the push has been drawn: the address is "/" again, and nothing animates for it (same view).
    await act(async () => {
      window.history.back();
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(window.location.pathname).toBe("/");
    // The frame comes: the callback of the push runs now. It must not bring the page of the push back.
    await act(async () => {
      void waiting[0]?.();
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(screen.getByRole("heading", { name: "Erste Seite" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Zweite Seite" })).toBeNull();
    expect(window.location.pathname).toBe("/");
  });
});
