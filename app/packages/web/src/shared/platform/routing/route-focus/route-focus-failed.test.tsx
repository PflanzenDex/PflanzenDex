// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Link, MemoryRouter, Route, Routes, useNavigate } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { RouteFocus } from "./route-focus";

// The focus handling is a chunk of its own (DS-08). Here it fails to load while `chunk.fails` is set (offline, or a new
// release has taken the old file away); `chunk.gate` holds the failure back and `chunk.tries` counts the loads.
const chunk = vi.hoisted(() => ({ fails: true, gate: Promise.resolve(), tries: 0 }));
vi.mock("./focus-moves", async (original) => {
  const real = await original<typeof import("./focus-moves")>();
  return {
    createFocusMover: () => {
      chunk.tries += 1;
      const fails = chunk.fails;
      return chunk.gate.then(() => {
        if (fails) throw new Error("Failed to fetch dynamically imported module");
        return real.createFocusMover();
      });
    },
  };
});

beforeEach(() => {
  chunk.fails = true;
  chunk.gate = Promise.resolve();
  chunk.tries = 0;
});
afterEach(cleanup);

function Second() {
  const navigate = useNavigate();
  return (
    <>
      <h1>Zweite Seite</h1>
      <button type="button" onClick={() => void navigate("/c")}>
        Weiter
      </button>
    </>
  );
}

function Back() {
  const navigate = useNavigate();
  return (
    <button type="button" onClick={() => void navigate(-1)}>
      Zurück
    </button>
  );
}

const TITLES: Record<string, string> = { "/": "Erste", "/b": "Zweite", "/c": "Dritte" };

const view = () =>
  render(
    <AnnouncerProvider>
      <MemoryRouter initialEntries={["/"]}>
        <nav>
          <Link to="/">Erste</Link>
          <Link to="/b">Zweite</Link>
          <Link to="/none">Ohne</Link>
          <Link to="/?sheet=zones">Mit Ebene</Link>
          <Back />
        </nav>
        <main id="inhalt" tabIndex={-1}>
          <RouteFocus titleOf={(path) => TITLES[path] ?? "Ohne"} />
          <Routes>
            <Route path="/" element={<h1>Erste Seite</h1>} />
            <Route path="/b" element={<Second />} />
            <Route path="/c" element={<h1>Dritte Seite</h1>} />
            <Route path="/none" element={<p>Ohne Überschrift</p>} />
          </Routes>
        </main>
      </MemoryRouter>
    </AnnouncerProvider>,
  );

const said = () => document.querySelector("[aria-live=polite]")?.textContent;

describe("US-QS-14 · US-QS-09 RouteFocus when its chunk does not load (issue 2352)", () => {
  it("US-QS-14 the focus still moves to the main heading of the new view and the title is said once", async () => {
    view();
    await userEvent.click(screen.getByRole("link", { name: "Zweite" }));
    const heading = screen.getByRole("heading", { level: 1, name: "Zweite Seite" });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    // A second announcement of the same title would carry a trailing no-break space.
    await waitFor(() => expect(said()).toBe("Zweite"));
    await new Promise((r) => setTimeout(r, 20));
    expect(said()).toBe("Zweite");
  });

  it("US-QS-14 a view without a heading gets the focus on the main region", async () => {
    view();
    await userEvent.click(screen.getByRole("link", { name: "Ohne" }));
    await waitFor(() => expect(document.activeElement).toBe(document.getElementById("inhalt")));
    expect(said()).toBe("Ohne");
  });

  it("US-QS-14 a layer opened on the same view moves no focus and breaks nothing", async () => {
    view();
    const link = screen.getByRole("link", { name: "Mit Ebene" });
    await userEvent.click(link);
    await new Promise((r) => setTimeout(r, 20));
    expect(document.activeElement).toBe(link);
  });

  it("US-QS-14 a key press before the failure keeps the focus where the person put it", async () => {
    let fail = () => {};
    chunk.gate = new Promise<void>((resolve) => {
      fail = resolve;
    });
    view();
    await userEvent.click(screen.getByRole("link", { name: "Zweite" }));
    await userEvent.keyboard("{Tab}");
    const focused = document.activeElement;
    fail();
    await new Promise((r) => setTimeout(r, 20));
    expect(document.activeElement).toBe(focused);
    expect(document.activeElement?.tagName).not.toBe("H1");
  });

  it("US-QS-14 a later view change loads it again, and Back returns to the control that opened a view", async () => {
    view();
    await waitFor(() => expect(chunk.tries).toBe(1));
    chunk.fails = false;
    await userEvent.click(screen.getByRole("link", { name: "Zweite" }));
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Zweite Seite" })),
    );
    expect(chunk.tries).toBe(2);
    await userEvent.click(screen.getByRole("button", { name: "Weiter" }));
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Dritte Seite" })),
    );
    await userEvent.click(screen.getByRole("button", { name: "Zurück" }));
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Weiter" })),
    );
    // Once loaded it stays loaded.
    expect(chunk.tries).toBe(2);
  });
});
