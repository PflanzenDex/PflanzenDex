// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The sign-in service is a foreign system: UserManager is replaced, the session logic of the app runs for real.
const mgr = vi.hoisted(() => {
  const handler: Record<string, ((error?: unknown) => void)[]> = {};
  return {
    handler,
    getUser: vi.fn(),
    signinSilent: vi.fn<() => Promise<unknown>>(),
    signoutRedirect: vi.fn<() => Promise<void>>(),
    signinRedirect: vi.fn<(options: unknown) => Promise<void>>(),
  };
});
vi.mock("oidc-client-ts", () => ({
  WebStorageStateStore: vi.fn(),
  UserManager: class {
    settings = { authority: "http://auth/realm" };
    events = {
      addUserSignedOut: (f: () => void) => (mgr.handler["source"] ??= []).push(f),
      removeUserSignedOut: () => undefined,
      addSilentRenewError: (f: (error?: unknown) => void) => (mgr.handler["renew"] ??= []).push(f),
      removeSilentRenewError: () => undefined,
    };
    getUser = mgr.getUser;
    removeUser = vi.fn(async () => undefined);
    signinSilent = mgr.signinSilent;
    signoutRedirect = mgr.signoutRedirect;
    signinRedirect = mgr.signinRedirect;
    metadataService = { getMetadata: vi.fn(async () => ({})) };
  },
}));

import { leaving } from "@/shared/platform/outbox/leaving";
import { useSession } from "./session";

const account = { id: "1", email: "lena@example.test", displayName: "Lena" };
const keeper = { access_token: "tok", expired: false, profile: { sub: "keeper" } };
const expired = { ...keeper, access_token: "old", expired: true };
// The library's error of a refused request (renewal.ts reads the same marker).
const refused = Object.assign(new Error("Token is not active"), {
  name: "ErrorResponse",
  error: "invalid_grant",
});
const networkDown = new TypeError("Failed to fetch");

const online = (state: boolean) => vi.spyOn(navigator, "onLine", "get").mockReturnValue(state);

async function signedIn() {
  const hook = renderHook(() => useSession());
  await waitFor(() => expect(hook.result.current.state.kind).toBe("signedIn"));
  return hook;
}

const renewalFails = (error: unknown) => act(() => mgr.handler["renew"]?.forEach((f) => f(error)));

beforeEach(() => {
  mgr.getUser.mockReset().mockResolvedValue(keeper);
  mgr.signinSilent.mockReset();
  mgr.handler["renew"] = [];
  window.sessionStorage.clear();
  window.sessionStorage.setItem("pflanzendex.silent_tried", "1");
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async () => new Response(JSON.stringify(account), { status: 200 })),
  );
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("US-QS-30 the session without a network", () => {
  it("US-QS-30 a silent renewal that fails while offline keeps the session", async () => {
    const { result } = await signedIn();
    online(false);
    renewalFails(new Error("any"));
    expect(result.current.state.kind).toBe("signedIn");
  });

  it("US-QS-30 a silent renewal that cannot reach the sign-in service keeps the session", async () => {
    const { result } = await signedIn();
    renewalFails(networkDown);
    renewalFails(Object.assign(new Error("Network timed out"), { name: "ErrorTimeout" }));
    expect(result.current.state.kind).toBe("signedIn");
  });

  it("US-QS-30 a refused renewal still ends the session", async () => {
    const { result } = await signedIn();
    renewalFails(refused);
    expect(result.current.state).toMatchObject({ kind: "signedOut" });
  });

  it("US-QS-30 an expired access token is renewed silently when it is asked for, and the new one is used", async () => {
    const { result } = await signedIn();
    mgr.getUser.mockResolvedValue(expired);
    mgr.signinSilent.mockResolvedValue({ ...keeper, access_token: "new" });
    await expect(result.current.token()).resolves.toBe("new");
    expect(mgr.signinSilent).toHaveBeenCalledTimes(1);
  });

  it("US-QS-30 a renewal that cannot be reached keeps the session and the old token", async () => {
    const { result } = await signedIn();
    mgr.getUser.mockResolvedValue(expired);
    mgr.signinSilent.mockRejectedValue(networkDown);
    await act(async () => {
      await expect(result.current.token()).resolves.toBe("old");
    });
    expect(result.current.state.kind).toBe("signedIn");
  });

  it("US-QS-30 a renewal refused when the token is asked for ends the session, and no token is given", async () => {
    const { result } = await signedIn();
    mgr.getUser.mockResolvedValue(expired);
    mgr.signinSilent.mockRejectedValue(refused);
    await act(async () => {
      await expect(result.current.token()).resolves.toBeUndefined();
    });
    expect(result.current.state).toMatchObject({ kind: "signedOut" });
  });
});

const networkBack = () => {
  online(true);
  act(() => void window.dispatchEvent(new Event("online")));
};

