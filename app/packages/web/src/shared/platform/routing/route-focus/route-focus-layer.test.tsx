// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Link, MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { RouteFocus } from "./route-focus";

beforeAll(() => import("./focus-moves"));
afterEach(cleanup);

/** A button that changes the page and opens a layer: the layer's field has the focus before RouteFocus moves it. */
function view(state: "open" | "closed", onBlur: () => void) {
  return render(
    <AnnouncerProvider>
      <MemoryRouter>
        <main id="inhalt" tabIndex={-1}>
          <RouteFocus titleOf={(path) => (path === "/b" ? "Zweite Seite" : "Erste Seite")} />
          <Routes>
            <Route
              path="/"
              element={
                <>
                  <h1>Erste Seite</h1>
                  <Link to="/b?sheet=x">Öffnen</Link>
                </>
              }
            />
            <Route
              path="/b"
              element={
                <>
                  <h1>Zweite Seite</h1>
                  <div role="dialog" data-state={state}>
                    <input aria-label="Name" ref={(el) => el?.focus()} onBlur={onBlur} />
                  </div>
                </>
              }
            />
          </Routes>
        </main>
      </MemoryRouter>
    </AnnouncerProvider>,
  );
}

const open = async () => {
  await userEvent.click(screen.getByRole("link", { name: "Öffnen" }));
  // The title is said after the focus is placed.
  const said = () => document.querySelector("[aria-live]")?.textContent;
  await waitFor(() => expect(said()).toBe("Zweite Seite"));
};

describe("US-BES-10 · SG-FORM-05 · US-QS-09 a view change that opens a layer", () => {
  it("US-BES-10 · SG-FORM-05 leaves the focus on the layer's field, which is not left and so shows no error", async () => {
    const onBlur = vi.fn<() => void>();
    view("open", onBlur);
    await open();
    expect(document.activeElement).toBe(screen.getByLabelText("Name"));
    expect(onBlur).not.toHaveBeenCalled();
  });

  it("US-QS-09 a layer that is closing does not keep the focus: the new page's heading takes it", async () => {
    view("closed", () => {});
    await open();
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Zweite Seite" }));
  });
});

describe("US-LIC-05 · US-QS-32 · F-0131 a view change that lands on a field", () => {
  it("US-LIC-05 · F-0131 keeps the focus on the field the view put it on: the heading of the new page does not take it, also when the field is there at once", async () => {
    render(
      <AnnouncerProvider>
        <MemoryRouter>
          <main id="inhalt" tabIndex={-1}>
            <RouteFocus titleOf={(path) => (path === "/b" ? "Zweite Seite" : "Erste Seite")} />
            <Routes>
              <Route path="/" element={<Link to="/b?sheet=x">Öffnen</Link>} />
              <Route
                path="/b"
                element={
                  <>
                    <h1>Zweite Seite</h1>
                    <input aria-label="Lichtzone" data-landed="" ref={(el) => el?.focus()} />
                  </>
                }
              />
            </Routes>
          </main>
        </MemoryRouter>
      </AnnouncerProvider>,
    );
    await open();
    expect(document.activeElement).toBe(screen.getByLabelText("Lichtzone"));
  });
});
