// @vitest-environment jsdom
import type { ReactNode } from "react";
import { act, cleanup, render, renderHook } from "@testing-library/react";
import { useLocation, useNavigate } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import {
  GatedRouter,
  hold,
  releaseHold,
  resetHold,
} from "@/shared/patterns/responsive/layer-sheet/layer-sheet.test-helpers";
import { TransitionRouter } from "@/shared/platform/routing/route-transition/transition-router/transition-router";
import { GUARD, stateFlag } from "./form-address";
import { useFormAddress } from "./use-form-address";

// The transition logic of the router loads lazily (DS-08); loaded before the tests, no load runs into the teardown (issue 3099).
await import("@/shared/platform/routing/route-transition/view-transitions");

afterEach(() => {
  cleanup();
  resetHold();
});

/** The kind of the form each render showed, in order: a settle must keep the form on screen (issue 2165). */
let kinds: (string | null)[] = [];

/** The form hook with the committed location and the navigator of the router (issue 2165). */
function useHarness() {
  const form = useFormAddress(true);
  const location = useLocation();
  const navigate = useNavigate();
  kinds.push(form.kind);
  return { form, location, navigate };
}

function Gated({ children }: { children: ReactNode }) {
  return <GatedRouter entry="/collection?view=plants">{children}</GatedRouter>;
}

describe("US-QS-15 a settle leaves no guard entry ahead of the form (issue 2165)", () => {
  it("US-QS-15 a settle whose guard entry is still pending keeps the form and leaves no guard entry ahead: Forward reaches the form, a second Forward does nothing (issue 2165)", async () => {
    const { result } = renderHook(useHarness, { wrapper: Gated });
    act(() => result.current.form.open("measure", "e1"));
    expect(result.current.form.kind).toBe("measure");
    // The first change pushes the guard entry, and the router holds it back: the settle runs while it is still pending.
    hold.on = true;
    act(() => result.current.form.changed(true));
    expect(hold.queued).not.toBeNull();
    kinds = [];
    act(() => result.current.form.settle());
    await releaseHold();
    // The form stayed on screen through the steps back and the push of its entry again.
    expect(kinds.length).toBeGreaterThan(0);
    expect(kinds.every((kind) => kind === "measure")).toBe(true);
    expect(result.current.form.kind).toBe("measure");
    expect(result.current.location.search).toContain("form=measure");
    expect(stateFlag(result.current.location.state, GUARD)).toBe(false);
    // Back from the form is one step to the list.
    act(() => result.current.navigate(-1));
    expect(result.current.location.search).not.toContain("form=measure");
    // Forward reaches the form on its own entry, not a guard entry.
    act(() => result.current.navigate(1));
    expect(result.current.location.search).toContain("form=measure");
    expect(stateFlag(result.current.location.state, GUARD)).toBe(false);
    // Nothing is ahead of the form: a second Forward does nothing.
    const key = result.current.location.key;
    act(() => result.current.navigate(1));
    expect(result.current.location.key).toBe(key);
    expect(stateFlag(result.current.location.state, GUARD)).toBe(false);
  });
});

describe("US-QS-15 SG-FORM-06 the guard arms from the form's own changed state, in any window (issue 3064)", () => {
  /** The form is open, saved with a guard and settled: its entry is pushed again, and that push is held back (about 200 ms under load). */
  async function openHeld() {
    const view = renderHook(useHarness, { wrapper: Gated });
    act(() => view.result.current.form.open("measure", "e1"));
    act(() => view.result.current.form.changed(true));
    expect(stateFlag(view.result.current.location.state, GUARD)).toBe(true);
    hold.on = true;
    act(() => view.result.current.form.settle());
    // The form stays on screen while the address names the list below it: the window of issue 3064.
    expect(view.result.current.form.kind).toBe("measure");
    expect(view.result.current.location.search).not.toContain("form=measure");
    expect(hold.queued).not.toBeNull();
    return view;
  }

  it("US-QS-15 a change reported while the held form waits for its entry arms the guard once the entry commits: Back asks", async () => {
    const { result } = await openHeld();
    act(() => result.current.form.changed(true));
    await releaseHold();
    await act(async () => {});
    expect(result.current.location.search).toContain("form=measure");
    expect(stateFlag(result.current.location.state, GUARD)).toBe(true);
    act(() => result.current.navigate(-1));
    expect(result.current.form.asking).toBe(true);
    expect(result.current.form.kind).toBe("measure");
  });
});

describe("US-QS-15 the router shows the entry the history is on after the first commit (issue 2162)", () => {
  afterEach(() => {
    window.history.replaceState(null, "", "/");
  });

  it("US-QS-15 a form address on a fresh page: its entries are pushed in the first commit, and the router then shows the entry the history is on, with its state", async () => {
    window.history.replaceState(null, "", "/collection?view=plants&form=measure&plant=e1");
    const seen: { key: string | null; state: unknown; kind: string | null } = {
      key: null,
      state: null,
      kind: null,
    };
    // The probe renders in the first commit with the real form hook, so its layout effect pushes the entries before the router
    // subscribes to the history (issue 2162).
    function Probe() {
      const form = useFormAddress(true);
      const location = useLocation();
      seen.key = location.key;
      seen.state = location.state;
      seen.kind = form.kind;
      return null;
    }
    render(
      <TransitionRouter>
        <Probe />
      </TransitionRouter>,
    );
    await act(async () => {});
    const entry = window.history.state as { key: string; usr: unknown };
    expect(seen.kind).toBe("measure");
    expect(seen.key).toBe(entry.key);
    expect(seen.state).toEqual(entry.usr);
  });
});
