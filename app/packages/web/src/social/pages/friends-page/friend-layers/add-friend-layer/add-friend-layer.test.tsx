// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { errorText } from "@/shared/lib/error-text";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { forgetFriendCode, keptFriendCode } from "@/shared/platform/browser/friend-link";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { filledIn } from "@/shared/ui/button.roles";
import { AddFriendLayer } from "./add-friend-layer";

// US-SOZ-01 IL-1 to IL-8, IL-12 to IL-14: the layer "Freund hinzufügen" with its tabs "Einladen" and "Code eingeben".
const CODES = [
  { code: "ABCD-EFGH-JKMN-PQRS-TVWX-YZ01", expiresAt: "2026-10-13T10:00:00.000Z" },
  { code: "2222-3333-4444-5555-6666-7777", expiresAt: "2026-10-14T22:30:00.000Z" },
];
const LINKS = CODES.map(
  ({ code }) => `${window.location.origin}/friends#friend-code=${code.replaceAll("-", "")}`,
);

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const token = async () => "tok";

/** The calls of the fake server; with `refuse` every request with a code is refused with that error code. */
function fakeServer(refuse?: string) {
  const calls: { path: string; body: unknown }[] = [];
  let created = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const path = new URL(String(url)).pathname;
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({ path, body });
      if (path === "/friends/invitations")
        return response(201, { id: `c${created}`, ...CODES[created++] });
      if (refuse) return response(409, { error: { code: refuse, text: "raw" } });
      return response(201, {
        id: "r1",
        otherName: "Anna",
        direction: "sent",
        status: "requested",
      });
    }),
  );
  return calls;
}

function show(props: { onWritten?: () => void } = {}) {
  return render(
    <AnnouncerProvider>
      <MemoryRouter initialEntries={["/friends?sheet=add"]}>
        <AddFriendLayer api="http://api" token={token} onWritten={props.onWritten ?? (() => {})} />
      </MemoryRouter>
    </AnnouncerProvider>,
  );
}

const said = () => document.querySelector(".sr-only[aria-live=polite]")?.textContent?.trim() ?? "";
const create = async () =>
  userEvent.click(await screen.findByRole("button", { name: "Link erstellen" }));

/** The Web Share API and the clipboard of the device, as a test gives them (jsdom has neither). */
function withDevice(device: { share?: () => Promise<void>; writeText?: () => Promise<void> }) {
  if (device.share)
    Object.defineProperty(navigator, "share", { configurable: true, value: device.share });
  if (device.writeText)
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: device.writeText },
    });
}

beforeAll(() => {
  Element.prototype.setPointerCapture ??= () => undefined;
  Element.prototype.releasePointerCapture ??= () => undefined;
  setViewportWidth(360);
});
beforeEach(() => {
  window.sessionStorage.clear();
  forgetFriendCode();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, "share");
  Reflect.deleteProperty(navigator, "clipboard");
  window.sessionStorage.clear();
  forgetFriendCode();
});

