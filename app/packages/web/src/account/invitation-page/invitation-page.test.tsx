// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { filledIn, hasOwnBorder, isFilled, isPlain } from "@/shared/ui/button.roles";
import { forgetFriendCode, keepFriendLink } from "@/shared/platform/browser/friend-link";
import { InvitationPage } from "./invitation-page";

const token = async () => "tok";
const json = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const INVALID = {
  error: {
    code: "invitation.invalid",
    text: "Dieser Einladungscode ist ungültig, abgelaufen oder schon benutzt.",
  },
};

let onRegistered: Mock<() => void>;
let onSignOut: Mock<() => void>;
const open = () =>
  render(
    <InvitationPage
      api="http://api"
      token={token}
      onRegistered={onRegistered}
      onSignOut={onSignOut}
    />,
  );

beforeEach(() => {
  onRegistered = vi.fn<() => void>();
  onSignOut = vi.fn<() => void>();
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(() => json(200, { registered: true })),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-QS-32 · SG-BTN-01 the invitation page has one filled button and a plain way out", () => {
  it("US-QS-32 · SG-BTN-02 'Registrieren' is the one filled button; 'Abmelden' is plain, without a border", () => {
    open();
    const register = screen.getByRole("button", { name: "Registrieren" });
    const signOut = screen.getByRole("button", { name: "Abmelden" });
    expect(isFilled(register)).toBe(true);
    expect(isPlain(signOut)).toBe(true);
    expect(hasOwnBorder(signOut)).toBe(false);
    expect(filledIn(document.body)).toEqual([register]);
  });
});

describe("US-QS-15 · SG-STATE-09 the invitation page is a state that fills the page", () => {
  it("US-QS-15 · SG-STATE-09 its frame has 24 px padding", () => {
    open();
    const frame = screen.getByRole("heading", { level: 1 }).closest("section") as HTMLElement;
    expect(frame.className.split(" ")).toContain("p-6");
  });
});

