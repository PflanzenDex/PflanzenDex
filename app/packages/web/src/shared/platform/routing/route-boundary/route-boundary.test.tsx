// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { lazyPage } from "@/shared/platform/routing/lazy-page/lazy-page";
import { preloadPages } from "@/shared/platform/routing/lazy-page/preload";
import { captureExpectedErrors } from "@/shared/testing/test-setup/expected-errors";
import { RouteBoundary } from "./route-boundary";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("US-QS-07 · DS-08 lazyPage and RouteBoundary", () => {
  it("US-QS-07 · DS-08 shows one loading status until the chunk is there, then the page with its props", async () => {
    let release: (c: { default: (p: { title: string }) => React.ReactElement }) => void = () =>
      undefined;
    const Page = lazyPage<(p: { title: string }) => React.ReactElement>(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    render(
      <RouteBoundary resetKey="a">
        <Page title="Meine Sammlung" />
      </RouteBoundary>,
    );
    // The skeleton shows after the delay (US-QS-14, DS-57, issue 1697), exactly once.
    expect(await screen.findByRole("status")).toBeTruthy();
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(screen.getByText("Lädt …")).toBeTruthy();
    release({ default: (p) => <h1>{p.title}</h1> });
    expect(await screen.findByRole("heading", { name: "Meine Sammlung" })).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("US-QS-14 issue 1697 · a page that arrives within the delay shows no skeleton and no status", async () => {
    let release: (c: { default: (p: { title: string }) => React.ReactElement }) => void = () =>
      undefined;
    const Page = lazyPage<(p: { title: string }) => React.ReactElement>(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    render(
      <RouteBoundary resetKey="a">
        <Page title="Schnell" />
      </RouteBoundary>,
    );
    release({ default: (p) => <h1>{p.title}</h1> });
    expect(await screen.findByRole("heading", { name: "Schnell" })).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("US-QS-14 · issue 1097 a destination is named while its chunk loads, and its page's heading replaces the name", async () => {
    let release: (c: { default: () => React.ReactElement }) => void = () => undefined;
    const Page = lazyPage<() => React.ReactElement>(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    render(
      <RouteBoundary resetKey="/friends" heading="Freunde">
        <Page />
      </RouteBoundary>,
    );
    // The name stands at once; only the blocks wait for the delay (US-QS-14, DS-57, issue 1697).
    expect(screen.getByRole("heading", { level: 1, name: "Freunde" })).toBeTruthy();
    expect(await screen.findByRole("status")).toBeTruthy();
    release({ default: () => <h1>Freunde</h1> });
    await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
    const headings = screen.getAllByRole("heading", { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0]?.hasAttribute("data-route-fallback")).toBe(false);
  });

  it("US-QS-07 · DS-08 a failed chunk shows an error with 'Erneut versuchen' that loads it again, never a blank page", async () => {
    const errors = captureExpectedErrors("Failed to fetch dynamically imported module");
    let attempts = 0;
    const Page = lazyPage(async () => {
      attempts += 1;
      // The first request and the one that follows by itself (issue 3160).
      if (attempts <= 2) throw new Error("Failed to fetch dynamically imported module");
      return { default: () => <h1>Geladen</h1> };
    });
    render(
      <RouteBoundary resetKey="a">
        <Page />
      </RouteBoundary>,
    );
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Die Seite konnte nicht geladen werden");
    expect(alert.textContent).not.toContain("Failed to fetch");
    errors.expectBoundaryLogged();
    await userEvent.click(screen.getByRole("button", { name: "Erneut versuchen" }));
    expect(await screen.findByRole("heading", { name: "Geladen" })).toBeTruthy();
    expect(attempts).toBe(3);
  });

  it("US-QS-07 · DS-11 a failed chunk while offline says that the device is offline", async () => {
    const errors = captureExpectedErrors("offline");
    const online = vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
    const Page = lazyPage(async () => {
      throw new Error("offline");
    });
    render(
      <RouteBoundary resetKey="a">
        <Page />
      </RouteBoundary>,
    );
    expect((await screen.findByRole("alert")).textContent).toContain("offline");
    errors.expectBoundaryLogged();
    online.mockRestore();
  });

  it("US-QS-07 · DS-08 leaving a failed page by navigating clears the error", async () => {
    const errors = captureExpectedErrors("broken chunk");
    const Broken = lazyPage(async () => {
      throw new Error("broken chunk");
    });
    const { rerender } = render(
      <RouteBoundary resetKey="a">
        <Broken />
      </RouteBoundary>,
    );
    await screen.findByRole("alert");
    errors.expectBoundaryLogged();
    rerender(
      <RouteBoundary resetKey="b">
        <p>Andere Seite</p>
      </RouteBoundary>,
    );
    expect(screen.getByText("Andere Seite")).toBeTruthy();
  });

  it("US-QS-07 a destination whose chunk is in hand renders its content without a fallback (issue 1645)", async () => {
    const Page = lazyPage<(p: { title: string }) => React.ReactElement>(async () => ({
      default: (p) => <h1>{p.title}</h1>,
    }));
    await Page.load();
    render(
      <RouteBoundary resetKey="a">
        <Page title="Meine Sammlung" />
      </RouteBoundary>,
    );
    // The first commit already holds the page: a fallback would start React's hold of about 300 ms on the reveal.
    expect(screen.getByRole("heading", { name: "Meine Sammlung" })).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("US-QS-07 · DS-08 a chunk that fails to preload still shows the error with retry when its route opens (issue 1645)", async () => {
    const errors = captureExpectedErrors("Failed to fetch dynamically imported module");
    let attempts = 0;
    const Page = lazyPage(async () => {
      attempts += 1;
      if (attempts <= 2) throw new Error("Failed to fetch dynamically imported module");
      return { default: () => <h1>Geladen</h1> };
    });
    // The preload stays quiet (its request is shared, not lost); the route that opens shows the error (P-10).
    preloadPages([Page]);
    await vi.waitFor(() => expect(attempts).toBe(1));
    render(
      <RouteBoundary resetKey="a">
        <Page />
      </RouteBoundary>,
    );
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Die Seite konnte nicht geladen werden");
    errors.expectBoundaryLogged();
    await userEvent.click(screen.getByRole("button", { name: "Erneut versuchen" }));
    expect(await screen.findByRole("heading", { name: "Geladen" })).toBeTruthy();
    expect(attempts).toBe(3);
  });
});
