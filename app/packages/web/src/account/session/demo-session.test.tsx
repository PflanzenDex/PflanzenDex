// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The sign-in service is a foreign system: UserManager is replaced; the demo sign-in runs as the app runs it (US-ACC-07).
const mgr = vi.hoisted(() => ({
  getUser: vi.fn(),
  removeUser: vi.fn(async () => undefined),
  signinCallback: vi.fn(),
  signinRedirect: vi.fn(async () => undefined),
  signinSilent: vi.fn(async () => undefined),
  signoutRedirect: vi.fn(async () => undefined),
  metadataService: { getMetadata: vi.fn(async () => ({})) },
  storeUser: vi.fn<(user: unknown) => Promise<void>>(async () => undefined),
}));
vi.mock("oidc-client-ts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("oidc-client-ts")>()),
  UserManager: class {
    settings = { authority: "http://auth/realm" };
    events = {
      addUserSignedOut: () => undefined,
      removeUserSignedOut: () => undefined,
      addSilentRenewError: () => undefined,
      removeSilentRenewError: () => undefined,
    };
    getUser = mgr.getUser;
    removeUser = mgr.removeUser;
    signinCallback = mgr.signinCallback;
    signinRedirect = mgr.signinRedirect;
    signinSilent = mgr.signinSilent;
    signoutRedirect = mgr.signoutRedirect;
    metadataService = mgr.metadataService;
    storeUser = mgr.storeUser;
  },
}));

import { DEMO_ISSUER } from "../api/demo-api";
import { useSession } from "./session";
import { MARKER } from "./session-actions";
import { page } from "./session-demo";

const demoUser = {
  access_token: "demo-token",
  expired: false,
  profile: { iss: DEMO_ISSUER, sub: "demo-anna" },
};
const expiredDemoUser = { ...demoUser, expired: true };
const account = {
  id: "1",
  email: "demo-anna@example.test",
  displayName: "Anna",
  emailConfirmed: true,
  mayShareWithFriends: false,
};
const session = {
  accessToken: "demo-token",
  tokenType: "Bearer",
  expiresAt: 1_900_000_000,
  profile: {
    sub: "demo-anna",
    email: "demo-anna@example.test",
    email_verified: true,
    name: "Anna",
  },
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

beforeEach(() => {
  mgr.getUser.mockReset();
  mgr.removeUser.mockClear();
  mgr.signinRedirect.mockClear();
  mgr.signinSilent.mockClear();
  mgr.signoutRedirect.mockClear();
  mgr.storeUser.mockClear();
  window.sessionStorage.clear();
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("demo session (US-ACC-07)", () => {
  it("US-ACC-07 an expired demo session ends at the welcome page with its hint, and no silent check at the sign-in service runs", async () => {
    mgr.getUser.mockResolvedValue(expiredDemoUser);
    const { result } = renderHook(() => useSession());
    await waitFor(() => expect(result.current.state.kind).toBe("signedOut"));
    expect(result.current.state).toMatchObject({
      kind: "signedOut",
      hint: expect.stringContaining("Die Demo ist abgelaufen"),
    });
    expect(mgr.removeUser).toHaveBeenCalled();
    expect(mgr.signinRedirect).not.toHaveBeenCalled();
    expect(mgr.signinSilent).not.toHaveBeenCalled();
  });

  it("US-QS-30 the waiting entries of an expired demo account go with its session, those of others stay", async () => {
    window.localStorage.setItem("pflanzendex.outbox:demo-anna:k1", "{}");
    window.localStorage.setItem("pflanzendex.outbox:other:k2", "{}");
    mgr.getUser.mockResolvedValue(expiredDemoUser);
    renderHook(() => useSession());
    await waitFor(() =>
      expect(window.localStorage.getItem("pflanzendex.outbox:demo-anna:k1")).toBeNull(),
    );
    expect(window.localStorage.getItem("pflanzendex.outbox:other:k2")).toBe("{}");
  });

  it("US-ACC-07 signing out a demo session removes its sign-in here and reloads the page, without the sign-in service", async () => {
    mgr.getUser.mockResolvedValue(demoUser);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json(200, account)),
    );
    const reload = vi.spyOn(page, "reload").mockImplementation(() => undefined);
    const { result } = renderHook(() => useSession());
    await waitFor(() => expect(result.current.state.kind).toBe("signedIn"));

    act(() => result.current.signOut());
    await waitFor(() => expect(reload).toHaveBeenCalledOnce());
    expect(mgr.removeUser).toHaveBeenCalled();
    expect(mgr.signoutRedirect).not.toHaveBeenCalled();
    expect(window.sessionStorage.getItem(MARKER)).toBe("1");
  });

  it("US-ACC-07 Demo ausprobieren keeps the demo session as the sign-in of this device and starts the page again", async () => {
    window.sessionStorage.setItem(MARKER, "1");
    mgr.getUser.mockResolvedValue(undefined);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json(200, session)),
    );
    const reload = vi.spyOn(page, "reload").mockImplementation(() => undefined);
    const { result } = renderHook(() => useSession());
    await waitFor(() => expect(result.current.state.kind).toBe("signedOut"));

    act(() => result.current.demoSignIn());
    await waitFor(() => expect(reload).toHaveBeenCalledOnce());
    const stored = mgr.storeUser.mock.calls[0]?.[0] as {
      access_token: string;
      profile: { iss: string };
    };
    expect(stored.access_token).toBe("demo-token");
    expect(stored.profile.iss).toBe(DEMO_ISSUER);
    expect(window.sessionStorage.getItem(MARKER)).toBeNull();
  });

  it("US-ACC-07 a demo start that the server refuses says so on the welcome page and keeps the button for another try", async () => {
    window.sessionStorage.setItem(MARKER, "1");
    mgr.getUser.mockResolvedValue(undefined);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json(403, {})),
    );
    const reload = vi.spyOn(page, "reload").mockImplementation(() => undefined);
    const { result } = renderHook(() => useSession());
    await waitFor(() => expect(result.current.state.kind).toBe("signedOut"));

    act(() => result.current.demoSignIn());
    await waitFor(() =>
      expect(result.current.state).toMatchObject({
        kind: "signedOut",
        error: expect.stringContaining("Die Demo startet gerade nicht"),
      }),
    );
    expect(reload).not.toHaveBeenCalled();
    expect(mgr.storeUser).not.toHaveBeenCalled();
  });
});