describe("US-ACC-05 registration with an invitation code", () => {
  it("US-ACC-05 explains that registration needs a code and what to do without one (P-09)", () => {
    open();
    expect(screen.getByRole("heading", { name: "Einladungscode" })).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Einladungscode" })).toBeTruthy();
    expect(document.body.textContent).toMatch(/nur mit Einladung/);
    expect(document.body.textContent).toMatch(/keinen Code/);
  });

  it("US-ACC-05 sends the code with the bearer token and goes on once registered", async () => {
    open();
    const user = userEvent.setup();
    await user.type(
      screen.getByRole("textbox", { name: "Einladungscode" }),
      "  abcd-efgh-jkmn-pqrs-tvwx-yz01 ",
    );
    await user.click(screen.getByRole("button", { name: "Registrieren" }));
    await waitFor(() => expect(onRegistered).toHaveBeenCalledOnce());
    const [url, init] = vi.mocked(fetch).mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://api/registration/invitation");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>)["Authorization"]).toBe("Bearer tok");
    expect(JSON.parse(String(init.body))).toEqual({ code: "abcd-efgh-jkmn-pqrs-tvwx-yz01" });
  });

  it("US-ACC-05 a wrong, used or expired code shows the same refusal and keeps the input (P-10)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(() => json(403, INVALID)),
    );
    open();
    const user = userEvent.setup();
    const field = screen.getByRole("textbox", { name: "Einladungscode" }) as HTMLInputElement;
    await user.type(field, "FALSCH");
    await user.click(screen.getByRole("button", { name: "Registrieren" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("ungültig, abgelaufen oder schon benutzt");
    expect(field.value).toBe("FALSCH");
    expect(onRegistered).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(field);
  });

  it("US-ACC-05 a refusal by the rate limit shows its text at the code, and the form takes another try", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn<typeof fetch>()
        .mockImplementationOnce(() =>
          json(429, { error: { code: "request.rate_limited", text: "RAW SERVER TEXT" } }),
        )
        .mockImplementationOnce(() => json(200, { registered: true })),
    );
    open();
    const user = userEvent.setup();
    const field = screen.getByRole("textbox", { name: "Einladungscode" }) as HTMLInputElement;
    await user.type(field, "ABCD");
    await user.click(screen.getByRole("button", { name: "Registrieren" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(
      "Zu viele Versuche in kurzer Zeit. Warte eine Minute und versuche es dann erneut.",
    );
    expect(field.value).toBe("ABCD");
    expect(document.activeElement).toBe(field);
    expect(onRegistered).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Registrieren" }));
    await waitFor(() => expect(onRegistered).toHaveBeenCalledOnce());
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("US-ACC-05 an empty field sends nothing and asks for the code", async () => {
    open();
    await userEvent.setup().click(screen.getByRole("button", { name: "Registrieren" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Gib deinen Einladungscode ein.");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("US-ACC-05 a double tap sends one request", async () => {
    let answer: (r: Response) => void = () => undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(() => new Promise<Response>((resolve) => (answer = resolve))),
    );
    open();
    const user = userEvent.setup();
    await user.type(screen.getByRole("textbox", { name: "Einladungscode" }), "ABCD");
    await user.dblClick(screen.getByRole("button", { name: "Registrieren" }));
    answer(new Response(JSON.stringify({ registered: true }), { status: 200 }));
    await waitFor(() => expect(onRegistered).toHaveBeenCalled());
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("US-ACC-05 an unreachable server is reported, not swallowed", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(() => Promise.reject(new Error("offline"))),
    );
    open();
    const user = userEvent.setup();
    await user.type(screen.getByRole("textbox", { name: "Einladungscode" }), "ABCD");
    await user.click(screen.getByRole("button", { name: "Registrieren" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/nicht erreichbar/);
  });

  it("US-ACC-05 the person can sign out instead", async () => {
    open();
    await userEvent.setup().click(screen.getByRole("button", { name: "Abmelden" }));
    expect(onSignOut).toHaveBeenCalledOnce();
  });

  it("US-ACC-01 a failed sign-out shows its error on this page, and the button stays for another try", () => {
    render(
      <InvitationPage
        api="http://api"
        token={token}
        onRegistered={onRegistered}
        onSignOut={onSignOut}
        error="Abmelden hat nicht geklappt: Prüfe deine Verbindung und versuche es noch einmal."
      />,
    );
    expect(screen.getByRole("alert").textContent).toContain("Abmelden hat nicht geklappt");
    expect(screen.getByRole("button", { name: "Abmelden" })).toBeTruthy();
  });

  it("US-QS-32 · SG-COLOR-04 a failed sign-out on this page is drawn in the error tone, with its mark and no warning token", () => {
    render(
      <InvitationPage
        api="http://api"
        token={token}
        onRegistered={onRegistered}
        onSignOut={onSignOut}
        error="Abmelden hat nicht geklappt: Prüfe deine Verbindung und versuche es noch einmal."
      />,
    );
    const alert = screen.getByRole("alert");
    expect(alert.className).toContain("border-destructive");
    expect(alert.className).not.toMatch(/warning/);
    expect(alert.querySelector("svg")).not.toBeNull();
  });
});

describe("US-ACC-05 · DS-48 states and primitives", () => {
  it("US-ACC-05 · DS-49 a refusal shows the German text of its error code, never the raw server text", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(() =>
        json(403, { error: { code: "invitation.invalid", text: "RAW SERVER TEXT" } }),
      ),
    );
    open();
    const user = userEvent.setup();
    await user.type(screen.getByRole("textbox", { name: "Einladungscode" }), "FALSCH");
    await user.click(screen.getByRole("button", { name: "Registrieren" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).not.toContain("RAW SERVER TEXT");
    expect(alert.textContent).toContain("ungültig");
  });

  it("US-ACC-05 · DS-48 the refusal is linked to the field by aria-describedby and the field is marked", async () => {
    open();
    await userEvent.setup().click(screen.getByRole("button", { name: "Registrieren" }));
    const alert = await screen.findByRole("alert");
    const field = screen.getByRole("textbox", { name: "Einladungscode" });
    expect(field.getAttribute("aria-describedby")).toContain(alert.id);
    expect(field.getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(field);
  });

  it("US-QS-09 the code can be pasted and offered by the device or a password manager (3.3.8)", async () => {
    open();
    const user = userEvent.setup();
    const field = screen.getByRole("textbox", { name: "Einladungscode" });
    expect(field.getAttribute("autocomplete")).toBe("one-time-code");
    expect(field.hasAttribute("readonly")).toBe(false);
    await user.click(field);
    await user.paste("ABCD-EFGH-JKMN");
    expect((field as HTMLInputElement).value).toBe("ABCD-EFGH-JKMN");
  });
});

describe("US-SOZ-01 IL-7 a friend link and registration by invitation", () => {
  afterEach(() => {
    forgetFriendCode();
    window.sessionStorage.clear();
  });

  it("US-SOZ-01 IL-7 a person who comes with a friend link is told that the link counts after the registration and needs an invitation code (P-09)", () => {
    window.history.replaceState(null, "", "/friends#friend-code=ABCDEFGHJKMNPQRSTVWXYZ01");
    keepFriendLink();
    open();
    expect(
      screen.getByText(
        "Dein Freundeslink gilt erst nach der Registrierung. Dafür brauchst du einen Einladungscode.",
      ),
    ).toBeTruthy();
  });

  it("US-SOZ-01 IL-7 without a friend link the page says nothing about one", () => {
    open();
    expect(screen.queryByText(/Freundeslink/)).toBeNull();
  });
});

describe("US-QS-15 the way out of the invitation page is pressed the first time", () => {
  it("US-QS-15 · the press on 'Abmelden' keeps the focus in the empty code field, so no error line moves the button", async () => {
    open();
    const code = screen.getByRole("textbox");
    await userEvent.click(code);
    await userEvent.click(screen.getByRole("button", { name: "Abmelden" }));
    expect(document.activeElement).toBe(code);
    expect(onSignOut).toHaveBeenCalledTimes(1);
  });
});
