// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  KeeperStyleQuestion,
  OperatorPage,
  OperatorSectionPage,
  ProfilePage,
  SettingsPage,
} from "@/account";
import type { AnyComponent } from "@/shared/platform/routing/lazy-page/lazy-page";
import { RouteBoundary } from "@/shared/platform/routing/route-boundary/route-boundary";
import { captureExpectedErrors } from "@/shared/testing/test-setup/expected-errors";

// The code of a page is requested in two steps: the list of loaders, then the page. A stub stands for each page, and
// reading it fails as often as the test says, like a request for its chunk that breaks off.
const net = vi.hoisted(() => {
  const state = { failures: 0, listFailures: 0 };
  const page = (name: string) => {
    if (state.failures > 0) {
      state.failures -= 1;
      throw new TypeError("Failed to fetch dynamically imported module");
    }
    return () => name;
  };
  return { state, page };
});

// The list of loaders itself: its import fails as often as the test says. The first test that asks for it must be the one
// for this step, because a module that has arrived is not requested again.
vi.mock("./account-pages", async (importOriginal) => {
  if (net.state.listFailures > 0) {
    net.state.listFailures -= 1;
    throw new TypeError("Failed to fetch dynamically imported module");
  }
  return importOriginal();
});
vi.mock("../settings-page/settings-page", () => ({
  get SettingsPage() {
    return net.page("stub settings");
  },
}));
vi.mock("../profile-page/profile-page", () => ({
  get ProfilePage() {
    return net.page("stub profile");
  },
}));
vi.mock("../settings-page/keeper-style/keeper-style", () => ({
  get KeeperStyleQuestion() {
    return net.page("stub keeper style");
  },
}));
vi.mock("../operator/operator-page/operator-page", () => ({
  get OperatorPage() {
    return net.page("stub operator");
  },
}));
vi.mock("../operator/operator-section/operator-section", () => ({
  get OperatorSectionPage() {
    return net.page("stub operator section");
  },
}));

afterEach(() => {
  cleanup();
  net.state.failures = 0;
  net.state.listFailures = 0;
});

describe("US-QS-07 · DS-08 the pages of Konto and Betreiber", () => {
  it("US-QS-07 · DS-08 · P-10 stub settings: a failed list of loaders, then a failed page chunk, each offer retry", async () => {
    // Vitest wraps the error of the list; ours is its cause, which the capture reads too.
    const errors = captureExpectedErrors("Failed to fetch dynamically imported module");
    // Each step fails twice: the first request and the one that follows by itself (issue 3160).
    net.state.listFailures = 2;
    net.state.failures = 2;
    const Page: AnyComponent = SettingsPage; // the stub reads no props
    render(
      <RouteBoundary resetKey="a">
        <Page />
      </RouteBoundary>,
    );
    const failedShown = async () => {
      expect((await screen.findByRole("alert")).textContent).toContain(
        "Die Seite konnte nicht geladen werden",
      );
      errors.expectBoundaryLogged();
    };
    await failedShown();
    // The list failed, the page was not asked for yet.
    expect(net.state).toEqual({ listFailures: 0, failures: 2 });
    await userEvent.click(screen.getByRole("button", { name: "Erneut versuchen" }));
    await waitFor(() => expect(net.state.failures).toBe(0));
    await failedShown();
    await userEvent.click(screen.getByRole("button", { name: "Erneut versuchen" }));
    expect(await screen.findByText("stub settings")).toBeTruthy();
  });

  it.each<[string, AnyComponent]>([
    ["stub profile", ProfilePage],
    ["stub keeper style", KeeperStyleQuestion],
    ["stub operator", OperatorPage],
    ["stub operator section", OperatorSectionPage],
  ])(
    "US-QS-07 · DS-08 · P-10 %s: a failed chunk shows the message with retry, and retry loads the page",
    async (name, Page) => {
      const errors = captureExpectedErrors("Failed to fetch dynamically imported module");
      // The first request and the one that follows by itself (issue 3160).
      net.state.failures = 2;
      render(
        <RouteBoundary resetKey="a">
          <Page />
        </RouteBoundary>,
      );
      const alert = await screen.findByRole("alert");
      expect(alert.textContent).toContain("Die Seite konnte nicht geladen werden");
      errors.expectBoundaryLogged();
      await userEvent.click(screen.getByRole("button", { name: "Erneut versuchen" }));
      expect(await screen.findByText(name)).toBeTruthy();
    },
  );
});
