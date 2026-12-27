// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { useEffect, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useOnline } from "@/shared/platform/browser/network";
import {
  expectInactiveOffline,
  goOffline,
  goOnline,
  OFFLINE_REASON,
  settleReact,
} from "./network-state";

// A control that reads the network state, as the offline controls of the app do (useNetworkGate).
function Probe() {
  const online = useOnline();
  return (
    <>
      <button
        type="button"
        aria-describedby="probe-reason"
        aria-disabled={online ? undefined : "true"}
      />
      <span id="probe-reason">{online ? undefined : OFFLINE_REASON}</span>
    </>
  );
}

// The control appears after an update outside act, as a question does after its load (US-QS-30).
function LateProbe() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setReady(true), 0);
    return () => clearTimeout(timer);
  }, []);
  return ready ? <Probe /> : null;
}

/** Resolves in the observer callback that runs right after the control is in the DOM, before React runs its effects. */
const controlInDom = () =>
  new Promise<void>((resolve) => {
    const observer = new MutationObserver(() => {
      if (document.querySelector("button")) {
        observer.disconnect();
        resolve();
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
  });

describe("US-QS-30 · the offline helpers", () => {
  afterEach(() => {
    goOnline();
    vi.restoreAllMocks();
    cleanup();
  });

  it("US-QS-30 · a control that appeared after an update hears the offline event once settleReact has run", async () => {
    render(<LateProbe />);
    await controlInDom();
    await settleReact();
    goOffline();
    expectInactiveOffline(screen.getByRole("button"));
    goOnline();
    expect(screen.getByRole("button").getAttribute("aria-disabled")).toBeNull();
  });
});
