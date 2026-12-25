// @vitest-environment jsdom
// US-QS-30: signing out by hand while entries still wait asks first, names them, and only then drops them.
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation, useNavigate, type NavigateFunction } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { tabAccount } from "@/shared/data";
import { leaving, takeDrop, whenLeft } from "@/shared/platform/outbox/leaving";
import { entryId, forgetAll, list, save } from "@/shared/platform/outbox/store";
import { useLeaveGuard } from "./leave-guard";

const USER = "oidc.user:http://localhost:18081/realms/pflanzendex:pflanzendex-web";
const signIn = (sub: string) =>
  localStorage.setItem(USER, JSON.stringify({ access_token: "t", profile: { sub } }));

let stamp = 0;
const keep = (sub: string, key: string, label: string, refused?: string) =>
  save(entryId(sub, key), {
    v: 1,
    at: ++stamp,
    label,
    refused,
    request: { method: "POST", url: "http://api/x", body: {}, key },
  });

const session = { signOut: vi.fn(), everywhereSignOut: vi.fn(async () => undefined) };
let navigate: NavigateFunction;

function Account() {
  const guard = useLeaveGuard(session);
  navigate = useNavigate();
  const { pathname } = useLocation();
  return (
    <>
      <p data-testid="path">{pathname}</p>
      <button type="button" onClick={guard.session.signOut}>
        Zeile eins
      </button>
      <button type="button" onClick={() => void guard.session.everywhereSignOut()}>
        Zeile alle
      </button>
      {guard.dialog}
    </>
  );
}

const open = () =>
  render(
    <MemoryRouter initialEntries={["/start", "/account"]} initialIndex={1}>
      <Account />
    </MemoryRouter>,
  );
const press = (name: string) => userEvent.click(screen.getByRole("button", { name }));
const dialog = () => screen.queryByRole("dialog");
const waiting = (sub: string) => list(sub).map((e) => e.request.key);
/** What the session does once it really leaves: the press takes what the dialog named. */
const left = () => whenLeft(async () => undefined, takeDrop());

beforeEach(() => {
  localStorage.clear();
  forgetAll();
  leaving.drop = undefined;
  session.signOut.mockClear();
  session.everywhereSignOut.mockClear();
  signIn("me");
});
afterEach(() => {
  cleanup();
  tabAccount.sub = undefined;
});

describe("US-QS-30 signing out with entries that still wait", () => {
  it("US-QS-30 without waiting entries the sign-out runs at once and no dialog asks (Q-154)", async () => {
    keep("me", "silent", "");
    open();
    await press("Zeile eins");
    expect(dialog()).toBeNull();
    expect(session.signOut).toHaveBeenCalledTimes(1);
    await left();
    expect(waiting("me")).toEqual([]);
  });

  it("US-QS-30 the dialog names the entry, and Abbrechen keeps it and the session", async () => {
    keep("me", "a", "Gießen bei Monstera.");
    keep("other", "b", "Gießen bei Aloe.");
    open();
    await press("Zeile eins");
    const asked = screen.getByRole("dialog", { name: "Ohne Senden abmelden?" });
    expect(asked.textContent).toContain(
      "Noch nicht gesendet: Gießen bei Monstera. Beim Abmelden geht diese Änderung verloren.",
    );
    expect(asked.textContent).not.toContain("Aloe");
    const cancel = screen.getByRole("button", { name: "Abbrechen" });
    await waitFor(() => expect(document.activeElement).toBe(cancel));
    await userEvent.click(cancel);
    await waitFor(() => expect(dialog()).toBeNull());
    expect(session.signOut).not.toHaveBeenCalled();
    expect(leaving.drop).toBeUndefined();
    expect(waiting("me")).toEqual(["a"]);
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Zeile eins" })),
    );
  });

  it("US-QS-30 Back closes the dialog without signing out, and the focus returns to the row", async () => {
    keep("me", "a", "Gießen bei Monstera.");
    open();
    await press("Zeile eins");
    expect(dialog()).not.toBeNull();
    fireEvent.popState(window);
    await navigate(-1);
    await waitFor(() => expect(dialog()).toBeNull());
    expect(session.signOut).not.toHaveBeenCalled();
    expect(waiting("me")).toEqual(["a"]);
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Zeile eins" })),
    );
  });

  it("US-QS-30 confirming signs out, and this account's entries go once the session has left", async () => {
    keep("me", "a", "Gießen bei Monstera.");
    keep("me", "c", "Düngen bei Aloe.");
    keep("other", "b", "Gießen bei Kaktus.");
    open();
    await press("Zeile eins");
    expect(screen.getByRole("dialog").textContent).toContain(
      "2 Änderungen sind noch nicht gesendet: Gießen bei Monstera, Düngen bei Aloe. Beim Abmelden gehen sie verloren.",
    );
    await press("Abmelden");
    await waitFor(() => expect(session.signOut).toHaveBeenCalledTimes(1));
    expect(dialog()).toBeNull();
    expect(waiting("me")).toEqual(["a", "c"]);
    await left();
    expect(waiting("me")).toEqual([]);
    expect(waiting("other")).toEqual(["b"]);
  });

  it("US-QS-30 signing out everywhere asks in its own words", async () => {
    keep("me", "a", "Gießen bei Monstera.");
    open();
    await press("Zeile alle");
    screen.getByRole("dialog", { name: "Ohne Senden auf allen Geräten abmelden?" });
    await press("Überall abmelden");
    await waitFor(() => expect(session.everywhereSignOut).toHaveBeenCalledTimes(1));
    expect(session.signOut).not.toHaveBeenCalled();
    await left();
    expect(waiting("me")).toEqual([]);
  });

  it("US-QS-30 a double press on the verb steps back once", async () => {
    keep("me", "a", "Gießen bei Monstera.");
    open();
    await press("Zeile eins");
    const confirm = screen.getByRole("button", { name: "Abmelden" });
    act(() => {
      confirm.click();
      confirm.click();
    });
    await waitFor(() => expect(session.signOut).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId("path").textContent).toBe("/account");
  });

  it("US-QS-30 an entry the server already refused is not named as unsent, and goes with the sign-out", async () => {
    keep("me", "r", "Gießen bei Aloe.", "input.invalid");
    open();
    await press("Zeile eins");
    expect(dialog()).toBeNull();
    expect(session.signOut).toHaveBeenCalledTimes(1);
    await left();
    expect(waiting("me")).toEqual([]);
  });

  it("US-QS-30 the dialog counts only what still waits", async () => {
    keep("me", "r", "Gießen bei Aloe.", "input.invalid");
    keep("me", "a", "Gießen bei Monstera.");
    open();
    await press("Zeile eins");
    expect(screen.getByRole("dialog").textContent).toContain(
      "Noch nicht gesendet: Gießen bei Monstera. Beim Abmelden geht diese Änderung verloren.",
    );
    expect(screen.getByRole("dialog").textContent).not.toContain("Aloe");
  });

  it("US-QS-30 a tab of another account names and drops nothing of the signed-in one (P-04)", async () => {
    tabAccount.sub = "me";
    signIn("other");
    keep("other", "b", "Gießen bei Kaktus.");
    open();
    await press("Zeile eins");
    expect(dialog()).toBeNull();
    expect(session.signOut).toHaveBeenCalledTimes(1);
    await left();
    expect(waiting("other")).toEqual(["b"]);
  });
});
