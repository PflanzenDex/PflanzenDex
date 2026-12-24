// @vitest-environment jsdom
import { Suspense, startTransition, use, useEffect, useState, type ReactNode } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter, useLocation, useNavigate } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Species } from "@pflanzendex/core";
import { LayerSheet, useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { RESULT_SAID } from "@/shared/platform/routing/route-focus/quiet-steps";
import { TransitionRouter } from "@/shared/platform/routing/route-transition/transition-router/transition-router";
import { useKeptSpecies, useLanding } from "./add-plant.landing";

afterEach(cleanup);

const species = (id: string) => ({ id, latinName: `Art ${id}`, germanName: null }) as Species;

describe("US-QS-32 · SG-SHEET-09 the landing on the page of the new plant belongs to the opening that saved", () => {
  function setup(open: boolean) {
    const closeLayer = vi.fn();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <MemoryRouter initialEntries={["/collection?view=plants"]}>{children}</MemoryRouter>
    );
    const view = renderHook(
      (props: { open: boolean }) => ({
        land: useLanding(props.open, closeLayer),
        where: useLocation().pathname + useLocation().search,
        state: useLocation().state as unknown,
      }),
      { wrapper, initialProps: { open } },
    );
    return { view, closeLayer };
  }

  it("US-QS-32 a save closes the sheet and, once it is gone, opens the page of the plant", async () => {
    const { view, closeLayer } = setup(true);
    act(() => view.result.current.land("e1"));
    expect(closeLayer).toHaveBeenCalledTimes(1);
    expect(view.result.current.where).toBe("/collection?view=plants");
    view.rerender({ open: false });
    await act(async () => undefined);
    expect(view.result.current.where).toContain("/collection/plant/e1");
    // The words of the save stay in the live region: the push says that its result is said (US-QS-10).
    expect(view.result.current.state).toEqual(RESULT_SAID);
  });

  it("US-QS-32 a render that React throws away does not count as a new opening: the page still opens", async () => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    let newer = () => {};
    function Sheet() {
      const [open, setOpen] = useState(true);
      const [, setTick] = useState(0);
      newer = () => setTick((n) => n + 1);
      const land = useLanding(open, () => startTransition(() => setOpen(false)));
      const where = useLocation().pathname;
      // The closing render waits, as a transition that is not done: React keeps the open sheet and throws that render away.
      if (!open) use(gate);
      return <button onClick={() => land("e1")}>{where}</button>;
    }
    render(
      <MemoryRouter initialEntries={["/collection"]}>
        <Suspense fallback={null}>
          <Sheet />
        </Suspense>
      </MemoryRouter>,
    );
    await act(async () => void fireEvent.click(screen.getByRole("button")));
    // A newer update comes first and renders the sheet that is still open.
    await act(async () => newer());
    await act(async () => release());
    await waitFor(() =>
      expect(screen.getByRole("button").textContent).toBe("/collection/plant/e1"),
    );
  });

  it("US-QS-32 a save that ends after the keeper left the sheet closes nothing and opens no page", async () => {
    const { view, closeLayer } = setup(false);
    act(() => view.result.current.land("e1"));
    await act(async () => undefined);
    expect(closeLayer).not.toHaveBeenCalled();
    expect(view.result.current.where).toBe("/collection?view=plants");
  });

  it("US-QS-32 a save that was started in the sheet and ends after the keeper left it, or the area, closes nothing", async () => {
    const { view, closeLayer } = setup(true);
    // The save holds the function of the render whose button was pressed.
    const land = view.result.current.land;
    view.rerender({ open: false });
    act(() => land("e1"));
    await act(async () => undefined);
    expect(view.result.current.where).toBe("/collection?view=plants");
    view.rerender({ open: true });
    const later = view.result.current.land;
    view.unmount();
    act(() => later("e1"));
    expect(closeLayer).not.toHaveBeenCalled();
  });

  it("US-QS-32 a sheet that was opened again stays when the save of the sheet before it ends", () => {
    const { view, closeLayer } = setup(true);
    const land = view.result.current.land;
    view.rerender({ open: false });
    view.rerender({ open: true });
    act(() => land("e1"));
    expect(closeLayer).not.toHaveBeenCalled();
  });

  it("US-QS-32 a close that does not come ends the landing: the keeper's own close later opens no page of a plant", async () => {
    vi.useFakeTimers();
    const { view } = setup(true);
    act(() => view.result.current.land("e1"));
    act(() => void vi.advanceTimersByTime(2000));
    view.rerender({ open: false });
    await act(async () => undefined);
    vi.useRealTimers();
    expect(view.result.current.where).not.toContain("plant-e1");
  });
});

