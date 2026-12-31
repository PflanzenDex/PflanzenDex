// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { plain } from "@/shared/testing/plain-text";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { hasOwnBorder, isFilled, isTinted } from "@/shared/ui/button.roles";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { ExchangePage } from "./exchange";
import { hasErrorMark } from "@/shared/testing/refusal-mark";
import { swipeSideways } from "@/shared/patterns/elements/side-swipe/side-swipe.test-helpers";

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const token = async () => "tok";
const SPECIMENS = [
  { id: "s1", name: "Haworthia", status: "plant" },
  { id: "s2", name: "Aloe", status: "archived" },
];
const health = { treatmentOpen: false, lastTreated: null };
const preview = (extra: Record<string, unknown> = {}) => ({
  specimenName: "Haworthia",
  shared: true,
  health,
  phase: null,
  offered: false,
  notice: "Manche Arten sind geschützt (CITES).",
  ...extra,
});
const offer = (extra: Record<string, unknown> = {}) => ({
  id: "o1",
  specimenId: "s1",
  specimenName: "Haworthia",
  type: "cutting",
  mode: "swap",
  wish: "Ableger",
  note: null,
  status: "open",
  createdAt: "2026-10-08T10:00:00.000Z",
  health: { treatmentOpen: false, lastTreated: { reason: "Wollläuse", doneAt: "2026-09-10" } },
  phase: "dormancy",
  ...extra,
});

function server(opts: { offers?: unknown[]; preview?: unknown; previewFails?: number } = {}) {
  let previewFails = opts.previewFails ?? 0;
  const state = { offers: opts.offers ?? [], preview: opts.preview ?? preview() };
  const calls: { method: string; path: string; body: unknown }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const u = new URL(String(url));
      const method = init?.method ?? "GET";
      if (method !== "GET") {
        const body = init?.body ? JSON.parse(String(init.body)) : undefined;
        calls.push({ method, path: u.pathname, body });
        if (u.pathname.startsWith("/sharing/")) {
          state.preview = preview({ shared: true });
          return response(200, { share: "friends" });
        }
        state.offers = [offer(), ...state.offers];
        return response(201, offer());
      }
      if (u.pathname === "/offers") return response(200, { offers: state.offers });
      if (u.pathname === "/offers/preview") {
        if (previewFails > 0) {
          previewFails -= 1;
          return response(500, { error: { code: "system.unexpected", text: "raw" } });
        }
        return response(200, state.preview);
      }
      if (u.pathname === "/specimens") return response(200, { specimens: SPECIMENS });
      if (u.pathname === "/swaps/history") return response(200, { entries: [] });
      if (u.pathname === "/swaps") return response(200, { received: [], sent: [] });
      if (u.pathname === "/exchange/offers") return response(200, { offers: [] });
      if (u.pathname === "/sharing") return response(200, { shared: [] });
      return response(404, {});
    }),
  );
  return calls;
}
const view = (path = "/") =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <AnnouncerProvider>
        <ExchangePage api="http://api" token={token} />
      </AnnouncerProvider>
    </MemoryRouter>,
  );

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  setViewportWidth(360);
});

/** The "+" of the bar: the one "Angebot anlegen" button without a visible text. */
function barPlus(): HTMLElement {
  const plus = screen
    .getAllByRole("button", { name: "Angebot anlegen" })
    .find((b) => b.textContent === "");
  if (!plus) throw new Error("the bar has no + named Angebot anlegen");
  return plus;
}

