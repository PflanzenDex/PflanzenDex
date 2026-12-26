// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RequestPage } from "./request-page";

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const token = async () => "tok";
const side = (extra: Record<string, unknown> = {}) => ({
  swapId: "s1",
  role: "giver",
  otherName: "Ben",
  offerId: "o1",
  speciesLatin: "Aloe vera",
  speciesGerman: "Echte Aloe",
  type: "cutting",
  mode: "swap",
  counterName: "Mein Haworthia",
  counterText: null,
  status: "requested",
  requestedAt: "2026-10-09T10:00:00.000Z",
  reason: null,
  cause: null,
  proposal: false,
  decidedAt: null,
  confirmedGiver: false,
  confirmedRecipient: false,
  specimenName: null,
  givenSpecimenId: null,
  receivedSpecimenId: null,
  handedOverAt: null,
  ...extra,
});

function server(
  overview: { received?: unknown[]; sent?: unknown[] },
  post?: () => Promise<Response>,
) {
  const posts: { path: string; body: Record<string, unknown> }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const u = new URL(String(url));
      if (init?.method === "POST") {
        posts.push({ path: u.pathname, body: JSON.parse(String(init.body)) });
        return post ? post() : response(200, { status: "accepted" });
      }
      if (u.pathname === "/swaps") return response(200, { received: [], sent: [], ...overview });
      return response(404, {});
    }),
  );
  return posts;
}
const show = (swapId = "s1") =>
  render(
    <MemoryRouter>
      <RequestPage api="http://api" token={token} swapId={swapId} />
    </MemoryRouter>,
  );
const filled = () =>
  screen.getAllByRole("button").filter((b) => b.className.split(/\s+/).includes("bg-primary"));
const isPlainButton = (name: string) => {
  const classes = screen.getByRole("button", { name }).className.split(/\s+/);
  return classes.includes("text-primary") && !classes.some((c) => /^(border|bg)(-|$)/.test(c));
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-QS-32 #2050 · the request opens as a pushed page below the exchange", () => {
  it("F-0272 · the heading names the plant, the chevron leads back to Anfragen while the request waits", async () => {
    server({ received: [side()] });
    show();
    expect(await screen.findByRole("heading", { name: "Echte Aloe" })).toBeTruthy();
    const back = screen.getByRole("link", { name: "Zurück zu Tauschbörse" });
    expect(back.getAttribute("href")).toBe("/friends/exchange?part=requests");
  });

  it("F-0272 · a finished request leads back to Verlauf", async () => {
    server({ received: [side({ status: "declined" })] });
    show();
    await screen.findByRole("heading", { name: "Echte Aloe" });
    expect(screen.getByRole("link", { name: "Zurück zu Tauschbörse" }).getAttribute("href")).toBe(
      "/friends/exchange?part=history",
    );
  });

  it("F-0272 · P-09 a request that is gone says so and offers the way back", async () => {
    server({ received: [side()] });
    show("zzz");
    expect(await screen.findByText("Diesen Eintrag gibt es nicht mehr.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Zur Tauschbörse" }).getAttribute("href")).toBe(
      "/friends/exchange",
    );
  });

  it("shows the state, the requester and the counter-offer, and the actions", async () => {
    server({ received: [side()] });
    show();
    await screen.findByRole("heading", { name: "Echte Aloe" });
    expect(screen.getByText("Angefragt")).toBeTruthy();
    const text = document.body.textContent ?? "";
    expect(text).toContain("Ben");
    expect(text).toContain("Gegenangebot: Mein Haworthia");
    expect(screen.getByRole("button", { name: "Annehmen: Echte Aloe" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Ablehnen: Echte Aloe" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Anderes vorschlagen: Echte Aloe" })).toBeTruthy();
  });

  it("US-QS-32 · SG-BTN-02 F-0276 the waiting request has one filled button: Annehmen; Ablehnen and Anderes vorschlagen are plain", async () => {
    server({ received: [side()] });
    show();
    await screen.findByRole("heading", { name: "Echte Aloe" });
    expect(filled().map((b) => b.textContent)).toEqual(["Annehmen"]);
    expect(isPlainButton("Ablehnen: Echte Aloe")).toBe(true);
    expect(isPlainButton("Anderes vorschlagen: Echte Aloe")).toBe(true);
  });
});

