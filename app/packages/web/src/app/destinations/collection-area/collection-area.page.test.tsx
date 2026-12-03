// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { VIEW_KEY } from "../../sammlung-view";
import { CollectionArea } from "./collection-area";

// The modes are their own parts with their own tests: here a mode is its name, so the test sees which one the area chose.
vi.mock("./wiring/area-modes/area-modes", () => ({
  ModeBody: (props: { view: string }) => <p data-testid="mode">{props.view}</p>,
}));

// "Sammlung" with a pushed species page beside it (US-QS-32, DS-59, SG-NAV-04): the list of the mode stays in the content
// column, the page is in the pane from 1024 px.
beforeEach(() => window.localStorage.clear());
afterEach(cleanup);

function Probe() {
  const l = useLocation();
  return <p data-testid="address">{l.pathname + l.search}</p>;
}

const renderAt = (path: string, page: boolean) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <AnnouncerProvider>
        <CollectionArea
          api="http://api"
          token={async () => "tok"}
          newSpecies={null}
          onSpeciesChoose={() => {}}
          onCompleted={() => {}}
          {...(page ? { page: <h2>Seite der Art</h2> } : {})}
        />
        <Probe />
      </AnnouncerProvider>
    </MemoryRouter>,
  );

describe("US-QS-32 · DS-59 Sammlung with a pushed species page beside its list", () => {
  it("US-QS-32 from 1024 px the page stands in the pane and the list stays in the content column", async () => {
    setViewportWidth(1280);
    renderAt("/collection/species/a1?view=species", true);
    const pane = document.querySelector("[data-page-pane]");
    expect(pane?.textContent).toBe("Seite der Art");
    expect(await screen.findByTestId("mode")).toBeTruthy();
    expect(pane?.contains(screen.getByTestId("mode"))).toBe(false);
  });

  it("US-QS-32 a page opened from another mode keeps that list beside it: the address of a page without ?view= shows the mode the device remembers, as every address of the Sammlung", async () => {
    setViewportWidth(1280);
    window.localStorage.setItem(VIEW_KEY, "wishlist");
    renderAt("/collection/species/a1", true);
    expect((await screen.findByTestId("mode")).textContent).toBe("wishlist");
    expect(document.querySelector("[data-page-pane]")?.textContent).toBe("Seite der Art");
  });

  it("US-QS-32 a mode that the keeper chooses while the page is open is shown, and the page stays", async () => {
    setViewportWidth(1280);
    renderAt("/collection/species/a1?view=species", true);
    await screen.findByTestId("mode");
    await userEvent.click(screen.getByRole("button", { name: "Pflanzen" }));
    await waitFor(() => expect(screen.getByTestId("mode").textContent).toBe("plants"));
    expect(screen.getByTestId("address").textContent).toBe("/collection/species/a1?view=plants");
    expect(document.querySelector("[data-page-pane]")?.textContent).toBe("Seite der Art");
  });

  it("US-QS-32 an address that names its mode keeps it beside the page", async () => {
    setViewportWidth(1280);
    renderAt("/collection/species/a1?view=wishlist", true);
    expect((await screen.findByTestId("mode")).textContent).toBe("wishlist");
  });

  it("US-QS-32 without a page the area is as before: the remembered mode, no pane for a page", async () => {
    setViewportWidth(1280);
    window.localStorage.setItem(VIEW_KEY, "equipment");
    renderAt("/collection", false);
    expect((await screen.findByTestId("mode")).textContent).toBe("equipment");
    expect(document.querySelector("[data-page-pane]")).toBeNull();
  });

  it("US-QS-32 · DS-52 the frame keeps the room of the pane while the address names a layer that is not there yet, so the list does not move when the layer comes", async () => {
    setViewportWidth(1280);
    renderAt("/collection?view=species&sheet=species-Adiantum", false);
    await screen.findByTestId("mode");
    expect(document.querySelector("[data-pane-reserve]")).not.toBeNull();
  });
});
