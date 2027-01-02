// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useNavigate } from "react-router";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { LayerHost, LayerOpener, LayerSheet } from "./layer-sheet";

beforeAll(() => {
  Element.prototype.setPointerCapture ??= () => undefined;
  Element.prototype.releasePointerCapture ??= () => undefined;
});

afterEach(cleanup);

/** A form that takes the layer over: its address replaces the layer's (`?form=<kind>`), and Back returns to the layer. */
function Takeover() {
  const navigate = useNavigate();
  return (
    <>
      <button type="button" onClick={() => void navigate("/?form=measure&plant=e1")}>
        Formular
      </button>
      <button type="button" onClick={() => void navigate("/?sheet=plant")}>
        Zur Ebene
      </button>
    </>
  );
}

// US-QS-32 · WCAG 2.4.3: a layer that a form took over keeps the control that opened it; the close after the form gives the
// focus there (before, the focus was handed back when the form took the layer, and the close had nothing left to give it to).
describe("US-QS-32 a layer that a form took over still returns the focus to its opener when it closes", () => {
  it("US-QS-32 the plant layer, a form over it, and the close of the layer: the focus is on the row that opened the layer", async () => {
    setViewportWidth(360);
    render(
      <MemoryRouter initialEntries={["/"]}>
        <LayerHost>
          <LayerOpener id="plant">Zeile der Pflanze</LayerOpener>
          <LayerSheet id="plant" title="Pflanze">
            <p>Überblick</p>
          </LayerSheet>
          <Takeover />
        </LayerHost>
      </MemoryRouter>,
    );
    const row = screen.getByRole("button", { name: "Zeile der Pflanze" });
    await userEvent.click(row);
    await screen.findByRole("dialog", { name: "Pflanze" });
    // The form takes the address; the layer is not open for that time.
    fireEvent.click(screen.getByText("Formular"));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Pflanze" })).toBeNull());
    // The form is left: the layer is back, and its close returns the focus to the row.
    fireEvent.click(screen.getByText("Zur Ebene"));
    const layer = await screen.findByRole("dialog", { name: "Pflanze" });
    expect(layer).toBeTruthy();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Pflanze" })).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(row));
  });

  it("US-QS-32 a layer above a form (the course layer of Messen, the form in the address all along) is closed, not taken over: its close returns the focus to its opener", async () => {
    setViewportWidth(360);
    render(
      <MemoryRouter initialEntries={["/?form=measure&plant=e1"]}>
        <LayerHost>
          <LayerOpener id="verlauf">Messverlauf</LayerOpener>
          <LayerSheet id="verlauf" title="Messverlauf">
            <p>Verlauf</p>
          </LayerSheet>
        </LayerHost>
      </MemoryRouter>,
    );
    const opener = screen.getByRole("button", { name: "Messverlauf" });
    await userEvent.click(opener);
    await screen.findByRole("dialog", { name: "Messverlauf" });
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Messverlauf" })).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });
});

// US-QS-32, US-QS-08: a layer opened by its address has no control to return to; the focus must not fall to the body.
describe("US-QS-32 a layer opened by its address gives the focus to the start of the view when it closes", () => {
  it("US-QS-32 the close of such a layer puts the focus on the heading of the view", async () => {
    setViewportWidth(360);
    render(
      <MemoryRouter initialEntries={["/?sheet=plant"]}>
        <main id="inhalt" tabIndex={-1}>
          <h1>Sammlung</h1>
          <LayerHost>
            <LayerSheet id="plant" title="Pflanze">
              <p>Überblick</p>
            </LayerSheet>
          </LayerHost>
        </main>
      </MemoryRouter>,
    );
    await screen.findByRole("dialog", { name: "Pflanze" });
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Pflanze" })).toBeNull());
    const heading = screen.getByRole("heading", { name: "Sammlung" });
    await waitFor(() => expect(document.activeElement).toBe(heading));
  });
});