describe("US-SOZ-08 US-QS-20 exchange page: my offers and the dialog", () => {
  it("US-SOZ-08 · US-QS-32 · SG-LIST-02 an empty list says what to do next, and the bar has no + beside that step (P-09)", async () => {
    server();
    view();
    expect(await screen.findByText("Noch kein Angebot")).toBeTruthy();
    // The empty list carries the one action (#2012); it is the only button of that name.
    await vi.waitFor(() =>
      expect(screen.getAllByRole("button", { name: "Angebot anlegen" })).toHaveLength(1),
    );
    expect(screen.getByRole("button", { name: "Angebot anlegen" }).textContent).not.toBe("");
    expect(screen.getByRole("link", { name: "Zurück zu Freunde" }).getAttribute("href")).toBe(
      "/friends",
    );
  });

  it("US-SOZ-08 · US-QS-20 the form is a layer behind 'Angebot anlegen', not stacked above the list", async () => {
    server({ offers: [offer()] });
    view();
    await screen.findByRole("grid", { name: "Meine Angebote" });
    expect(screen.queryByLabelText("Pflanze", { selector: "select" })).toBeNull();
    await userEvent.click(barPlus());
    expect(await screen.findByLabelText("Pflanze", { selector: "select" })).toBeTruthy();
  });

  it("US-QS-20 my offers are one scrolling list and the other parts open one at a time behind a switch", async () => {
    // The list of a page scrolls at every width (US-QS-15, SG-LIST-01): every offer, no pages, also from 768 px.
    setViewportWidth(1024);
    server({
      offers: [1, 2, 3, 4].map((n) => offer({ id: `o${n}`, specimenName: `Pflanze ${n}` })),
    });
    view();
    const list = await screen.findByRole("grid", { name: "Meine Angebote" });
    expect(within(list).getAllByRole("row")).toHaveLength(4);
    expect(screen.queryByText(/^Seite \d+ von \d+$/)).toBeNull();
    expect(screen.queryByRole("heading", { name: "Tauschverlauf" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Verlauf" }));
    expect(await screen.findByRole("heading", { name: "Tauschverlauf" })).toBeTruthy();
    expect(screen.queryByRole("grid", { name: "Meine Angebote" })).toBeNull();
  });

  it("US-QS-34 · SG-TOUCH-07 a sideways swipe below the switch of the exchange opens the next part, as a tap does", async () => {
    server({ offers: [offer()] });
    view();
    swipeSideways(await screen.findByRole("grid", { name: "Meine Angebote" }));
    expect(screen.queryByRole("grid", { name: "Meine Angebote" })).toBeNull();
    const parts = within(screen.getByRole("group", { name: "Bereich" }));
    const second = parts.getAllByRole("button")[1];
    expect(second?.getAttribute("aria-pressed")).toBe("true");
    expect(document.activeElement).toBe(second);
  });

  it("US-QS-20 · US-QS-15 · issue 1157 the exchange fills one screen and its lists page by the free height", async () => {
    server({ offers: [offer()] });
    const { container } = view();
    const list = await screen.findByRole("grid", { name: "Meine Angebote" });
    expect(list.hasAttribute("data-page-fit")).toBe(false);
    expect(container.querySelector("[data-scroll-region]")).toBeNull();
  });

  it("US-SOZ-08 US-QS-32 · F-0276 an offer is one flat row: the plant, one line with kind, mode and state, and a link to its page", async () => {
    server({ offers: [offer()] });
    view();
    const list = await screen.findByRole("grid", { name: "Meine Angebote" });
    const row = within(list).getByRole("row");
    expect(within(row).getByText("Haworthia")).toBeTruthy();
    expect(plain(row.querySelector("[data-row-meta]")?.textContent)).toBe(
      "Steckling · Tauschen · Offen",
    );
    expect(within(row).getByRole("link").getAttribute("href")).toBe("/friends/exchange/offers/o1");
    // The wish, the health details and the withdraw button belong to the page of the offer, not to the list.
    expect(row.textContent).not.toContain("Wunsch");
    expect(within(row).queryByRole("button")).toBeNull();
  });

  it("US-SOZ-08 the dialog offers only active specimens and shows the plant law notice for the chosen one", async () => {
    server();
    view("/?sheet=offer");
    const select = await screen.findByLabelText("Pflanze");
    expect(within(select).queryByRole("option", { name: "Aloe" })).toBeNull();
    await userEvent.selectOptions(select, "s1");
    expect(await screen.findByText(/CITES/)).toBeTruthy();
    expect(screen.getByText("Keine Behandlung bekannt")).toBeTruthy();
  });

  it("US-QS-24 the offer form: the wish and the note sit behind Mehr Angaben, the offer sits in the bar with Abbrechen, not in a sticky footer, and no heading repeats the layer title", async () => {
    server();
    view("/?sheet=offer");
    await screen.findByLabelText("Pflanze");
    const region = screen.getByRole("region", { name: "Angebot anlegen" });
    expect(within(region).queryByRole("heading")).toBeNull();
    const more = screen
      .getByLabelText("Wunsch (optional)")
      .closest("details") as HTMLDetailsElement;
    expect(more.open).toBe(false);
    expect(more.contains(screen.getByLabelText("Hinweis (optional)"))).toBe(true);
    const offer = screen.getByRole("button", { name: "Angebot erstellen" });
    const cancel = screen.getByRole("button", { name: "Abbrechen" });
    expect(cancel.compareDocumentPosition(offer) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    // One top bar holds both (SG-SHEET-04): Abbrechen in its leading cell, the confirming action in its trailing cell.
    expect(cancel.closest("[data-top-bar]")).not.toBeNull();
    expect(cancel.closest("[data-top-bar]")).toBe(offer.closest("[data-top-bar]"));
    expect(document.querySelector("[class*='sticky'][class*='bottom-0']")).toBeNull();
  });

  it("US-SOZ-08 a private specimen cannot be offered until it is shared; the dialog sets the sharing", async () => {
    const calls = server({ preview: preview({ shared: false }) });
    view("/?sheet=offer");
    await userEvent.selectOptions(await screen.findByLabelText("Pflanze"), "s1");
    expect(await screen.findByText(/nicht für Freunde freigegeben/)).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: "Angebot erstellen" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    await userEvent.click(screen.getByRole("button", { name: "Jetzt für Freunde freigeben" }));
    expect(await screen.findByText(/Freigegeben: Freunde sehen diese Pflanze/)).toBeTruthy();
    expect(calls[0]).toMatchObject({ method: "PUT", path: "/sharing/specimens/s1" });
    await vi.waitFor(() =>
      expect(
        (screen.getByRole("button", { name: "Angebot erstellen" }) as HTMLButtonElement).disabled,
      ).toBe(false),
    );
  });

  it("US-QS-32 · SG-BTN-01 the sharing action in the notice of the form is tinted", async () => {
    server({ preview: preview({ shared: false }), offers: [offer()] });
    view("/?sheet=offer");
    await userEvent.selectOptions(await screen.findByLabelText("Pflanze"), "s1");
    const share = await screen.findByRole("button", { name: "Jetzt für Freunde freigeben" });
    expect(isTinted(share)).toBe(true);
    expect(hasOwnBorder(share)).toBe(false);
  });

  it("US-QS-32 · SG-STATE-03 a preview that cannot be read is the error notice with its mark, and 'Erneut versuchen' reads it", async () => {
    server({ previewFails: 1 });
    view("/?sheet=offer");
    await userEvent.selectOptions(await screen.findByLabelText("Pflanze"), "s1");
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Die Angaben zur Pflanze konnten nicht geladen werden.");
    expect(hasErrorMark(alert)).toBe(true);
    await userEvent.click(within(alert).getByRole("button", { name: "Erneut versuchen" }));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });

  it("US-SOZ-08 an open treatment needs an explicit confirmation before the offer can be made", async () => {
    const calls = server({
      preview: preview({ health: { treatmentOpen: true, lastTreated: null } }),
    });
    view("/?sheet=offer");
    await userEvent.selectOptions(await screen.findByLabelText("Pflanze"), "s1");
    expect(await screen.findByText("Behandlung offen")).toBeTruthy();
    const button = screen.getByRole("button", { name: "Angebot erstellen" }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    await userEvent.click(screen.getByRole("checkbox", { name: /Es läuft noch eine Behandlung/ }));
    expect(button.disabled).toBe(false);
    await userEvent.type(screen.getByLabelText("Wunsch (optional)"), "Ableger");
    await userEvent.click(button);
    expect(await screen.findByText(/Das Angebot ist erstellt/)).toBeTruthy();
    expect(calls[0]?.body).toEqual({
      specimenId: "s1",
      type: "cutting",
      mode: "swap",
      wish: "Ableger",
      confirmTreatment: true,
    });
  });

  it("US-QS-32 · Q-71 · F-0268 the offer is the + in the bar, named after its step, and the match link is a plain button", async () => {
    server({ offers: [offer()] });
    view();
    await screen.findByRole("grid", { name: "Meine Angebote" });
    expect(barPlus().closest("[data-page-header]")).not.toBeNull();
    const match = screen.getByRole("link", { name: "Passende Angebote" }).className.split(/\s+/);
    expect(match).toContain("text-primary");
    expect(match.some((c) => /^bg-/.test(c))).toBe(false);
  });

  it("US-QS-32 · SG-LIST-02 the step of the empty list is filled, the only add action of the view", async () => {
    server();
    view();
    await screen.findByText("Noch kein Angebot");
    const buttons = screen.getAllByRole("button", { name: "Angebot anlegen" });
    expect(buttons).toHaveLength(1);
    expect(isFilled(buttons[0] as HTMLElement)).toBe(true);
  });

  it("US-QS-32 · SG-LIST-02 the other parts keep the + while my list is empty", async () => {
    server();
    view("/?part=requests");
    await vi.waitFor(() => expect((barPlus() as HTMLButtonElement).disabled).toBe(false));
  });

  it("US-QS-07 · US-SOZ-08 a created offer closes the layer and is confirmed in the live region, without the open-offer line (issue 1696, US-QS-32)", async () => {
    // The server answers the create with "o1", so the offer listed before has another id.
    server({ offers: [offer({ id: "o0" })] });
    view();
    await screen.findByRole("grid", { name: "Meine Angebote" });
    const opener = barPlus();
    await userEvent.click(opener);
    await userEvent.selectOptions(await screen.findByLabelText("Pflanze"), "s1");
    await screen.findByText("Keine Behandlung bekannt");
    await userEvent.click(screen.getByRole("button", { name: "Angebot erstellen" }));
    await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await vi.waitFor(() => expect(document.activeElement).toBe(opener));
    expect(screen.getAllByText(/Das Angebot ist erstellt/)).toHaveLength(1);
    expect(screen.queryByText(/schon ein offenes Angebot/)).toBeNull();
  });

  it("US-SOZ-08 · US-QS-32 · SG-STATE-03 a refused offer is the error card with its mark in the dialog (P-10)", async () => {
    server();
    const answer = vi.mocked(fetch).getMockImplementation();
    vi.mocked(fetch).mockImplementation(async (url, init) =>
      init?.method === "POST"
        ? response(404, { error: { code: "specimen.not_found", text: "raw" } })
        : (answer?.(url, init) ?? response(404, {})),
    );
    view("/?sheet=offer");
    await userEvent.selectOptions(await screen.findByLabelText("Pflanze"), "s1");
    const create = screen.getByRole("button", { name: "Angebot erstellen" });
    await waitFor(() => expect((create as HTMLButtonElement).disabled).toBe(false));
    await userEvent.click(create);
    expect(hasErrorMark(await screen.findByRole("alert"))).toBe(true);
  });

  it("US-SOZ-08 a specimen with an open offer cannot be offered twice", async () => {
    server({ preview: preview({ offered: true }) });
    view("/?sheet=offer");
    await userEvent.selectOptions(await screen.findByLabelText("Pflanze"), "s1");
    expect(await screen.findByText(/schon ein offenes Angebot/)).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: "Angebot erstellen" }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });
});

describe("US-QS-32 the offer form tells what friends see and who reads the texts", () => {
  it("US-QS-32 · F-0268 one visibility line stands on the page at every width", async () => {
    setViewportWidth(360);
    server();
    view();
    expect(await screen.findByText("Nur deine Freunde sehen deine Angebote.")).toBeTruthy();
  });

  it("US-QS-32 · F-0268 once a plant is picked the form says what friends see, from the list of the page 'Was Freunde sehen'", async () => {
    server();
    view("/?sheet=offer");
    const select = await screen.findByLabelText("Pflanze");
    expect(screen.queryByText(/^Freunde sehen:/)).toBeNull();
    await userEvent.selectOptions(select, "s1");
    expect(
      await screen.findByText(
        "Freunde sehen: Art, Name der Pflanze, Angebotsform, Tausch oder Abgabe, Wunsch, Hinweis, offene oder letzte Behandlung, Ruhephase und Fotos (wenn geteilt).",
      ),
    ).toBeTruthy();
  });

  it("US-QS-32 · F-0268 the wish and the note say that friends read them", async () => {
    server();
    view("/?sheet=offer");
    await screen.findByLabelText("Pflanze");
    const wish = screen.getByLabelText("Wunsch (optional)");
    const note = screen.getByLabelText("Hinweis (optional)");
    expect(wish.getAttribute("aria-describedby")).toBeTruthy();
    expect(document.getElementById(wish.getAttribute("aria-describedby") ?? "")?.textContent).toBe(
      "Freunde lesen das.",
    );
    expect(document.getElementById(note.getAttribute("aria-describedby") ?? "")?.textContent).toBe(
      "Freunde lesen das.",
    );
  });

  it("US-QS-32 · F-0271 the offer kind is named Angebotsform and no option contains 'Art'", async () => {
    server();
    view("/?sheet=offer");
    const kind = await screen.findByLabelText("Angebotsform");
    const options = within(kind)
      .getAllByRole("option")
      .map((o) => o.textContent);
    expect(options).toEqual(["Steckling", "Pflanze", "Ableger"]);
    expect(options.some((o) => /Art/.test(o ?? ""))).toBe(false);
  });

  it("US-QS-32 · F-0275 without a plant the layer says so and offers 'Pflanze anlegen' instead of the form", async () => {
    server();
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (url) => {
        const u = new URL(String(url));
        if (u.pathname === "/specimens") return response(200, { specimens: [] });
        if (u.pathname === "/offers") return response(200, { offers: [] });
        return response(200, {});
      }),
    );
    view("/?sheet=offer");
    expect(await screen.findByText("Noch keine Pflanze zum Anbieten.")).toBeTruthy();
    const create = screen.getByRole("link", { name: "Pflanze anlegen" });
    expect(create.getAttribute("href")).toBe("/collection/new");
    expect(screen.queryByLabelText("Pflanze", { selector: "select" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Angebot erstellen" })).toBeNull();
  });
});

describe("US-QS-14 · US-QS-15 the exchange is a sub-page with one page header", () => {
  it("US-QS-14 has exactly one h1 while the exchange loads, and its page header names the way back", async () => {
    server();
    view();
    expect(screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent)).toEqual([
      "Tauschbörse",
    ]);
    expect(screen.getByRole("link", { name: "Zurück zu Freunde" }).getAttribute("href")).toBe(
      "/friends",
    );
    expect(await screen.findByText("Noch kein Angebot")).toBeTruthy();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });
});