describe("US-QS-30 a start without network", () => {
  beforeEach(() => {
    mgr.signinRedirect.mockReset().mockResolvedValue(undefined);
  });

  it("US-QS-30 runs again by itself once the network returns", async () => {
    online(false);
    vi.mocked(fetch).mockRejectedValueOnce(networkDown);
    const { result } = renderHook(() => useSession());
    await waitFor(() => expect(result.current.state.kind).toBe("error"));
    networkBack();
    await waitFor(() => expect(result.current.state.kind).toBe("signedIn"));
  });

  it("US-QS-30 with a kept sign-in whose token ran out it is no sign-out, and the sign-in is checked once the network returns", async () => {
    window.sessionStorage.clear();
    online(false);
    mgr.getUser.mockResolvedValue(expired);
    const { result } = renderHook(() => useSession());
    await waitFor(() => expect(result.current.state.kind).toBe("error"));
    expect(result.current.state).toHaveProperty(
      "text",
      expect.stringContaining("Keine Verbindung"),
    );
    expect(mgr.signinRedirect).not.toHaveBeenCalled();
    networkBack();
    await waitFor(() => expect(mgr.signinRedirect).toHaveBeenCalledTimes(1));
    expect(mgr.signinRedirect.mock.calls[0]?.[0]).toMatchObject({ prompt: "none" });
  });

  it("US-QS-30 a signed-in app is not started again when the network returns", async () => {
    const { result } = await signedIn();
    const loads = vi.mocked(fetch).mock.calls.length;
    networkBack();
    expect(result.current.state.kind).toBe("signedIn");
    expect(vi.mocked(fetch).mock.calls).toHaveLength(loads);
  });
});

describe("US-QS-30 signing out drops what waits only once the session has left", () => {
  const dropped = vi.fn();
  beforeEach(() => {
    dropped.mockReset();
    mgr.signoutRedirect.mockReset().mockResolvedValue(undefined);
    // The stored sign-in of the keeper, so the tab's account check lets the request out (US-QS-07).
    window.localStorage.setItem(
      "oidc.user:http://auth/realm:pflanzendex-web",
      JSON.stringify(keeper),
    );
    leaving.drop = dropped;
  });
  afterEach(() => window.localStorage.clear());

  it("US-QS-30 a sign-out drops them", async () => {
    const { result } = await signedIn();
    act(() => result.current.signOut());
    await waitFor(() => expect(dropped).toHaveBeenCalledTimes(1));
  });

  it("US-QS-30 a sign-out that fails keeps them", async () => {
    mgr.signoutRedirect.mockRejectedValue(networkDown);
    const { result } = await signedIn();
    act(() => result.current.signOut());
    await waitFor(() => expect(result.current.state).toHaveProperty("error"));
    expect(dropped).not.toHaveBeenCalled();
  });

  it("US-QS-30 signing out everywhere drops them", async () => {
    const { result } = await signedIn();
    await act(() => result.current.everywhereSignOut());
    expect(result.current.state.kind).toBe("signedOut");
    expect(dropped).toHaveBeenCalledTimes(1);
  });

  it("US-QS-30 a failed sign-out everywhere keeps them, and a later plain return does not take them", async () => {
    const { result } = await signedIn();
    vi.mocked(fetch).mockRejectedValue(networkDown);
    await act(() => result.current.everywhereSignOut());
    expect(result.current.state.kind).toBe("signedIn");
    expect(dropped).not.toHaveBeenCalled();
    expect(leaving.drop).toBeUndefined();
  });

  it("US-QS-30 a failed sign-out leaves nothing for a later action", async () => {
    mgr.signoutRedirect.mockRejectedValue(networkDown);
    const { result } = await signedIn();
    act(() => result.current.signOut());
    await waitFor(() => expect(result.current.state).toHaveProperty("error"));
    expect(leaving.drop).toBeUndefined();
  });

  it("US-QS-30 a sign-out press ignored during a switch of accounts leaves nothing, and the switch drops nothing", async () => {
    leaving.drop = undefined;
    mgr.signoutRedirect.mockReturnValue(new Promise<void>(() => undefined));
    const { result } = await signedIn();
    act(() => result.current.switchAccount());
    await waitFor(() => expect(mgr.signoutRedirect).toHaveBeenCalled());
    leaving.drop = dropped;
    act(() => result.current.signOut());
    expect(leaving.drop).toBeUndefined();
    window.dispatchEvent(new Event("pagehide"));
    expect(dropped).not.toHaveBeenCalled();
  });

  it("US-QS-30 a switch of accounts never drops what waits, also with something left in the slot", async () => {
    const { result } = await signedIn();
    act(() => result.current.switchAccount());
    await waitFor(() => expect(mgr.signoutRedirect).toHaveBeenCalled());
    window.dispatchEvent(new Event("pagehide"));
    expect(dropped).not.toHaveBeenCalled();
  });
});
