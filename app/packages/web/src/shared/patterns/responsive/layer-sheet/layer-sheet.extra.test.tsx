// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BrowserRouter, MemoryRouter, useLocation, useNavigate } from "react-router";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { releaseSheetExits } from "@/shared/testing/sheet-exit";
import { TransitionRouter } from "@/shared/platform/routing/route-transition/transition-router/transition-router";
import { LayerHost, LayerOpener, LayerSheet } from "./layer-sheet";

// The transition logic of the router loads lazily (DS-08); loaded before the tests, no load runs into the teardown (issue 3099).
await import("@/shared/platform/routing/route-transition/view-transitions");
import { LAYER_EXTRA, withExtraEntries } from "./use-layer.history";

beforeAll(() => {
  Element.prototype.setPointerCapture ??= () => undefined;
  Element.prototype.releasePointerCapture ??= () => undefined;
});
afterEach(cleanup);
afterEach(releaseSheetExits);
afterEach(() => window.history.replaceState(null, ""));

let seen = { pathname: "", search: "", state: null as unknown };
function Probe() {
  const location = useLocation();
  seen = { pathname: location.pathname, search: location.search, state: location.state };
  return null;
}

/** The browser's Back; the modal hides the page from assistive technology, so it is reached by its text. */
function Back() {
  const navigate = useNavigate();
  return <button onClick={() => void navigate(-1)}>Browser zurück</button>;
}

/**
 * A view inside the layer that pushes one entry above the layer's own entry and counts it in the state, as the selection
 * mode of the watering list does (issue 2713).
 */
function ExtraView() {
  const location = useLocation();
  const navigate = useNavigate();
  const { pathname, search } = location;
  return (
    <button
      type="button"
      onClick={() =>
        void navigate(
          { pathname, search },
          { state: { ...withExtraEntries(location.state, 1), keepFocus: true } },
        )
      }
    >
      Modus
    </button>
  );
}

/** The page with the layer, opened from the app. */
function LayerPage() {
  return (
    <>
      <Probe />
      <LayerHost>
        <LayerOpener id="licht">Licht</LayerOpener>
        <LayerSheet id="licht" title="Lichtzonen">
          <ExtraView />
        </LayerSheet>
      </LayerHost>
      <Back />
    </>
  );
}

/** The page "/start" in a memory history; "/before" is the entry below the page. */
function renderLayer() {
  setViewportWidth(360);
  return render(
    <MemoryRouter initialEntries={["/before", "/start"]} initialIndex={1}>
      <LayerPage />
    </MemoryRouter>,
  );
}

const layer = () => screen.queryByRole("dialog", { name: "Lichtzonen" });

/** Opens the layer and pushes `count` entries above its own entry. */
async function openWithExtra(count: number, render = renderLayer) {
  render();
  await userEvent.click(screen.getByRole("button", { name: "Licht" }));
  await screen.findByRole("dialog", { name: "Lichtzonen" });
  for (let i = 0; i < count; i++)
    await userEvent.click(screen.getByRole("button", { name: "Modus" }));
  if (count > 0) expect(seen.state).toMatchObject({ layerFromApp: true, [LAYER_EXTRA]: count });
}

/**
 * The layer is gone and the address is the page the layer was opened from; the next Back reaches the entry below that page, so
 * no entry of the layer (its own or one above it) is left behind.
 */
async function expectClosedBelow() {
  await waitFor(() => expect(layer()).toBeNull());
  expect(seen.pathname).toBe("/start");
  expect(seen.search).toBe("");
  expect(seen.state).not.toMatchObject({ layerFromApp: true });
  fireEvent.click(screen.getByText("Browser zurück"));
  await waitFor(() => expect(seen.pathname).toBe("/before"));
}

describe("US-QS-15 a layer closes over the entries a view pushed above it (issue 2713)", () => {
  it("US-QS-15 issue 2713 · the close button closes a layer with one entry above its own in one action", async () => {
    await openWithExtra(1);
    await userEvent.click(screen.getByRole("button", { name: "Schließen" }));
    await expectClosedBelow();
  });

  it("US-QS-15 issue 2713 · Escape closes a layer with one entry above its own in one action", async () => {
    await openWithExtra(1);
    await userEvent.keyboard("{Escape}");
    await expectClosedBelow();
  });

  it("US-QS-15 issue 2713 · a tap on the backdrop closes a layer with one entry above its own in one action", async () => {
    await openWithExtra(1);
    const backdrop = document.querySelector<HTMLElement>("[data-vaul-overlay]");
    expect(backdrop).not.toBeNull();
    await userEvent.click(backdrop as HTMLElement);
    await expectClosedBelow();
  });

  it("US-QS-15 issue 2713 · one entry per extra: two entries above the layer's own entry close in one action as well", async () => {
    await openWithExtra(2);
    await userEvent.click(screen.getByRole("button", { name: "Schließen" }));
    await expectClosedBelow();
  });

  it("US-QS-15 issue 2713 · Back still leaves one entry at a time: the layer stays, and the close after it is one step", async () => {
    await openWithExtra(1);
    fireEvent.click(screen.getByText("Browser zurück"));
    await waitFor(() => expect(seen.state).not.toMatchObject({ [LAYER_EXTRA]: 1 }));
    expect(layer()).not.toBeNull();
    expect(seen.search).toBe("?sheet=licht");
    await userEvent.click(screen.getByRole("button", { name: "Schließen" }));
    await expectClosedBelow();
  });

  it("US-QS-15 issue 2713 · a layer with no entry above its own closes by one step, as before", async () => {
    await openWithExtra(0);
    expect(seen.state).not.toHaveProperty(LAYER_EXTRA);
    await userEvent.click(screen.getByRole("button", { name: "Schließen" }));
    await expectClosedBelow();
  });

  it("US-QS-15 issue 2713 · on the browser history one step goes over the layer's own entry and the one above it", async () => {
    await openWithExtra(1, () => {
      setViewportWidth(360);
      window.history.replaceState(null, "", "/start");
      return render(
        <BrowserRouter>
          <LayerPage />
        </BrowserRouter>,
      );
    });
    // The first entry of the page is idx 0; the layer's entry is 1 and the entry above it 2.
    expect((window.history.state as { idx: number }).idx).toBe(2);
    await userEvent.click(screen.getByRole("button", { name: "Schließen" }));
    await waitFor(() => expect(layer()).toBeNull());
    expect((window.history.state as { idx: number }).idx).toBe(0);
    expect(window.location.pathname).toBe("/start");
    expect(window.location.search).toBe("");
  });
});

describe("US-QS-15 the router shows the entry a layer pushed in its first commit (issue 2162)", () => {
  it("US-QS-15 a layer address on a fresh page: the entries the layer pushes in its first commit are the ones the router shows", async () => {
    window.history.replaceState(null, "", "/start?sheet=licht");
    const seen: { key: string | null; state: unknown } = { key: null, state: null };
    // The layer's layout effect pushes its entries in the first commit, before the router subscribes to the history (issue 2162).
    function Probe() {
      const location = useLocation();
      seen.key = location.key;
      seen.state = location.state;
      return (
        <LayerSheet id="licht" title="Licht">
          <p>Inhalt</p>
        </LayerSheet>
      );
    }
    render(
      <TransitionRouter>
        <Probe />
      </TransitionRouter>,
    );
    await act(async () => {});
    const entry = window.history.state as { key: string; usr: unknown };
    expect(seen.key).toBe(entry.key);
    expect(seen.state).toEqual(entry.usr);
  });
});