describe("US-SOZ-01 IL-1 IL-2 an invitation makes one link and its code", () => {
  it("US-SOZ-01 IL-1 'Link erstellen' creates one code, shows the link and the code in groups of four and says how long it is valid", async () => {
    const calls = fakeServer();
    show();
    expect(await screen.findByText("Teile den Link oder gib den Code weiter.")).toBeTruthy();
    await create();
    const link = (await screen.findByLabelText("Dein Freundeslink")) as HTMLInputElement;
    expect(link.value).toBe(LINKS[0]);
    expect(screen.getByLabelText("Dein Freundescode").textContent).toBe(CODES[0]?.code);
    expect(screen.getByText("Einmal gültig, bis 13.10.2026.")).toBeTruthy();
    expect(screen.getByText("Link und Code siehst du nur jetzt.")).toBeTruthy();
    expect(calls.filter((c) => c.path === "/friends/invitations")).toHaveLength(1);
    expect(said()).toBe("Code erzeugt.");
  });

  it("US-SOZ-01 IL-1 each new invitation has a new code and a new link", async () => {
    fakeServer();
    show();
    await create();
    const first = ((await screen.findByLabelText("Dein Freundeslink")) as HTMLInputElement).value;
    await create();
    await waitFor(() =>
      expect((screen.getByLabelText("Dein Freundeslink") as HTMLInputElement).value).not.toBe(
        first,
      ),
    );
    expect((screen.getByLabelText("Dein Freundeslink") as HTMLInputElement).value).toBe(LINKS[1]);
    expect(screen.getByLabelText("Dein Freundescode").textContent).toBe(CODES[1]?.code);
  });

  it("US-SOZ-01 IL-2 the link holds the code only after the '#': none in the path, none in the query", async () => {
    fakeServer();
    show();
    await create();
    const url = new URL(
      ((await screen.findByLabelText("Dein Freundeslink")) as HTMLInputElement).value,
    );
    expect(url.pathname).toBe("/friends");
    expect(url.search).toBe("");
    expect(url.hash).toBe("#friend-code=ABCDEFGHJKMNPQRSTVWXYZ01");
    expect(url.pathname + url.search).not.toContain("ABCD");
  });

  it("US-SOZ-01 IL-1 · SG-BTN-01 the layer has at most one filled button, and every button has the touch size", async () => {
    fakeServer();
    withDevice({ share: async () => undefined, writeText: async () => undefined });
    show();
    expect(filledIn(document.body)).toHaveLength(1);
    await create();
    await screen.findByLabelText("Dein Freundeslink");
    const dialog = screen.getByRole("dialog");
    expect(filledIn(dialog)).toHaveLength(1);
    expect(filledIn(dialog)[0]?.textContent).toBe("Link teilen");
    for (const name of ["Link erstellen", "Link teilen", "Link kopieren"])
      expect(screen.getByRole("button", { name }).className).toContain("min-h-");
  });
});

