// @vitest-environment jsdom
import { renderToString } from "react-dom/server";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { filledIn, hasOwnBorder, isFilled, isTinted } from "@/shared/ui/button.roles";
import { forgetFriendCode, keepFriendLink } from "@/shared/platform/browser/friend-link";
import { AppError, Loading, Welcome } from "./views";
import { AccountView } from "./account-views/account-views";
import type { Account } from "../api/account-api";

const account: Account = {
  id: "1",
  email: "lena@example.test",
  displayName: "Lena",
  timeZone: null,
  emailConfirmed: true,
  mayShareWithFriends: true,
};
const nothing = () => undefined;

describe("welcome (US-ACC-01)", () => {
  it("US-ACC-01 a failed Konto wechseln shows its error as an alert, and the buttons stay for another try (P-10)", () => {
    const html = renderToString(
      <Welcome
        onRegister={nothing}
        onSignIn={nothing}
        onSwitchAccount={nothing}
        canSwitch
        error="Abmelden hat nicht geklappt: Prüfe deine Verbindung und versuche es noch einmal."
      />,
    );
    expect(html).toContain('role="alert"');
    expect(html).toContain("Abmelden hat nicht geklappt");
    expect(html).toContain("Konto wechseln");
  });

  it("US-QS-32 · SG-COLOR-04 the welcome page's failed sign-in is drawn in the error tone, with its mark and no warning token", () => {
    const html = renderToString(
      <Welcome
        onRegister={nothing}
        onSignIn={nothing}
        onSwitchAccount={nothing}
        error="Die Anmeldung ist gerade nicht erreichbar. Prüfe deine Verbindung und versuche es noch einmal."
      />,
    );
    // The opening tag of the alert carries its classes: the error tone is read from that tag.
    const tag = html.match(/<[^>]*role="alert"[^>]*>/)?.[0] ?? "";
    expect(tag).toContain("border-destructive");
    expect(tag).not.toContain("bg-warning");
    expect(tag).not.toContain("border-warning-border");
    expect(html).toContain("Die Anmeldung ist gerade nicht erreichbar.");
  });

  it("US-SOZ-01 IL-7 a kept invitation link is named on the welcome page, so the person knows it survives the sign-in", () => {
    window.history.replaceState(null, "", "/friends#friend-code=ABCDEFGHJKMNPQRSTVWXYZ01");
    keepFriendLink();
    try {
      render(<Welcome onRegister={nothing} onSignIn={nothing} onSwitchAccount={nothing} />);
      expect(screen.getByText("Melde dich an. Dein Link bleibt erhalten.")).toBeTruthy();
    } finally {
      forgetFriendCode();
      window.sessionStorage.clear();
    }
  });

  it("US-SOZ-01 IL-7 without a kept link the welcome page says nothing about one", () => {
    render(<Welcome onRegister={nothing} onSignIn={nothing} onSwitchAccount={nothing} />);
    expect(screen.queryByText(/Dein Link bleibt erhalten/)).toBeNull();
  });

  it("offers register and sign in", () => {
    const html = renderToString(
      <Welcome onRegister={nothing} onSignIn={nothing} onSwitchAccount={nothing} />,
    );
    expect(html).toContain("Konto anlegen");
    expect(html).toContain("Anmelden");
  });

  it("US-QS-09 sign-in and sign-up ask for no puzzle and no code, they hand over to the sign-in service (3.3.8)", () => {
    const html = renderToString(
      <Welcome onRegister={nothing} onSignIn={nothing} onSwitchAccount={nothing} />,
    );
    expect(html).not.toMatch(/<input|captcha|<canvas|<iframe/i);
    expect(html.match(/<button/g)).toHaveLength(2);
  });

  it("US-ACC-01 offers 'Konto wechseln' last, after sign-in and registration, when a live session is known", () => {
    const html = renderToString(
      <Welcome onRegister={nothing} onSignIn={nothing} onSwitchAccount={nothing} canSwitch />,
    );
    const [signIn, register, other] = html.split("<button").slice(1);
    expect(signIn).toContain(">Anmelden<");
    expect(register).toContain(">Konto anlegen<");
    expect(other).toContain(">Konto wechseln<");
  });

  it("names the next action after signing out", () => {
    const html = renderToString(
      <Welcome
        onRegister={nothing}
        onSignIn={nothing}
        onSwitchAccount={nothing}
        hint="Du bist abgemeldet."
      />,
    );
    expect(html).toContain("Du bist abgemeldet.");
    expect(html).toContain('role="status"');
  });
});

