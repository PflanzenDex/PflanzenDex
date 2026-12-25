// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router";

// The sign-in service is a foreign system: UserManager is replaced, the app runs for real.
const mgr = vi.hoisted(() => ({
  getUser: vi.fn(),
  signinSilent: vi.fn(async () => undefined),
}));
vi.mock("oidc-client-ts", () => ({
  WebStorageStateStore: vi.fn(),
  UserManager: class {
    settings = { authority: "http://auth/realm" };
    metadataService = { getMetadata: async () => ({}) };
    events = {
      addUserSignedOut: () => undefined,
      removeUserSignedOut: () => undefined,
      addSilentRenewError: () => undefined,
      removeSilentRenewError: () => undefined,
    };
    getUser = mgr.getUser;
    removeUser = vi.fn(async () => undefined);
    signinRedirect = vi.fn(async () => undefined);
    signinSilent = mgr.signinSilent;
  },
}));

import { App } from "./app";

const KEEPER = { access_token: "tok", expired: false, profile: { sub: "keeper" } };
const KEEPER_KEY = "oidc.user:http://auth/realm:pflanzendex-web";
const LABEL = "Messung von „Monstera“ eingetragen (Höhe 12 cm).";
const NAMED = "Messung von „Monstera“ eingetragen (Höhe 12 cm)";

const keptSignIn = (secondsLeft: number) =>
  window.localStorage.setItem(
    KEEPER_KEY,
    JSON.stringify({ ...KEEPER, expires_at: Math.floor(Date.now() / 1000) + secondsLeft }),
  );
const waitsFor = (sub: string, label = LABEL) =>
  window.localStorage.setItem(
    `pflanzendex.outbox:${sub}:k-${sub}`,
    JSON.stringify({
      v: 1,
      at: Date.now(),
      label,
      request: { method: "POST", url: "http://api/x", body: {}, key: `k-${sub}` },
    }),
  );
const online = (state: boolean) => vi.spyOn(navigator, "onLine", "get").mockReturnValue(state);
const renderApp = () =>
  render(
    <MemoryRouter initialEntries={["/"]}>
      <App />
    </MemoryRouter>,
  );

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  mgr.getUser.mockReset().mockResolvedValue(KEEPER);
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async () => {
      throw new TypeError("Failed to fetch");
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("US-QS-30 a start without network names what waits on the device", () => {
  it("US-QS-30 inside the frame of a signed-in device", async () => {
    keptSignIn(3600);
    waitsFor("keeper");
    online(false);
    const { container } = renderApp();
    expect((await screen.findByRole("alert")).textContent).toContain("Keine Verbindung.");
    expect(
      await screen.findByText(
        `Du bist offline. Wird gesendet, sobald du wieder online bist: ${NAMED}.`,
      ),
    ).toBeTruthy();
    expect(container.querySelector("[data-start-bar]")).not.toBeNull();
  });

  it("US-QS-30 and with a sign-in whose token ran out", async () => {
    keptSignIn(-3600);
    mgr.getUser.mockResolvedValue({ ...KEEPER, expired: true });
    waitsFor("keeper");
    online(false);
    renderApp();
    expect(
      await screen.findByText(
        `Du bist offline. Wird gesendet, sobald du wieder online bist: ${NAMED}.`,
      ),
    ).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain("Keine Verbindung.");
  });

  it("US-QS-30 with a network but no server it does not promise a retry of its own", async () => {
    keptSignIn(3600);
    waitsFor("keeper");
    online(true);
    renderApp();
    expect(
      await screen.findByText(
        `Noch nicht gesendet: ${NAMED}. Wird gesendet, sobald die App wieder verbunden ist.`,
      ),
    ).toBeTruthy();
  });

  it("US-QS-30 the entries of another account are not named", async () => {
    keptSignIn(3600);
    waitsFor("someone-else");
    online(false);
    renderApp();
    await screen.findByRole("alert");
    await new Promise((done) => setTimeout(done, 50));
    expect(screen.queryByText(/Monstera/)).toBeNull();
  });
});

describe("US-QS-30 the start renews nothing by itself", () => {
  it("US-QS-30 an expired sign-in is not renewed while the app opens", async () => {
    // A renewal at the mount could answer after another keeper's return was stored and put the earlier sign-in back.
    mgr.signinSilent.mockClear();
    keptSignIn(-3600);
    mgr.getUser.mockResolvedValue({ ...KEEPER, expired: true });
    online(true);
    renderApp();
    await new Promise((done) => setTimeout(done, 100));
    expect(mgr.signinSilent).not.toHaveBeenCalled();
  });
});
