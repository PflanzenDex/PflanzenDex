// @vitest-environment jsdom
import { renderHook, waitFor } from "@testing-library/react";
import type { User, UserManager } from "oidc-client-ts";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEMO_ISSUER,
  demoOffered,
  isDemoUser,
  keepDemoSession,
  refuseDemoRenewal,
  startDemo,
  useDemoOffered,
  type DemoSession,
} from "./demo-api";
import { endsSession } from "./renewal";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const session: DemoSession = {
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

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("demo account (US-ACC-07)", () => {
  it("US-ACC-07 the welcome page offers the demo only when the server answers enabled", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => json(200, { enabled: true }));
    expect(await demoOffered("http://api", fetchFn)).toBe(true);
    expect(fetchFn).toHaveBeenCalledWith("http://api/demo");

    expect(await demoOffered("http://api", async () => json(404, {}))).toBe(false);
    expect(await demoOffered("http://api", async () => json(200, { enabled: false }))).toBe(false);
    expect(await demoOffered("http://api", async () => json(200, { enabled: "yes" }))).toBe(false);
    expect(
      await demoOffered("http://api", async () => {
        throw new TypeError("network");
      }),
    ).toBe(false);
  });

  it("US-ACC-07 useDemoOffered asks the server and shows the button once the answer says enabled", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () => json(200, { enabled: true })),
    );
    const { result } = renderHook(() => useDemoOffered());
    await waitFor(() => expect(result.current).toBe(true));
  });

  it("US-ACC-07 one tap starts a demo session at POST /demo/session", async () => {
    const fetchFn = vi.fn<typeof fetch>(async () => json(200, session));
    expect(await startDemo("http://api", fetchFn)).toEqual(session);
    expect(fetchFn).toHaveBeenCalledWith("http://api/demo/session", { method: "POST" });
  });

  it("US-ACC-07 a refused demo start throws, so the welcome page can say it failed", async () => {
    await expect(startDemo("http://api", async () => json(403, {}))).rejects.toThrow(
      "demo session refused: 403",
    );
  });

  it("US-ACC-07 the demo session is kept as the sign-in of this device, with the demo issuer", async () => {
    const mgr = { storeUser: vi.fn<(user: User) => Promise<void>>(async () => undefined) };
    await keepDemoSession(mgr as unknown as UserManager, session);
    const stored = mgr.storeUser.mock.calls[0]?.[0] as User;
    expect(stored.access_token).toBe("demo-token");
    expect(stored.expires_at).toBe(session.expiresAt);
    expect(stored.profile.sub).toBe("demo-anna");
    expect(stored.profile.iss).toBe(DEMO_ISSUER);
    expect(isDemoUser(stored)).toBe(true);
  });

  it("US-ACC-07 only the demo issuer marks a demo session; a sign-in without a profile is no demo", () => {
    expect(isDemoUser({ profile: { iss: DEMO_ISSUER } })).toBe(true);
    expect(isDemoUser({ profile: { iss: "http://auth/realm" } })).toBe(false);
    expect(isDemoUser({})).toBe(false);
  });

  it("US-ACC-07 a demo session is never renewed at the sign-in service: it is removed here and the renewal fails", async () => {
    const mgr = {
      getUser: vi.fn(async () => ({ profile: { iss: DEMO_ISSUER } })),
      removeUser: vi.fn(async () => undefined),
    };
    const renew = vi.fn<UserManager["signinSilent"]>(async () => null);
    const wrapped = refuseDemoRenewal(mgr as unknown as UserManager, renew);
    await expect(wrapped()).rejects.toThrow("demo_session_ends");
    expect(renew).not.toHaveBeenCalled();
    expect(mgr.removeUser).toHaveBeenCalledOnce();
  });

  it("US-ACC-07 the end of a demo session is a session end for the renewal, not a failure to reach the service (issue 3343)", async () => {
    const mgr = {
      getUser: vi.fn(async () => ({ profile: { iss: DEMO_ISSUER } })),
      removeUser: vi.fn(async () => undefined),
    };
    const wrapped = refuseDemoRenewal(
      mgr as unknown as UserManager,
      vi.fn<UserManager["signinSilent"]>(async () => null),
    );
    const failure = await wrapped().catch((e: unknown) => e);
    expect(endsSession(failure)).toBe(true);
  });

  it("US-QS-30 a demo that ends in an open tab drops what waited for it, and nothing of another account", async () => {
    window.localStorage.clear();
    const item = JSON.stringify({ v: 1, at: 1, request: { url: "/a", method: "POST", key: "k" } });
    window.localStorage.setItem("pflanzendex.outbox:demo-anna:k", item);
    window.localStorage.setItem("pflanzendex.outbox:other:k", item);
    const mgr = {
      getUser: vi.fn(async () => ({ profile: { iss: DEMO_ISSUER, sub: "demo-anna" } })),
      removeUser: vi.fn(async () => undefined),
    };
    const wrapped = refuseDemoRenewal(mgr as unknown as UserManager, vi.fn());
    await expect(wrapped()).rejects.toThrow("demo_session_ends");
    await vi.waitFor(() => {
      expect(window.localStorage.getItem("pflanzendex.outbox:demo-anna:k")).toBeNull();
    });
    expect(window.localStorage.getItem("pflanzendex.outbox:other:k")).not.toBeNull();
    window.localStorage.clear();
  });

  it("US-ACC-07 a Keycloak sign-in keeps its renewal unchanged", async () => {
    const mgr = {
      getUser: vi.fn(async () => ({ profile: { iss: "http://auth/realm" } })),
      removeUser: vi.fn(async () => undefined),
    };
    const renewed = { access_token: "new" } as unknown as User;
    const renew = vi.fn<UserManager["signinSilent"]>(async () => renewed);
    const wrapped = refuseDemoRenewal(mgr as unknown as UserManager, renew);
    expect(await wrapped({ silentRequestTimeoutInSeconds: 5 })).toBe(renewed);
    expect(renew).toHaveBeenCalledWith({ silentRequestTimeoutInSeconds: 5 });
    expect(mgr.removeUser).not.toHaveBeenCalled();
  });
});