describe("welcome switch (US-QS-32)", () => {
  afterEach(() => {
    cleanup();
  });

  it("US-QS-32 without a live session at the sign-in service the welcome page shows exactly Anmelden and Konto anlegen, and no Konto wechseln", () => {
    const html = renderToString(
      <Welcome
        onRegister={nothing}
        onSignIn={nothing}
        onSwitchAccount={nothing}
        canSwitch={false}
      />,
    );
    const buttons = html.split("<button").slice(1);
    expect(buttons).toHaveLength(2);
    expect(buttons[0]).toContain(">Anmelden<");
    expect(buttons[1]).toContain(">Konto anlegen<");
    expect(html).not.toContain("Konto wechseln");
  });

  it("US-QS-32 pressing Konto wechseln calls the switch, and only once per press", async () => {
    const onSwitchAccount = vi.fn();
    render(
      <Welcome
        onRegister={nothing}
        onSignIn={nothing}
        onSwitchAccount={onSwitchAccount}
        canSwitch
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Konto wechseln" }));
    expect(onSwitchAccount).toHaveBeenCalledOnce();
  });
});

describe("welcome in the sign-in frame (US-QS-14)", () => {
  it("US-QS-14 shows the wordmark, the three value lines and a drawing that assistive technology skips", () => {
    const html = renderToString(
      <Welcome onRegister={nothing} onSignIn={nothing} onSwitchAccount={nothing} />,
    );
    expect(html).toContain("PflanzenDéx");
    expect(html).toContain("Sammle deine Pflanzen wie Karten");
    expect(html).toContain("Miss Wachstum gegen deine eigene Geschichte");
    expect(html).toContain("Tausche Stecklinge mit Freunden");
    expect(html).toMatch(/<svg[^>]*aria-hidden="true"/);
  });

  it("US-QS-14 · US-QS-32 sign-in is the filled button and comes first, registration the tinted button", () => {
    const html = renderToString(
      <Welcome onRegister={nothing} onSignIn={nothing} onSwitchAccount={nothing} />,
    );
    const [signIn, register] = html.split("<button").slice(1);
    expect(signIn).toContain(">Anmelden<");
    expect(signIn).toContain("bg-primary text-primary-foreground");
    expect(register).toContain(">Konto anlegen<");
    expect(register).toContain("bg-accent text-accent-foreground");
    expect(register).not.toContain("bg-primary text-primary-foreground");
  });

  it("US-QS-14 offers no language choice on the card", () => {
    const html = renderToString(
      <Welcome onRegister={nothing} onSignIn={nothing} onSwitchAccount={nothing} />,
    );
    expect(html).not.toMatch(/<select|lang=|Sprache|language/i);
  });
});

describe("signed-in view (US-ACC-01)", () => {
  it("US-ACC-01 shows name and email and no sign-out of its own: signing out always asks first, in the index", () => {
    const html = renderToString(<AccountView account={account} />);
    expect(html).toContain("Lena");
    expect(html).toContain("lena@example.test");
    expect(html).not.toContain("Abmelden");
    expect(html).not.toContain("<button");
  });

  it("for an unconfirmed email points out what to do", () => {
    const html = renderToString(
      <AccountView account={{ ...account, emailConfirmed: false, mayShareWithFriends: false }} />,
    );
    expect(html).toContain("E-Mail-Adresse bestätigen");
    expect(html).toContain("Teilen mit Freunden");
  });

  it("shows no warning for a confirmed email", () => {
    const html = renderToString(<AccountView account={account} />);
    expect(html).not.toContain("bestätigen");
  });

  it("US-QS-32 · SG-COLOR-04 the error of the last sign-in step is drawn in the error tone, the unconfirmed e-mail stays amber (a deviation)", () => {
    const html = renderToString(
      <AccountView
        account={{ ...account, emailConfirmed: false, mayShareWithFriends: false }}
        error="Die Anmeldung ist gerade nicht erreichbar."
      />,
    );
    const tags = [...html.matchAll(/<[^>]*role="alert"[^>]*>/g)].map((m) => m[0]);
    expect(tags).toHaveLength(2);
    const [unconfirmed, failed] = tags;
    expect(unconfirmed).toContain("bg-warning");
    expect(unconfirmed).not.toContain("border-destructive");
    expect(failed).toContain("border-destructive");
    expect(failed).not.toContain("bg-warning");
    expect(html).toContain("Die Anmeldung ist gerade nicht erreichbar.");
  });
});

describe("loading and error states (US-ACC-01 · DS-26, DS-52)", () => {
  it("US-ACC-01 · DS-52 loading is a skeleton with the one status text", () => {
    const html = renderToString(<Loading />);
    expect(html).toContain('role="status"');
    expect(html).toContain("Anmeldung wird geprüft");
    expect(html).toContain('aria-hidden="true"');
  });

  it("US-ACC-01 · DS-26 the error says what happened and offers 'Erneut versuchen'", () => {
    const html = renderToString(<AppError text="Der Server antwortet nicht." onReload={nothing} />);
    expect(html).toContain('role="alert"');
    expect(html).toContain("Der Server antwortet nicht.");
    expect(html).toContain("Erneut versuchen");
  });
});

describe("error with a reload of the page (US-ACC-01)", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("US-ACC-01 an error with reloadPage offers Seite neu laden instead of Erneut versuchen, and the click reloads the page", async () => {
    const reload = vi.fn();
    vi.stubGlobal("location", { ...window.location, reload });
    const onReload = vi.fn();
    render(
      <AppError
        text="Die Anmeldung konnte nicht geladen werden. Prüfe deine Verbindung und lade die Seite neu."
        reloadPage
        onReload={onReload}
      />,
    );
    expect(screen.queryByRole("button", { name: "Erneut versuchen" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Seite neu laden" }));
    expect(reload).toHaveBeenCalledOnce();
    expect(onReload).not.toHaveBeenCalled();
  });

  it("US-ACC-01 an error without reloadPage keeps Erneut versuchen, and the click calls the retry", async () => {
    const onReload = vi.fn();
    render(<AppError text="Konto nicht geladen" onReload={onReload} />);
    expect(screen.queryByRole("button", { name: "Seite neu laden" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Erneut versuchen" }));
    expect(onReload).toHaveBeenCalledOnce();
  });
});

describe("US-QS-32 · SG-BTN-01 the welcome page has one filled button and a tinted second one (FX-39 sweep 3)", () => {
  afterEach(() => {
    cleanup();
  });

  it("US-QS-32 · SG-BTN-02 'Anmelden' is the one filled button, 'Konto anlegen' is tinted without a border, 'Konto wechseln' a link", () => {
    render(<Welcome onRegister={nothing} onSignIn={nothing} onSwitchAccount={nothing} canSwitch />);
    const signIn = screen.getByRole("button", { name: "Anmelden" });
    const register = screen.getByRole("button", { name: "Konto anlegen" });
    expect(isFilled(signIn)).toBe(true);
    expect(isTinted(register)).toBe(true);
    expect(hasOwnBorder(register)).toBe(false);
    expect(filledIn(document.body)).toEqual([signIn]);
  });
});