describe("US-SOZ-04 SN-1 SN-2 the page names the species it is given", () => {
  it("US-SOZ-04 SN-1 the giver's own page of a private proposal still names its species, and the counter-offer reads 'unbekannte Art'", async () => {
    server({
      received: [
        side({
          speciesLatin: "Privatus annae",
          speciesGerman: "Annas Geheimart",
          counterName: "unbekannte Art",
        }),
      ],
    });
    show();
    expect(await screen.findByRole("heading", { name: "Annas Geheimart" })).toBeTruthy();
    expect(screen.queryByText("Art unbekannt")).toBeNull();
    expect(screen.getByText("Gegenangebot: unbekannte Art")).toBeTruthy();
  });

  it("US-SOZ-04 SN-1 the recipient's page of that offer has no species name and says so (P-08), and keeps the name of its own counter species", async () => {
    server({
      sent: [
        side({
          role: "recipient",
          speciesLatin: null,
          speciesGerman: null,
          counterName: "Bens Geheimart",
        }),
      ],
    });
    show();
    expect(await screen.findByRole("heading", { name: "Art unbekannt" })).toBeTruthy();
    expect(screen.queryByText("Annas Geheimart")).toBeNull();
    expect(screen.getByText("Gegenangebot: Bens Geheimart")).toBeTruthy();
  });
});