describe("US-QS-32 Back after a save of the sheet that a link opened (issue 3160)", () => {
  // The sheet as the app mounts it, with the save held by the first render that shows it, as a press right after the
  // opening holds it: the entry of the link is not yet the entry of the sheet (`useLayerOrdering`).
  let save: (() => void) | null = null;
  let go: (to: string) => void = () => undefined;
  let at = "";
  function App() {
    const { open, closeLayer } = useLayer("new-plant");
    const land = useLanding(open, closeLayer);
    const navigate = useNavigate();
    const location = useLocation();
    go = (to) => void navigate(to);
    at = location.pathname + location.search;
    // Held from a committed render, as the handler of a button holds it.
    useEffect(() => {
      if (open) save ??= () => land("e1");
    });
    return (
      <LayerSheet id="new-plant" title="Pflanze anlegen">
        <p>Formular</p>
      </LayerSheet>
    );
  }

  it("US-QS-32 one Back leads from the plant to the list, the next one leaves the list: the list has one entry", async () => {
    window.history.replaceState(null, "", "/discover");
    render(
      <TransitionRouter>
        <App />
      </TransitionRouter>,
    );
    await act(async () => go("/collection?view=plants&sheet=new-plant"));
    await waitFor(() => expect(window.history.state?.usr?.layerFromApp).toBe(true));
    await act(async () => save?.());
    await waitFor(() => expect(at).toBe("/collection/plant/e1"));
    await act(async () => window.history.back());
    await waitFor(() => expect(at).toBe("/collection?view=plants"));
    await act(async () => window.history.back());
    await waitFor(() => expect(at).toBe("/discover"));
  });
});

describe("US-QS-32 the species of the long form stays while the sheet leaves", () => {
  it("US-QS-32 the app drops the species at the save, the sheet still shows it until it is gone, and the next opening starts with what the app hands over", () => {
    const view = renderHook(
      (props: { species: Species | null; open: boolean }) =>
        useKeptSpecies(props.species, props.open),
      { initialProps: { species: null as Species | null, open: true } },
    );
    expect(view.result.current).toBeNull();
    // The catalog hands a species over.
    view.rerender({ species: species("a"), open: true });
    expect(view.result.current?.id).toBe("a");
    // The save: the app drops it while the sheet is still open and leaving.
    view.rerender({ species: null, open: true });
    expect(view.result.current?.id).toBe("a");
    view.rerender({ species: null, open: false });
    expect(view.result.current?.id).toBe("a");
    // The next opening is the quick flow again.
    view.rerender({ species: null, open: true });
    expect(view.result.current).toBeNull();
  });

  it("US-QS-32 a species that the app hands over before the sheet opens (the catalog, a bought wish) is the one shown", () => {
    const view = renderHook(
      (props: { species: Species | null; open: boolean }) =>
        useKeptSpecies(props.species, props.open),
      { initialProps: { species: null as Species | null, open: false } },
    );
    view.rerender({ species: species("b"), open: false });
    view.rerender({ species: species("b"), open: true });
    expect(view.result.current?.id).toBe("b");
    view.rerender({ species: species("c"), open: true });
    expect(view.result.current?.id).toBe("c");
  });
});