describe("US-SOZ-01 IL-3 IL-4 the share sheet", () => {
  it("US-SOZ-01 IL-3 'Link teilen' opens the share sheet with the title, the text and the link; the layer keeps link, code and the date", async () => {
    fakeServer();
    const share = vi.fn(async () => undefined);
    withDevice({ share });
    show();
    await create();
    await userEvent.click(await screen.findByRole("button", { name: "Link teilen" }));
    expect(share).toHaveBeenCalledWith({
      title: "Freunde werden in PflanzenDéx",
      text: "Mit diesem Link schickst du mir in PflanzenDéx eine Freundschaftsanfrage. Er gilt einmal und bis 13. Oktober 2026.",
      url: LINKS[0],
    });
    expect((screen.getByLabelText("Dein Freundeslink") as HTMLInputElement).value).toBe(LINKS[0]);
    expect(screen.getByLabelText("Dein Freundescode").textContent).toBe(CODES[0]?.code);
    expect(screen.getByText("Einmal gültig, bis 13.10.2026.")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("US-SOZ-01 IL-3 the date of the share text is the local calendar date of the keeper, not the date in UTC (NFR-08)", async () => {
    // 22:30 UTC on the 14th is already the 15th in Berlin (UTC+2 in October).
    fakeServer();
    const share = vi.fn(async () => undefined);
    withDevice({ share });
    const { setProfileTimeZone } = await import("@/shared/data");
    setProfileTimeZone("Europe/Berlin");
    show();
    await create();
    await userEvent.click(await screen.findByRole("button", { name: "Link erstellen" })); // the second code
    await userEvent.click(await screen.findByRole("button", { name: "Link teilen" }));
    expect(share).toHaveBeenCalledWith(
      expect.objectContaining({ text: expect.stringContaining("bis 15. Oktober 2026.") }),
    );
    expect(screen.getByText("Einmal gültig, bis 15.10.2026.")).toBeTruthy();
    setProfileTimeZone(null);
  });

  it("US-SOZ-01 IL-4 a share sheet the keeper closes (AbortError) is no error: the link, the code and both actions stay", async () => {
    fakeServer();
    withDevice({
      share: async () => {
        throw Object.assign(new Error("closed"), { name: "AbortError" });
      },
      writeText: async () => undefined,
    });
    show();
    await create();
    await userEvent.click(await screen.findByRole("button", { name: "Link teilen" }));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByText(/Teilen nicht möglich/)).toBeNull();
    expect((screen.getByLabelText("Dein Freundeslink") as HTMLInputElement).value).toBe(LINKS[0]);
    expect(screen.getByLabelText("Dein Freundescode").textContent).toBe(CODES[0]?.code);
    expect(screen.getByRole("button", { name: "Link teilen" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Link kopieren" })).toBeTruthy();
  });

  it("US-SOZ-01 IL-4 another failure of the share sheet says so in place and offers to copy the link", async () => {
    fakeServer();
    const writeText = vi.fn(async () => undefined);
    withDevice({
      share: async () => {
        throw Object.assign(new Error("refused"), { name: "NotAllowedError" });
      },
      writeText,
    });
    show();
    await create();
    await userEvent.click(await screen.findByRole("button", { name: "Link teilen" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("Teilen nicht möglich. Kopiere den Link.");
    expect(alert.closest("section")?.getAttribute("aria-label")).toBe("Freund einladen");
    await userEvent.click(screen.getByRole("button", { name: "Link kopieren" }));
    expect(writeText).toHaveBeenCalledWith(LINKS[0]);
  });
});

describe("US-SOZ-01 IL-5 copy as the fallback", () => {
  it("US-SOZ-01 IL-5 a device without a share sheet offers 'Link kopieren' and no 'Link teilen'", async () => {
    fakeServer();
    withDevice({ writeText: async () => undefined });
    show();
    await create();
    expect(await screen.findByRole("button", { name: "Link kopieren" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Link teilen" })).toBeNull();
    // Without a share sheet the copy is the one filled action of the created link.
    expect(filledIn(screen.getByRole("dialog")).map((b) => b.textContent)).toEqual([
      "Link kopieren",
    ]);
  });

  it("US-SOZ-01 IL-5 · SG-FEED-01 a copy that works says so in place ('Link kopiert') and to the live region, no toast", async () => {
    fakeServer();
    const writeText = vi.fn(async () => undefined);
    withDevice({ writeText });
    show();
    await create();
    await userEvent.click(await screen.findByRole("button", { name: "Link kopieren" }));
    expect(writeText).toHaveBeenCalledWith(LINKS[0]);
    expect(await screen.findByRole("button", { name: "Link kopiert" })).toBeTruthy();
    await waitFor(() => expect(said()).toBe("Der Link liegt in der Zwischenablage."));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("US-SOZ-01 IL-5 · P-10 a copy that fails says so, keeps the link visible and selects it so it can be copied by hand", async () => {
    fakeServer();
    withDevice({
      writeText: async () => {
        throw new Error("denied");
      },
    });
    show();
    await create();
    await userEvent.click(await screen.findByRole("button", { name: "Link kopieren" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(
      "Kopieren nicht möglich. Markiere den Link und kopiere ihn von Hand.",
    );
    const link = screen.getByLabelText("Dein Freundeslink") as HTMLInputElement;
    expect(link.value).toBe(LINKS[0]);
    expect(link.readOnly).toBe(true);
    expect([link.selectionStart, link.selectionEnd]).toEqual([0, LINKS[0]?.length]);
    expect(screen.queryByRole("button", { name: "Link kopiert" })).toBeNull();
    expect(said()).toBe("Code erzeugt.");
  });
});

describe("US-SOZ-01 IL-6 IL-8 a kept code from a link fills the field", () => {
  const keep = () => {
    window.history.replaceState(null, "", "/friends#friend-code=ABCDEFGHJKMNPQRSTVWXYZ01");
    return import("@/shared/platform/browser/friend-link").then((m) => m.keepFriendLink());
  };

  it("US-SOZ-01 IL-6 a layer that opens with a kept code starts at 'Code eingeben' with the code filled in, and sends nothing", async () => {
    const calls = fakeServer();
    await keep();
    show();
    const field = (await screen.findByLabelText("Freundescode")) as HTMLInputElement;
    expect(field.value).toBe("ABCD-EFGH-JKMN-PQRS-TVWX-YZ01");
    expect(screen.getByRole("tab", { name: "Code eingeben" }).getAttribute("aria-selected")).toBe(
      "true",
    );
    expect(calls).toEqual([]);
    expect(keptFriendCode()).toBe("ABCD-EFGH-JKMN-PQRS-TVWX-YZ01");
  });

  it("US-SOZ-01 IL-6 · IL-8 the person sends the request with the existing button: only then the code goes to the server, in the body, and the kept code goes", async () => {
    const calls = fakeServer();
    await keep();
    show();
    await screen.findByLabelText("Freundescode");
    await userEvent.click(screen.getByRole("button", { name: "Anfrage senden" }));
    expect(await screen.findByText(/Anfrage gesendet/, { selector: "p" })).toBeTruthy();
    expect(calls).toEqual([
      { path: "/friends/requests", body: { code: "ABCD-EFGH-JKMN-PQRS-TVWX-YZ01" } },
    ]);
    expect(keptFriendCode()).toBeNull();
    expect(window.sessionStorage.length).toBe(0);
    expect(JSON.stringify(vi.mocked(fetch).mock.calls.map(([url]) => String(url)))).not.toContain(
      "ABCD",
    );
  });

  it.each(["friend.code_used", "friend.code_expired", "friend.unknown_code"])(
    "US-SOZ-01 IL-8 IL-12 a refusal (%s) deletes the kept code and shows the German text of its code at the field",
    async (refusal) => {
      fakeServer(refusal);
      await keep();
      show();
      await screen.findByLabelText("Freundescode");
      await userEvent.click(screen.getByRole("button", { name: "Anfrage senden" }));
      expect(await screen.findByText(errorText(refusal))).toBeTruthy();
      expect(errorText(refusal)).toMatch(/neuen Code/);
      expect(screen.queryByText("raw")).toBeNull();
      expect(keptFriendCode()).toBeNull();
    },
  );

  it("US-SOZ-01 IL-8 clearing the field deletes the kept code", async () => {
    fakeServer();
    await keep();
    show();
    const field = (await screen.findByLabelText("Freundescode")) as HTMLInputElement;
    expect(keptFriendCode()).not.toBeNull();
    await userEvent.clear(field);
    expect(keptFriendCode()).toBeNull();
    expect(window.sessionStorage.length).toBe(0);
  });

  it.each([
    ["friend.own_code", /Das ist dein eigener Freundescode/],
    [
      "friend.already_linked",
      /^Mit dieser Person gibt es schon eine Anfrage oder Freundschaft\. Sieh unter „Anfragen“ nach\. Der Code ist nicht verbraucht\.$/,
    ],
  ])(
    "US-SOZ-01 IL-13 IL-14 the refusal %s shows its text at the field and the code stays in the field to pass on",
    async (refusal, text) => {
      fakeServer(refusal);
      await keep();
      show();
      await screen.findByLabelText("Freundescode");
      await userEvent.click(screen.getByRole("button", { name: "Anfrage senden" }));
      expect(await screen.findByText(text)).toBeTruthy();
      expect((screen.getByLabelText("Freundescode") as HTMLInputElement).value).toBe(
        "ABCD-EFGH-JKMN-PQRS-TVWX-YZ01",
      );
    },
  );

  it("US-SOZ-01 IL-6 a link opened while the layer is open switches to 'Code eingeben' and fills the field", async () => {
    fakeServer();
    show();
    expect(await screen.findByRole("button", { name: "Link erstellen" })).toBeTruthy();
    await keep();
    const field = (await screen.findByLabelText("Freundescode")) as HTMLInputElement;
    expect(field.value).toBe("ABCD-EFGH-JKMN-PQRS-TVWX-YZ01");
    expect(
      within(screen.getByRole("dialog")).queryByRole("button", { name: "Link erstellen" }),
    ).toBeNull();
  });
});
