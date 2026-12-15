// @vitest-environment jsdom
import { useState } from "react";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { LayerHost, LayerOpener, LayerSheet } from "../../layer-sheet";
import { UNKNOWN_SHEET_HOLD_MS } from "../layer-host";

beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

function Where() {
  const { pathname, search } = useLocation();
  return <p data-testid="where">{`${pathname}${search}`}</p>;
}

/** A page of the pushed kind: a heading, a field that keeps what is typed, and a layer of its own above it ("Pflegeprofil"). */
function Profile() {
  const [note, setNote] = useState("");
  return (
    <article aria-labelledby="species-title">
      <h2 id="species-title">Bogenhanf</h2>
      <input aria-label="Notiz" value={note} onChange={(e) => setNote(e.target.value)} />
      <LayerOpener id="care">Pflegeprofil</LayerOpener>
      <LayerSheet id="care" title="Mein Pflegeprofil">
        <p>Gießen alle 10 Tage</p>
      </LayerSheet>
    </article>
  );
}

const app = (at = "/collection/species/a1?view=species") => (
  <MemoryRouter initialEntries={[at]}>
    <LayerHost page={<Profile />}>
      <h1>Sammlung</h1>
      <p>Die Liste der Arten</p>
    </LayerHost>
    <Where />
  </MemoryRouter>
);

const slot = () => document.querySelector<HTMLElement>("[data-page-pane]");

describe("US-QS-32 · DS-59 · SG-NAV-04 a pushed page shows in the side pane of its frame from 1024 px (split view)", () => {
  it("US-QS-32 from 1024 px the page is in the pane column beside the content, which keeps its list", () => {
    setViewportWidth(1024);
    render(app());
    expect(screen.getByRole("heading", { level: 1, name: "Sammlung" })).toBeTruthy();
    expect(screen.getByText("Die Liste der Arten")).toBeTruthy();
    const pane = slot();
    expect(pane).not.toBeNull();
    expect(pane?.contains(screen.getByRole("heading", { name: "Bogenhanf" }))).toBe(true);
    // The pane column is the frame's second column, after the content (DS-59).
    expect(
      pane?.parentElement?.previousElementSibling?.contains(
        screen.getByText("Die Liste der Arten"),
      ),
    ).toBe(true);
    expect(pane?.parentElement?.className).toContain("lg:flex");
  });

  it("US-QS-32 below 1024 px the frame draws no pane for the page: the caller shows the page as the content", () => {
    setViewportWidth(768);
    render(app());
    expect(slot()).toBeNull();
    expect(screen.queryByRole("heading", { name: "Bogenhanf" })).toBeNull();
  });

  it("US-QS-32 the pushed page is the scroll region of the side pane: it scrolls inside itself (DS-61)", () => {
    setViewportWidth(1280);
    render(app());
    const classes = (slot()?.className ?? "").split(" ");
    expect(classes).toEqual(
      expect.arrayContaining([
        "flex",
        "min-h-0",
        "w-96",
        "max-w-full",
        "shrink",
        "flex-1",
        "flex-col",
      ]),
    );
    expect(slot()?.hasAttribute("data-scroll-region")).toBe(true);
  });

  it("US-QS-32 · SG-SHEET-02 a layer of the page opens as a centred dialog over the split view and never takes the pane: the page stays on screen with its input, before, while and after the layer", async () => {
    setViewportWidth(1280);
    render(app());
    await userEvent.type(screen.getByRole("textbox", { name: "Notiz" }), "Licht prüfen", {
      advanceTimers: vi.advanceTimersByTime,
    });
    const pane = slot();
    await userEvent.click(screen.getByRole("button", { name: "Pflegeprofil" }), {
      advanceTimers: vi.advanceTimersByTime,
    });
    expect(screen.getByTestId("where").textContent).toBe(
      "/collection/species/a1?view=species&sheet=care",
    );
    const layer = await screen.findByRole("dialog", { name: "Mein Pflegeprofil" });
    expect(layer.className).toContain("-translate-x-1/2");
    expect(screen.queryByRole("complementary")).toBeNull();
    // The pane column holds the page and nothing else, and the page is not hidden, not remounted.
    expect(slot()).toBe(pane);
    expect(pane?.parentElement?.contains(layer)).toBe(false);
    expect(pane?.parentElement?.childElementCount).toBe(1);
    expect(pane?.className.split(" ")).not.toContain("hidden");
    // Closing the layer leaves the page as it was: it never left, so nothing typed is lost.
    // The dialog takes the pointer from the page when its layer settles; the fake timers run that on request.
    await act(async () => void vi.advanceTimersByTime(100));
    await userEvent.click(within(layer).getByRole("button", { name: "Schließen" }), {
      advanceTimers: vi.advanceTimersByTime,
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(slot()).toBe(pane);
    expect(pane?.className.split(" ")).not.toContain("hidden");
    expect((screen.getByRole("textbox", { name: "Notiz" }) as HTMLInputElement).value).toBe(
      "Licht prüfen",
    );
  });

  it("US-QS-32 an address that names no layer leaves the page in its pane: the notice stands in the content column", async () => {
    setViewportWidth(1280);
    render(app("/collection/species/a1?view=species&sheet=gibt-es-nicht"));
    await act(async () => void vi.advanceTimersByTime(UNKNOWN_SHEET_HOLD_MS + 50));
    expect(screen.getByRole("heading", { name: "Diese Ansicht gibt es nicht" })).toBeTruthy();
    expect(slot()?.className.split(" ")).not.toContain("hidden");
    expect(screen.getByRole("heading", { name: "Bogenhanf" })).toBeTruthy();
  });

  it("US-QS-32 a frame without a page keeps its empty pane column hidden", () => {
    setViewportWidth(1280);
    render(
      <MemoryRouter>
        <LayerHost>
          <h1>Sammlung</h1>
        </LayerHost>
      </MemoryRouter>,
    );
    expect(slot()).toBeNull();
    const column = document.querySelector("[data-layer-host] > div:last-child");
    expect(column?.childElementCount).toBe(0);
  });
});