describe("US-SOZ-10 answering a request for my offer", () => {
  it("accepting sends the action and says what happened and what comes next (P-09)", async () => {
    const posts = server({ received: [side()] });
    show();
    await userEvent.click(await screen.findByRole("button", { name: "Annehmen: Echte Aloe" }));
    expect(
      await screen.findByText(/Du hast die Anfrage von Ben für Echte Aloe angenommen/),
    ).toBeTruthy();
    expect(posts).toEqual([{ path: "/swaps/s1/answer", body: { action: "accept" } }]);
  });

  it("declining asks for an optional reason and sends it", async () => {
    const posts = server({ received: [side()] });
    show();
    await userEvent.click(await screen.findByRole("button", { name: "Ablehnen: Echte Aloe" }));
    await userEvent.type(screen.getByLabelText(/Grund \(optional\)/), "Zu klein");
    await userEvent.click(screen.getByRole("button", { name: "Ablehnung senden" }));
    await screen.findByText(/abgelehnt/);
    expect(posts[0]?.body).toEqual({ action: "decline", reason: "Zu klein" });
  });

  it("proposing something else needs the text", async () => {
    const posts = server({ received: [side()] });
    show();
    await userEvent.click(
      await screen.findByRole("button", { name: "Anderes vorschlagen: Echte Aloe" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Vorschlag senden" }));
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Schreibe, was du statt dessen möchtest",
    );
    expect(posts).toEqual([]);
    await userEvent.type(
      screen.getByLabelText("Was möchtest du statt dessen?"),
      "Lieber eine Aloe",
    );
    await userEvent.click(screen.getByRole("button", { name: "Vorschlag senden" }));
    await screen.findByText(/Vorschlag/);
    expect(posts[0]?.body).toEqual({ action: "propose", proposal: "Lieber eine Aloe" });
  });

  it("US-SOZ-10 a proposal to a friend without a name says 'an den Freund'", async () => {
    const posts = server({ received: [side({ otherName: null })] });
    show();
    await userEvent.click(
      await screen.findByRole("button", { name: "Anderes vorschlagen: Echte Aloe" }),
    );
    await userEvent.type(
      screen.getByLabelText("Was möchtest du statt dessen?"),
      "Lieber eine Aloe",
    );
    await userEvent.click(screen.getByRole("button", { name: "Vorschlag senden" }));
    expect(
      await screen.findByText(
        "Dein Vorschlag an den Freund ist gesendet. Die Anfrage bleibt offen.",
      ),
    ).toBeTruthy();
    expect(posts[0]?.body).toEqual({ action: "propose", proposal: "Lieber eine Aloe" });
  });

  it("an accepted request can be canceled again", async () => {
    const posts = server({ received: [side({ status: "accepted" })] });
    show();
    await userEvent.click(
      await screen.findByRole("button", { name: "Zusage zurückziehen: Echte Aloe" }),
    );
    await screen.findByText(/Die Zusage ist zurückgezogen/);
    expect(posts[0]).toEqual({ path: "/swaps/s1/answer", body: { action: "cancel" } });
  });

  it("P-10 a finished request has no actions and says why", async () => {
    const data = {
      received: [
        side({ swapId: "b", status: "declined", cause: "already_given", otherName: "Cleo" }),
        side({ swapId: "c", status: "canceled", cause: "friendship_ended", otherName: "Dora" }),
        side({ swapId: "d", status: "declined", reason: "Zu klein", otherName: "Emil" }),
      ],
    };
    const expected: [string, string][] = [
      ["b", "Schon vergeben"],
      ["c", "Ihr seid nicht mehr befreundet"],
      ["d", "Grund: Zu klein"],
    ];
    for (const [id, text] of expected) {
      server(data);
      show(id);
      await screen.findByRole("heading", { name: "Echte Aloe" });
      expect(document.body.textContent ?? "").toContain(text);
      expect(screen.queryAllByRole("button")).toEqual([]);
      cleanup();
    }
  });

  it("a refusal shows the German text of its code (P-10)", async () => {
    server({ received: [side()] }, () =>
      response(409, { error: { code: "swap.wrong_state", text: "raw server text" } }),
    );
    show();
    await userEvent.click(await screen.findByRole("button", { name: "Annehmen: Echte Aloe" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Die Anfrage ist schon beantwortet");
    expect(alert.textContent).not.toContain("raw server text");
    expect(screen.queryByRole("button", { name: "Hinweis schließen" })).toBeNull();
  });

  it("US-QS-03 · P-10 a key conflict of an answer offers 'Hinweis schließen', which clears the notice and returns the focus to the button", async () => {
    server({ received: [side()] }, () =>
      response(409, { error: { code: "idempotency.key_conflict", text: "raw server text" } }),
    );
    show();
    const accept = await screen.findByRole("button", { name: "Annehmen: Echte Aloe" });
    await userEvent.click(accept);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Deine erste Eingabe ist gesichert.");
    await userEvent.click(within(alert).getByRole("button", { name: "Hinweis schließen" }));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(document.activeElement).toBe(accept);
  });
});

describe("US-SOZ-10 a request I sent", () => {
  it("shows the state and the giver's proposal; a waiting request can be withdrawn", async () => {
    const posts = server({
      sent: [
        side({
          role: "recipient",
          otherName: "Anna",
          proposal: true,
          counterName: null,
          counterText: "Lieber eine Aloe",
        }),
      ],
    });
    show();
    await screen.findByRole("heading", { name: "Echte Aloe" });
    expect(document.body.textContent ?? "").toContain("Vorschlag von Anna: Lieber eine Aloe");
    await userEvent.click(screen.getByRole("button", { name: "Anfrage zurückziehen: Echte Aloe" }));
    await screen.findByText(/Deine Anfrage ist zurückgezogen/);
    expect(posts[0]).toEqual({ path: "/swaps/s1/answer", body: { action: "withdraw" } });
  });

  it("US-QS-32 F-0276 · Anfrage zurückziehen is plain; no filled button on a request that waits for the giver", async () => {
    server({ sent: [side({ role: "recipient", otherName: "Anna" })] });
    show();
    await screen.findByRole("heading", { name: "Echte Aloe" });
    expect(isPlainButton("Anfrage zurückziehen: Echte Aloe")).toBe(true);
    expect(filled()).toEqual([]);
  });

  it("a declined request shows its reason and has no withdraw button", async () => {
    server({
      sent: [
        side({ role: "recipient", otherName: "Anna", status: "declined", reason: "Zu klein" }),
      ],
    });
    show();
    await screen.findByRole("heading", { name: "Echte Aloe" });
    expect(screen.getByText("Abgelehnt")).toBeTruthy();
    expect(document.body.textContent ?? "").toContain("Grund: Zu klein");
    expect(screen.queryByRole("button", { name: /zurückziehen/ })).toBeNull();
  });
});

describe("US-SOZ-11 confirming the handover", () => {
  const accepted = (extra: Record<string, unknown> = {}) => side({ status: "accepted", ...extra });

  it("an accepted swap offers 'confirm handover' to the giver and sends it with the time zone", async () => {
    const posts = server({ received: [accepted()] }, () => response(200, { status: "waiting" }));
    show();
    await userEvent.click(
      await screen.findByRole("button", { name: "Übergabe bestätigen: Echte Aloe" }),
    );
    expect(await screen.findByText(/Deine Bestätigung ist gesichert/)).toBeTruthy();
    expect(posts[0]?.path).toBe("/swaps/s1/handover");
    expect(posts[0]?.body).toMatchObject({ timeZone: expect.any(String) });
    expect(posts[0]?.body["marker"]).toBeUndefined();
  });

  it("US-QS-32 F-0276 · the confirmation is the one filled button of the accepted request; Zusage zurückziehen is plain", async () => {
    server({ received: [accepted()] });
    show();
    await screen.findByRole("heading", { name: "Echte Aloe" });
    expect(filled().map((b) => b.textContent)).toEqual(["Übergabe bestätigen"]);
    expect(isPlainButton("Zusage zurückziehen: Echte Aloe")).toBe(true);
  });

  it("after my confirmation the page says I am waiting for the other side and the button is gone (P-09)", async () => {
    server({ received: [accepted({ confirmedGiver: true })] });
    show();
    await screen.findByRole("heading", { name: "Echte Aloe" });
    expect(document.body.textContent ?? "").toContain(
      "Deine Bestätigung ist gesichert. Sobald Ben auch bestätigt hat, wird übergeben.",
    );
    expect(screen.queryByRole("button", { name: /Übergabe bestätigen/ })).toBeNull();
  });

  it("US-QS-32 Q-120 F-0274 · the recipient sees no Kennzeichen field at first; the confirmation goes without a marker", async () => {
    const posts = server({ sent: [accepted({ role: "recipient", otherName: "Anna" })] }, () =>
      response(200, { status: "handed_over", receivedSpecimenId: "r1" }),
    );
    show();
    await screen.findByRole("heading", { name: "Echte Aloe" });
    expect(screen.queryByLabelText(/Kennzeichen/)).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Erhalt bestätigen: Echte Aloe" }));
    expect(await screen.findByText(/Die Übergabe ist abgeschlossen/)).toBeTruthy();
    expect(posts[0]?.body["marker"]).toBeUndefined();
  });

  it("US-QS-32 Q-120 F-0274 · when the recipient holds the species, the server asks for a marker: the field Kennzeichen shows with its hint, the second confirmation sends it", async () => {
    let first = true;
    const posts = server({ sent: [accepted({ role: "recipient", otherName: "Anna" })] }, () => {
      if (first) {
        first = false;
        return response(409, { error: { code: "specimen.marker_required", text: "raw" } });
      }
      return response(200, { status: "handed_over", receivedSpecimenId: "r1" });
    });
    show();
    await userEvent.click(
      await screen.findByRole("button", { name: "Erhalt bestätigen: Echte Aloe" }),
    );
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).not.toContain("raw");
    const field = await screen.findByLabelText(/Kennzeichen/);
    expect(field.getAttribute("placeholder")).toBe("z. B. Klammer oder rot");
    expect(screen.getByText("Unterscheidet deine Töpfe dieser Art.")).toBeTruthy();
    expect(screen.getByLabelText("Kennzeichen")).toBe(field);
    await userEvent.type(field, "rot");
    await userEvent.click(screen.getByRole("button", { name: "Erhalt bestätigen: Echte Aloe" }));
    expect(await screen.findByText(/Die Übergabe ist abgeschlossen/)).toBeTruthy();
    expect(posts[1]?.body).toMatchObject({ marker: "rot" });
  });

  it.each(["specimen.marker_taken", "specimen.name_taken"])(
    "US-QS-32 Q-120 F-0274 · after marker_required the refusal %s keeps the field Kennzeichen: the recipient changes the marker and the next confirmation sends the new one",
    async (code) => {
      const answers = [
        () => response(409, { error: { code: "specimen.marker_required", text: "raw" } }),
        () => response(409, { error: { code, text: "raw" } }),
        () => response(200, { status: "handed_over", receivedSpecimenId: "r1" }),
      ];
      const posts = server({ sent: [accepted({ role: "recipient", otherName: "Anna" })] }, () => {
        const next = answers.shift();
        return next ? next() : response(500, {});
      });
      show();
      const confirm = async () =>
        userEvent.click(
          await screen.findByRole("button", { name: "Erhalt bestätigen: Echte Aloe" }),
        );
      await confirm();
      const field = (await screen.findByLabelText(/Kennzeichen/)) as HTMLInputElement;
      await userEvent.type(field, "rot");
      await confirm();
      await waitFor(() => expect(posts).toHaveLength(2));
      const again = screen.getByLabelText("Kennzeichen") as HTMLInputElement;
      expect(again.value).toBe("rot");
      expect(again.disabled).toBe(false);
      await userEvent.clear(again);
      await userEvent.type(again, "blau");
      await confirm();
      expect(await screen.findByText(/Die Übergabe ist abgeschlossen/)).toBeTruthy();
      expect(posts[1]?.body).toMatchObject({ marker: "rot" });
      expect(posts[2]?.body).toMatchObject({ marker: "blau" });
    },
  );

  it("US-QS-32 US-SOZ-11 Q-149 F-0275 · the giver of a plant is told the handover is done and that the named plant is in the archive; the card keeps its row to the archive, once", async () => {
    const data = { received: [accepted({ type: "plant", specimenName: "Probe Pflanze A" })] };
    server(data, async () => {
      data.received = [
        side({
          status: "handed_over",
          type: "plant",
          specimenName: "Probe Pflanze A",
          specimenArchived: true,
          givenSpecimenId: "g1",
          handedOverAt: "2026-10-10T10:00:00.000Z",
        }),
      ];
      return response(200, { status: "handed_over" });
    });
    show();
    await userEvent.click(
      await screen.findByRole("button", { name: "Übergabe bestätigen: Echte Aloe" }),
    );
    expect(
      await screen.findByText(
        "Die Übergabe ist abgeschlossen. „Probe Pflanze A“ ist jetzt im Archiv.",
      ),
    ).toBeTruthy();
    expect(await screen.findByText("„Probe Pflanze A“ ist im Archiv.")).toBeTruthy();
    expect(screen.getAllByRole("link", { name: "Im Archiv ansehen" })).toHaveLength(1);
  });

  it("US-QS-32 US-SOZ-11 Q-149 F-0275 · a plant without a name still reads correctly after the handover (P-08: no invented name)", async () => {
    server({ received: [accepted({ type: "plant", specimenName: null })] }, () =>
      response(200, { status: "handed_over" }),
    );
    show();
    await userEvent.click(
      await screen.findByRole("button", { name: "Übergabe bestätigen: Echte Aloe" }),
    );
    expect(
      await screen.findByText("Die Übergabe ist abgeschlossen. Die Pflanze ist jetzt im Archiv."),
    ).toBeTruthy();
  });

  it("a refusal (marker needed) shows the German text of its code and keeps the form (P-10)", async () => {
    server({ sent: [accepted({ role: "recipient" })] }, () =>
      response(409, { error: { code: "specimen.marker_required", text: "raw server text" } }),
    );
    show();
    await userEvent.click(
      await screen.findByRole("button", { name: "Erhalt bestätigen: Echte Aloe" }),
    );
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).not.toContain("raw server text");
    expect(alert.textContent?.length).toBeGreaterThan(10);
    expect(await screen.findByLabelText(/Kennzeichen/)).toBeTruthy();
  });

  it("a requested or finished swap has no handover button", async () => {
    server({ received: [side({ swapId: "a" }), side({ swapId: "b", status: "handed_over" })] });
    for (const id of ["a", "b"]) {
      show(id);
      await screen.findByRole("heading", { name: "Echte Aloe" });
      expect(
        screen.queryByRole("button", { name: /Übergabe bestätigen|Erhalt bestätigen/ }),
      ).toBeNull();
      cleanup();
    }
  });
});

describe("US-SOZ-11 the giver's plant goes into the archive; a cutting or offshoot stays in the collection (Q-149, Q-85)", () => {
  const accepted = (extra: Record<string, unknown> = {}) => side({ status: "accepted", ...extra });
  const ARCHIVE_HREF = "/collection/archive";

  it("before the giver confirms a plant handover the page says the plant goes into the archive once the friend confirmed", async () => {
    server({ received: [accepted({ type: "plant", specimenName: "Probe Pflanze A" })] });
    show();
    expect(
      await screen.findByText("„Probe Pflanze A“ geht ins Archiv, sobald Ben bestätigt."),
    ).toBeTruthy();
  });

  it("US-SOZ-11 the friend confirmed first: the page says the plant goes into the archive with this confirmation", async () => {
    server({
      received: [
        accepted({ type: "plant", specimenName: "Probe Pflanze A", confirmedRecipient: true }),
      ],
    });
    show();
    expect(
      await screen.findByText("„Probe Pflanze A“ geht mit deiner Bestätigung ins Archiv."),
    ).toBeTruthy();
    expect(screen.queryByText(/sobald Ben bestätigt/)).toBeNull();
  });

  it("US-SOZ-11 the friend confirmed first and no name: the sentence still says it (P-08)", async () => {
    server({
      received: [accepted({ type: "plant", specimenName: null, confirmedRecipient: true })],
    });
    show();
    expect(
      await screen.findByText("Die Pflanze geht mit deiner Bestätigung ins Archiv."),
    ).toBeTruthy();
  });

  it("without a name the page still says the plant goes into the archive (P-08: no invented name)", async () => {
    server({ received: [accepted({ type: "plant", specimenName: null })] });
    show();
    expect(
      await screen.findByText("Die Pflanze geht ins Archiv, sobald Ben bestätigt."),
    ).toBeTruthy();
  });

  it("the giver's handed-over plant page names it as archived and opens the archive", async () => {
    server({
      received: [
        side({
          status: "handed_over",
          type: "plant",
          specimenName: "Probe Pflanze A",
          specimenArchived: true,
          givenSpecimenId: "g1",
          handedOverAt: "2026-10-10T10:00:00.000Z",
        }),
      ],
    });
    show();
    expect(await screen.findByText("„Probe Pflanze A“ ist im Archiv.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Im Archiv ansehen" }).getAttribute("href")).toBe(
      ARCHIVE_HREF,
    );
  });

  it("US-QS-32 · SG-TOUCH-02 the way into the archive is a row of a list with a chevron, not a bare link (issue 2295)", async () => {
    server({
      received: [
        side({
          status: "handed_over",
          type: "plant",
          specimenName: "Probe Pflanze A",
          specimenArchived: true,
          givenSpecimenId: "g1",
          handedOverAt: "2026-10-10T10:00:00.000Z",
        }),
      ],
    });
    show();
    const link = await screen.findByRole("link", { name: "Im Archiv ansehen" });
    expect(link.closest("li")).not.toBeNull();
    expect(link.querySelector("svg.lucide-chevron-right")).not.toBeNull();
  });

  it("US-SOZ-11 US-BES-07 a plant restored from the archive after the handover shows no archive line and no link", async () => {
    server({
      received: [
        side({
          status: "handed_over",
          type: "plant",
          specimenName: "Probe Pflanze A",
          specimenArchived: false,
          givenSpecimenId: "g1",
          handedOverAt: "2026-10-10T10:00:00.000Z",
        }),
      ],
    });
    show();
    await screen.findByRole("heading", { name: "Echte Aloe" });
    expect(screen.queryByText(/Archiv/)).toBeNull();
    expect(screen.queryByRole("link", { name: "Im Archiv ansehen" })).toBeNull();
  });

  it("a cutting has no archive wording before or after the confirmation; the mother plant stays in the collection", async () => {
    server({ received: [accepted({ type: "cutting", specimenName: "Probe Pflanze A" })] }, () =>
      response(200, { status: "handed_over" }),
    );
    show();
    await screen.findByRole("button", { name: "Übergabe bestätigen: Echte Aloe" });
    expect(screen.queryByText(/Archiv/)).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Übergabe bestätigen: Echte Aloe" }));
    expect(
      await screen.findByText(
        "Die Übergabe ist abgeschlossen. „Probe Pflanze A“ bleibt in deiner Sammlung.",
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/Archiv/)).toBeNull();
  });

  it.each(["cutting", "offshoot"])(
    "US-QS-32 US-SOZ-11 Q-149 F-0275 · a %s without a name says that the plant stays in the collection (P-08)",
    async (type) => {
      server({ received: [accepted({ type, specimenName: null })] }, () =>
        response(200, { status: "handed_over" }),
      );
      show();
      await userEvent.click(
        await screen.findByRole("button", { name: "Übergabe bestätigen: Echte Aloe" }),
      );
      expect(
        await screen.findByText(
          "Die Übergabe ist abgeschlossen. Deine Pflanze bleibt in deiner Sammlung.",
        ),
      ).toBeTruthy();
    },
  );

  it("an offshoot handed over shows no archive wording and no archive row", async () => {
    server({
      received: [
        side({
          status: "handed_over",
          type: "offshoot",
          specimenName: "Probe Pflanze A",
          givenSpecimenId: "g1",
          handedOverAt: "2026-10-10T10:00:00.000Z",
        }),
      ],
    });
    show();
    await screen.findByRole("heading", { name: "Echte Aloe" });
    expect(screen.queryByText(/Archiv/)).toBeNull();
    expect(screen.queryByRole("link", { name: "Im Archiv ansehen" })).toBeNull();
  });

  it("the recipient of a plant sees no archive wording: the new plant is in the recipient's collection", async () => {
    server({
      sent: [accepted({ role: "recipient", type: "plant", specimenName: "Probe Pflanze A" })],
    });
    show();
    await screen.findByRole("heading", { name: "Echte Aloe" });
    expect(screen.queryByText(/Archiv/)).toBeNull();
  });
});
