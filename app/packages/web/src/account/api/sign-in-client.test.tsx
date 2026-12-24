// @vitest-environment jsdom
// US-BES-17 (issue 1823): after the return from the sign-in the router shows the address the person was at, with the
// layer or form of its query, and not the callback's address with the sign-in parameters.
import { render, screen, waitFor } from "@testing-library/react";
import {
  User,
  UserManager as RealUserManager,
  WebStorageStateStore,
  type UserManager,
} from "oidc-client-ts";
import { useLocation } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { TransitionRouter } from "@/shared/platform/routing/route-transition/transition-router/transition-router";
import { processReturn } from "./sign-in-client";

// The transition logic loads lazily (DS-08). Loaded before the tests, no load is still running when a test ends and reaches
// the teardown of the file (issue 3099).
await import("@/shared/platform/routing/route-transition/view-transitions");

function Probe() {
  const location = useLocation();
  return <p data-testid="router-address">{location.pathname + location.search}</p>;
}

describe("US-BES-17 the router follows the restored address (issue 1823)", () => {
  it("US-BES-17 after the return to a form address the router has the form's query and no sign-in parameter", async () => {
    window.history.replaceState({}, "", "/collection?state=s&session_state=x&iss=i&code=c");
    render(
      <TransitionRouter>
        <Probe />
      </TransitionRouter>,
    );
    const mgr = {
      signinCallback: async () => ({ state: "/collection?form=measure&plant=p1" }),
      getUser: async () => null,
    } as unknown as UserManager;
    await processReturn(mgr);
    expect(window.location.pathname + window.location.search).toBe(
      "/collection?form=measure&plant=p1",
    );
    await waitFor(() =>
      expect(screen.getByTestId("router-address").textContent).toBe(
        "/collection?form=measure&plant=p1",
      ),
    );
  });
});

// US-ACC-01, issue 3215: Back at "Heute" reaches the sign-in service again, which answers with a return the library has used up
// already. A keeper who is signed in stays so; without a live sign-in the refusal stays the error it is.
describe("US-ACC-01 a return the library refuses (Back after the sign-in, issue 3215)", () => {
  const replayed = new Error("No matching state found in storage");
  const refusing = (user: unknown, error: Error = replayed) =>
    ({
      signinCallback: async () => {
        throw error;
      },
      getUser: async () => user,
    }) as unknown as UserManager;
  // A page load reads its return once, so each test is a new load of the module.
  const freshReturn = async () => {
    vi.resetModules();
    window.history.replaceState({}, "", "/?state=s&code=c");
    return (await import("./sign-in-client")).processReturn;
  };

  it("US-ACC-01 · US-BES-17 a keeper with a live sign-in stays signed in, and the address loses the sign-in parameters", async () => {
    const read = await freshReturn();
    const live = { expired: false, access_token: "t" };
    await expect(read(refusing(live))).resolves.toBe(live);
    expect(window.location.search).toBe("");
  });

  it.each([
    ["no kept sign-in", null],
    ["an expired sign-in", { expired: true, access_token: "t" }],
  ])("US-ACC-01 with %s the refused return is still an error", async (_, kept) => {
    const read = await freshReturn();
    await expect(read(refusing(kept))).rejects.toBe(replayed);
    expect(window.location.search).toBe("");
  });

  it.each([
    ["the token exchange that did not get through", new TypeError("Failed to fetch")],
    ["another refusal of the library", new Error("No code in response")],
  ])("US-ACC-01 %s stays an error, also with a live sign-in", async (_, error) => {
    const read = await freshReturn();
    const live = { expired: false, access_token: "t" };
    await expect(read(refusing(live, error))).rejects.toBe(error);
    expect(window.location.search).toBe("");
  });

  // Against the library itself: its words for a `state` it does not hold are what tells a used-up return from a failure.
  const realManager = () =>
    new RealUserManager({
      authority: "http://sign-in.invalid",
      client_id: "web",
      redirect_uri: `${window.location.origin}/`,
      userStore: new WebStorageStateStore({ store: window.localStorage }),
    });

  it("US-ACC-01 the library names a used or unknown state exactly as the app expects, and a kept sign-in stays", async () => {
    window.localStorage.clear();
    const mgr = realManager();
    const unused = await freshReturn();
    await expect(unused(mgr)).rejects.toThrow(/^No matching state found in storage$/);
    const read = await freshReturn();
    await mgr.storeUser(
      new User({
        access_token: "t",
        token_type: "Bearer",
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        profile: { sub: "s", iss: "i", aud: "web", exp: 0, iat: 0 },
      }),
    );
    await expect(read(mgr)).resolves.toMatchObject({ access_token: "t" });
  });
});
