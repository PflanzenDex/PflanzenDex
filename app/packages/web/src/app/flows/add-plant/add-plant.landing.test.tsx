// @vitest-environment jsdom
import type { ReactNode } from "react";
import { act, renderHook } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router";
import { describe, expect, it, vi } from "vitest";
import type { Species } from "@pflanzendex/core";
import { useKeptSpecies, useLanding } from "./add-plant.landing";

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
  });

  it("US-QS-32 a save that ends after the keeper left the sheet closes nothing and opens no page", async () => {
    const { view, closeLayer } = setup(false);
    act(() => view.result.current.land("e1"));
    await act(async () => undefined);
    expect(closeLayer).not.toHaveBeenCalled();
    expect(view.result.current.where).toBe("/collection?view=plants");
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

describe("US-QS-32 the species of the long form stays while the sheet leaves", () => {
  it("US-QS-32 the app drops the species at the save, the sheet still shows it until it is gone, and the next opening starts with what the app hands over", () => {
    const view = renderHook(
      (props: { species: Species | null; open: boolean }) =>
        useKeptSpecies(props.species, props.open),
      { initialProps: { species: null as Species | null, open: true } },
    );
    expect(view.result.current).toBeNull();
    // "Mehr Angaben" hands a species over.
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
