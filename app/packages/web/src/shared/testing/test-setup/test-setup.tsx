// Vitest setup: every `render` of a page gets the data layer (one fresh query client per render, no retries), so pages
// are tested the way app/main.tsx runs them without each test repeating the provider. There is no toast provider: results
// show in place and are said by the live region (SG-FEED-01, US-QS-32).
import { QueryClientProvider } from "@tanstack/react-query";
import { configure } from "@testing-library/dom";
import type { ReactNode } from "react";
import { afterAll, afterEach, vi } from "vitest";
import { installConsoleGuard } from "../../../../../../tools/check/quality/console-guard/console-guard.mjs";
import { createQueryClient } from "../../data";
import { clearPhotoCache } from "../../platform/browser/use-stored-photo";
import { forgetPlace } from "../../platform/routing/place-memory/place-store";
import { setViewportWidth } from "../viewport-mock";

// A test that prints an unexpected console.error or console.warn fails (US-QG-07, issue 1629). First hook of the file: Vitest
// runs the hooks after a test in reverse order, so what the cleanup of a test prints counts too.
installConsoleGuard({ afterEach, afterAll });

// Loaded photos are cached by their request address (NFR-12): a test must not get the picture of an earlier test.
afterEach(() => clearPhotoCache());

// A start from "/" restores the place the keeper left (US-QS-32): a test must not start where an earlier test of the file ended.
// A test of the restore stores its own place first.
afterEach(() => forgetPlace());

vi.mock("@testing-library/react", async (importOriginal) => {
  const rtl = await importOriginal<typeof import("@testing-library/react")>();
  // One client per `render` call: it must survive re-renders, or the cache would vanish with each state change.
  const wrap = (Outer?: (p: { children: ReactNode }) => ReactNode) => {
    const client = createQueryClient();
    return ({ children }: { children: ReactNode }) => {
      const inner = Outer ? <Outer>{children}</Outer> : children;
      return <QueryClientProvider client={client}>{inner}</QueryClientProvider>;
    };
  };
  return {
    ...rtl,
    render: (ui: ReactNode, options?: Parameters<typeof rtl.render>[1]) =>
      rtl.render(ui, { ...options, wrapper: wrap(options?.wrapper as never) } as never),
    renderHook: (hook: never, options?: Parameters<typeof rtl.renderHook>[1]) =>
      rtl.renderHook(hook, { ...options, wrapper: wrap(options?.wrapper as never) } as never),
  };
});

// `findBy*` and `waitFor` give up after 1 s by default. Under machine load (two `make ci` at once) a render that takes
// 0.2 s alone needs more than that, which failed correct tests (#200). A longer wait costs nothing when the element
// appears at once and still fails when it never does; it stays below the 5 s test timeout.
configure({ asyncUtilTimeout: 4000 });

// Every request first loads the account check of the tab as its own chunk (US-QS-07). In a test file, the first load of
// that chunk took about 4 s on a busy machine, inside the wait of the first `findBy*`, and failed correct tests (#2877).
// Loaded here, the cost stays out of the tests. A test that needs another copy of the chunk resets the modules itself.
await import("../../data/write-action/tab-account/tab-account");

// The layers and the paged tiles read the breakpoints, so a phone-sized viewport is the default. Since 31.1 jsdom has a
// `matchMedia` of its own that answers for a window 1024 px wide, so the setup replaces it always. A test that needs
// another width calls `setViewportWidth` itself.
if (typeof window !== "undefined") setViewportWidth(360);

// The bottom sheet (Vaul) and the swipe gestures capture the pointer. Since 31.1 jsdom has pointer capture, but its
// simulated pointer is never active, so every call throws `NotFoundError`: the setup replaces it always.
if (typeof Element !== "undefined") {
  Element.prototype.setPointerCapture = () => undefined;
  Element.prototype.releasePointerCapture = () => undefined;
  Element.prototype.hasPointerCapture = () => false;
}

// jsdom runs no CSS animations, so `animationend` never fires. Since jsdom 31 its computed style applies the animation
// rules of the page (Vaul's `[data-state=closed]{animation-name:slideToBottom}`, `fadeOut`), and Radix Presence keeps a
// closing sheet or dialog mounted until that animation ends: every layer closed by Escape or Back stayed open. The
// computed style reports no animation, as a finished one; `holdSheetExit` (shared/testing/sheet-exit) names the sheet's
// animation on top of this for the tests that hold an exit.
if (typeof window !== "undefined") {
  const computed = window.getComputedStyle.bind(window);
  window.getComputedStyle = (element: Element, pseudo?: string | null) =>
    new Proxy(computed(element, pseudo), {
      get(target, prop) {
        if (prop === "animationName") return "none";
        const value = Reflect.get(target, prop, target);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
}
