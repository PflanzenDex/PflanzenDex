// @vitest-environment jsdom
import type { OperatorOverview } from "@pflanzendex/core";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BrowserRouter, MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseAmount } from "../../schemas";
import { OperatorSectionPage } from "../operator-section/operator-section";
import { OperatorPage } from "./operator-page";
import { delayLoads } from "@/shared/ui/skeleton.loading-contract";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { expectWholeParts } from "@/shared/testing/meta-parts";
import { plain } from "@/shared/testing/plain-text";
import { filledIn, hasOwnBorder, isPlain, isTinted } from "@/shared/ui/button.roles";
import { hasErrorMark } from "@/shared/testing/refusal-mark";
import {
  expectInactiveOffline,
  goOffline,
  goOnline,
  OFFLINE_REASON,
} from "@/shared/testing/network-state";

const token = async () => "tok";
const json = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

const overview = (over: Partial<OperatorOverview> = {}): OperatorOverview => ({
  accounts: 12,
  activeAccounts: 5,
  activeWindowDays: 30,
  cost: null,
  costPerUser: { known: false, reason: "no_figure" },
  invitationOnly: false,
  invitations: [],
  invitationTotal: over.invitations?.length ?? 0,
  ...over,
});

type Handler = (url: string, init: RequestInit) => Promise<Response>;
let current: OperatorOverview;
let deletions: unknown;
/** Every invitation the server holds, when a test needs more than the overview lists; else the overview's own (issue 1613). */
let invitationsAll: OperatorOverview["invitations"] | undefined;
/** Holds the answer of `/operator/deletions` until the test releases it (issue 1722). */
let deletionsGate: Promise<void> | undefined;
let calls: { method: string; path: string; body: unknown; headers: Record<string, string> }[];

function serve(extra: Handler = () => json(404, {})) {
  calls = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (input, init = {}) => {
      const path = String(input).replace("http://api", "");
      const method = init.method ?? "GET";
      const body = init.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({ method, path, body, headers: init.headers as Record<string, string> });
      if (path === "/operator/overview") return json(200, current);
      if (path.startsWith("/operator/invitations?") && method === "GET") {
        const query = new URL(path, "http://api").searchParams;
        const offset = Number(query.get("offset"));
        const limit = Number(query.get("limit"));
        const all = invitationsAll ?? current.invitations;
        const invitations = all.slice(offset, offset + limit);
        return json(200, { invitations, total: all.length, offset, limit });
      }
      if (path === "/operator/introduction")
        return json(200, {
          windowDays: 90,
          settleDays: 7,
          minAccounts: 5,
          accounts: 0,
          steps: { value: 2, targetMet: true },
          medianSecondsToFirstPlant: { known: false, reason: "too_few_accounts" },
          withoutPlantPercent: { known: false, reason: "too_few_accounts" },
        });
      if (path === "/operator/deletions") {
        if (deletionsGate) await deletionsGate;
        return json(200, deletions);
      }
      return extra(path, init);
    }),
  );
}

beforeEach(() => {
  current = overview();
  deletions = { warningDays: 7, near: [], past: [], identityRemovals: [] };
  deletionsGate = undefined;
  invitationsAll = undefined;
  serve();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  setViewportWidth(360);
});

/** The two pages of the operator area at their addresses: the rows, and each read view as a page of its own (HIG). */
const areaRoutes = (
  <Routes>
    <Route path="/operator" element={<OperatorPage api="http://api" token={token} />} />
    <Route
      path="/operator/:section"
      element={<OperatorSectionPage api="http://api" token={token} />}
    />
  </Routes>
);

/** The area in a router, because each page has its address and each sheet lives in it (`?sheet=`, US-QS-15). */
const show = (path = "/operator") =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <AnnouncerProvider>{areaRoutes}</AnnouncerProvider>
    </MemoryRouter>,
  );

const open = async () => {
  show();
  await screen.findByRole("heading", { name: "Betreiber" });
  // The topics arrive through the data layer after the heading.
  await screen.findByRole("link", { name: /^Zahlen/ });
};

/** Opens the sheet of a topic that asks for input (the codes), the way a person does: its row names the topic (US-QS-15). */
const topic = async (name: RegExp) => {
  await userEvent.click(screen.getByRole("button", { name }));
  return screen.findByRole("dialog");
};

/** The figures of the page "Zahlen" once they have loaded: the box of the list with the accounts and the costs. */
const figures = async () =>
  (await screen.findByText("Konten")).closest("dl")?.parentElement as HTMLElement;

/** The page "Zahlen" at its own address; it answers its figures. */
const numbers = async () => {
  show("/operator/zahlen");
  await screen.findByRole("heading", { name: "Zahlen" });
  return figures();
};

/** The button of the page "Zahlen" that opens the sheet of the cost, and the sheet it opens. */
const enterCost = async () => {
  await userEvent.click(screen.getByRole("button", { name: /^Kosten (eintragen|ändern)$/ }));
  return screen.findByRole("dialog", { name: "Monatliche Kosten" });
};

const openCost = async () => {
  await numbers();
  return enterCost();
};

const fact = (facts: HTMLElement, label: string) =>
  within(facts).getByText(label).nextElementSibling?.textContent ?? "";

describe("US-ACC-05 operator area: counts, no content", () => {
  it("US-ACC-05 shows accounts and active users, and the cost per user as unknown (P-08)", async () => {
    const facts = await numbers();
    expect(fact(facts, "Konten")).toBe("12");
    expect(fact(facts, "Aktive Konten (letzte 30 Tage)")).toBe("5");
    expect(fact(facts, "Kosten pro aktivem Konto")).toMatch(/^unbekannt/);
    expect(facts.textContent).not.toMatch(/€|EUR|\$/);
  });

  it("US-ACC-05 · US-QS-15 SG-SHAPE-03 the topics are rows of one inset grouped list", async () => {
    await open();
    const link = screen.getByRole("link", { name: /^Zahlen/ });
    const group = link.closest("ul") as HTMLElement;
    expect(group.className.split(" ")).toContain("bg-card");
    expect(within(group).getByRole("switch")).toBeTruthy();
    expect(within(group).getByRole("button", { name: /Einladungscodes/ })).toBeTruthy();
    expect(within(group).getAllByRole("listitem")).toHaveLength(5);
  });

  it("US-ACC-05 shows no email, name or plant data of any account", async () => {
    current = overview({
      invitations: [
        {
          id: "i1",
          createdAt: "2026-10-04T10:00:00.000Z",
          expiresAt: "2026-10-11T10:00:00.000Z",
          redeemedAt: null,
          withdrawnAt: null,
          status: "open",
        },
      ],
    });
    serve();
    await open();
    expect(document.body.textContent).not.toMatch(/@|Pflanze|Art /);
  });

  it("US-ACC-05 a plant keeper's refusal (403 access.denied) is shown with a way to reload (P-09, P-10)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(() =>
        json(403, { error: { code: "access.denied", text: "Darauf hast du keinen Zugriff." } }),
      ),
    );
    show();
    expect(await screen.findByText("Darauf hast du keinen Zugriff.")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Erneut versuchen/ })).toBeTruthy();
  });
});

describe("US-ACC-05 monthly cost and cost per user", () => {
  it("US-ACC-05 without a figure: the cost says 'nicht eingetragen' and the cost per user 'unbekannt' on the page, each once (P-08, P-09)", async () => {
    const facts = await numbers();
    expect(fact(facts, "Monatliche Kosten")).toBe("nicht eingetragen");
    expect(fact(facts, "Kosten pro aktivem Konto")).toBe("unbekannt");
    // The next step is one button on the page, outside the figures (P-09).
    expect(within(facts).queryByRole("button")).toBeNull();
    expect(screen.getByRole("button", { name: "Kosten eintragen" })).toBeTruthy();
    expect(within(facts).getAllByText("Monatliche Kosten")).toHaveLength(1);
  });

  it("US-ACC-05 Kosten eintragen opens the sheet Monatliche Kosten with its form over the page Zahlen (HIG)", async () => {
    await numbers();
    const dialog = await enterCost();
    expect(within(dialog).getByRole("heading", { name: "Monatliche Kosten" })).toBeTruthy();
    expect(within(dialog).getByLabelText("Betrag")).toBeTruthy();
    // The page stays below the sheet: its address names both (`?sheet=kosten`).
    expect(screen.getByRole("heading", { name: "Zahlen", hidden: true })).toBeTruthy();
  });

  it("US-ACC-05 with a figure: the cost with its month and the amount per user with 'manuell eingetragen', and Kosten ändern", async () => {
    current = overview({
      cost: { amountCents: 4999, currency: "EUR", month: "2026-09" },
      costPerUser: {
        known: true,
        amountCents: 1000,
        currency: "EUR",
        month: "2026-09",
        source: "manual",
      },
    });
    const facts = await numbers();
    // The month stands with the cost only; the per-user line says its source (each fact once, US-QS-15).
    expect(plain(fact(facts, "Monatliche Kosten"))).toBe(plain("49,99\u00a0€ (September 2026)"));
    expect(fact(facts, "Kosten pro aktivem Konto")).toMatch(/^10,00\s€ \(manuell eingetragen\)$/);
    expect(screen.queryByRole("button", { name: "Kosten eintragen" })).toBeNull();
    expect(screen.getByRole("button", { name: "Kosten ändern" })).toBeTruthy();
  });

  it("US-ACC-05 a figure without active users: cost per user unknown with the reason", async () => {
    current = overview({
      activeAccounts: 0,
      cost: { amountCents: 4999, currency: "EUR", month: "2026-09" },
      costPerUser: { known: false, reason: "no_active_accounts" },
    });
    const facts = await numbers();
    expect(fact(facts, "Kosten pro aktivem Konto")).toBe(
      "unbekannt: es gibt noch keine aktiven Konten",
    );
  });

  it("US-QS-24 US-ACC-05 the cost form has no heading that repeats the layer title and its save sits in the bar with Abbrechen, not in a sticky footer", async () => {
    serve(() => json(404, {}));
    await openCost();
    const save = screen.getByRole("button", { name: "Kosten sichern" });
    // The bar may be drawn outside the form (the sheet's bar); the button names its form.
    const form = document.getElementById(save.getAttribute("form") ?? "");
    expect(form?.querySelector("h1, h2, h3")).toBeNull();
    const cancel = screen.getByRole("button", { name: "Abbrechen" });
    expect(cancel.compareDocumentPosition(save) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    // One top bar holds both (SG-SHEET-04): Abbrechen in its leading cell, the confirming action in its trailing cell.
    expect(cancel.closest("[data-top-bar]")).not.toBeNull();
    expect(cancel.closest("[data-top-bar]")).toBe(save.closest("[data-top-bar]"));
    expect(document.querySelector("[class*='sticky'][class*='bottom-0']")).toBeNull();
  });

  it("US-ACC-05 saving sends the amount in cents with a repeat-guard key and reloads the numbers", async () => {
    serve((path, init) =>
      path === "/operator/cost" && init.method === "PUT"
        ? json(200, JSON.parse(String(init.body)))
        : json(404, {}),
    );
    await openCost();
    const amount = screen.getByLabelText("Betrag");
    await userEvent.type(amount, "1.234,5");
    const month = screen.getByLabelText("Monat");
    await userEvent.selectOptions(month, "2026-09");
    await userEvent.click(screen.getByRole("button", { name: "Kosten sichern" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByText("Monatliche Kosten gesichert.")).toBeTruthy();
    const writes = calls.filter((c) => c.method === "PUT");
    expect(writes.map((w) => [w.path, w.body])).toEqual([
      ["/operator/cost", { amountCents: 123450, currency: "EUR", month: "2026-09" }],
    ]);
    expect(
      writes[0]?.headers["idempotency-key"] ?? writes[0]?.headers["Idempotency-Key"],
    ).toBeTruthy();
    expect(calls.filter((c) => c.path === "/operator/overview").length).toBe(2);
  });

  it("US-ACC-05 an invalid amount or currency is refused before sending, with what to do (P-10)", async () => {
    await openCost();
    await userEvent.type(screen.getByLabelText("Betrag"), "12,345");
    await userEvent.click(screen.getByRole("button", { name: "Kosten sichern" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/zum Beispiel 12,50/);
    await userEvent.clear(screen.getByLabelText("Betrag"));
    await userEvent.type(screen.getByLabelText("Betrag"), "12,50");
    await userEvent.clear(screen.getByLabelText("Währung"));
    await userEvent.type(screen.getByLabelText("Währung"), "E1");
    await userEvent.click(screen.getByRole("button", { name: "Kosten sichern" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/drei Buchstaben/);
    expect(calls.filter((c) => c.method === "PUT")).toEqual([]);
  });

  it("US-ACC-05 a refusal of the server (future month) stays visible", async () => {
    serve(() =>
      json(400, {
        error: {
          code: "operator_cost.month_in_future",
          text: "Dieser Monat liegt in der Zukunft. Trage die Kosten eines Monats ein, der schon begonnen hat.",
        },
      }),
    );
    await openCost();
    await userEvent.type(screen.getByLabelText("Betrag"), "10");
    await userEvent.click(screen.getByRole("button", { name: "Kosten sichern" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/Zukunft/);
  });

  it.each([
    ["12,50", 1250],
    ["1.234,5", 123450],
    ["1234.50", 123450],
    ["1.500", 150000],
    ["1,5", 150],
    ["1.5", 150],
    ["1.23,4", null],
    ["0", 0],
    [" 7 ", 700],
    ["1000000", 100000000],
    ["12,345", null],
    ["-3", null],
    ["abc", null],
    ["1000000,01", null],
    ["", null],
  ])("US-ACC-05 reads the amount %j as %j cents", (text, cents) => {
    expect(parseAmount(text)).toBe(cents);
  });
});

describe("US-ACC-05 · US-QS-32 a saved cost closes its sheet (SG-SHEET-01, SG-FEED-01)", () => {
  const figure = { amountCents: 1250, currency: "EUR", month: "2026-09" };
  /** The server keeps the figure that was written; the overview of the next load has it. */
  const stored = () =>
    serve((path, init) => {
      if (path !== "/operator/cost" || init.method !== "PUT") return json(404, {});
      current = overview({ cost: JSON.parse(String(init.body)) });
      return json(200, current.cost);
    });

  it("US-ACC-05 US-QS-32 the sheet closes, the live region says it once and the focus returns to the button, which now says Kosten ändern", async () => {
    stored();
    await openCost();
    await userEvent.type(screen.getByLabelText("Betrag"), "12,50");
    await userEvent.selectOptions(screen.getByLabelText("Monat"), figure.month);
    await userEvent.click(screen.getByRole("button", { name: "Kosten sichern" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const said = screen.getAllByText("Monatliche Kosten gesichert.");
    expect(said).toHaveLength(1);
    expect(said[0]?.getAttribute("aria-live")).toBe("polite");
    const button = await screen.findByRole("button", { name: "Kosten ändern" });
    await waitFor(() => expect(document.activeElement).toBe(button));
    expect(plain(fact(await figures(), "Monatliche Kosten"))).toBe(
      plain("12,50\u00a0€ (September 2026)"),
    );
  });

  it("US-ACC-05 US-QS-32 opened again the sheet has no leftover success line (P-10)", async () => {
    stored();
    await openCost();
    await userEvent.type(screen.getByLabelText("Betrag"), "12,50");
    await userEvent.click(screen.getByRole("button", { name: "Kosten sichern" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const dialog = await enterCost();
    expect(within(dialog).queryByRole("status")).toBeNull();
    expect((within(dialog).getByLabelText("Betrag") as HTMLInputElement).value).toBe("12,50");
  });

  it("US-ACC-05 US-QS-32 a refused save keeps the sheet open with the error (P-10)", async () => {
    serve(() =>
      json(400, {
        error: {
          code: "operator_cost.month_in_future",
          text: "Dieser Monat liegt in der Zukunft. Trage die Kosten eines Monats ein, der schon begonnen hat.",
        },
      }),
    );
    const dialog = await openCost();
    await userEvent.type(within(dialog).getByLabelText("Betrag"), "10");
    await userEvent.click(within(dialog).getByRole("button", { name: "Kosten sichern" }));
    expect((await within(dialog).findByRole("alert")).textContent).toMatch(/Zukunft/);
    expect(screen.getByRole("dialog", { name: "Monatliche Kosten" })).toBeTruthy();
    expect((within(dialog).getByLabelText("Betrag") as HTMLInputElement).value).toBe("10");
  });
});

describe("US-ACC-05 · US-QS-32 registration mode is a switch on the overview", () => {
  /** The page with the announcer the app shell mounts above it: a saved switch is said through it (SG-FEED-04). */
  const showAnnounced = () =>
    render(
      <MemoryRouter initialEntries={["/operator"]}>
        <AnnouncerProvider>{areaRoutes}</AnnouncerProvider>
      </MemoryRouter>,
    );
  const announced = () =>
    document.querySelector<HTMLElement>('.sr-only[aria-live="polite"]')?.textContent ?? "";
  const mode = () => screen.findByRole("switch", { name: "Nur mit Einladungscode" });

  it("US-ACC-05 · SG-CTRL-02 the row 'Nur mit Einladungscode' is a switch on the page, off while registration is open, and opens no layer", async () => {
    await open();
    const toggle = await mode();
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    const line = document.getElementById(toggle.getAttribute("aria-describedby") ?? "");
    expect(line?.textContent).toContain("Bestehende Konten melden sich");
    expect(screen.queryByRole("button", { name: /^Registrierung/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Nur mit Einladungscode erlauben" })).toBeNull();
    cleanup();
    current = overview({ invitationOnly: true });
    serve();
    await open();
    expect((await mode()).getAttribute("aria-checked")).toBe("true");
  });

  it("US-ACC-05 switching on sends one write with a repeat-guard key; the switch is the result and the announcer says it once", async () => {
    let answer: () => void = () => undefined;
    serve(
      (path, init) =>
        new Promise<Response>((resolve) => {
          if (path !== "/operator/registration" || init.method !== "PUT")
            return resolve(new Response("{}", { status: 404 }));
          answer = () => {
            current = overview({ invitationOnly: true });
            resolve(new Response(JSON.stringify({ invitationOnly: true }), { status: 200 }));
          };
        }),
    );
    showAnnounced();
    await screen.findByRole("link", { name: /^Zahlen/ });
    const toggle = await mode();
    const user = userEvent.setup();
    await user.dblClick(toggle);
    answer();
    await waitFor(() =>
      expect(announced()).toMatch(/Registrierung: ab jetzt nur mit Einladungscode/),
    );
    await waitFor(() =>
      expect(
        screen.getByRole("switch", { name: "Nur mit Einladungscode" }).getAttribute("aria-checked"),
      ).toBe("true"),
    );
    const writes = calls.filter((c) => c.method === "PUT");
    expect(writes).toHaveLength(1);
    expect(writes[0]?.body).toEqual({ invitationOnly: true });
    expect(writes[0]?.headers["Idempotency-Key"]).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("US-ACC-05 · P-10 a refused save keeps the switch where it was and shows the German text at its row", async () => {
    serve((path, init) =>
      path === "/operator/registration" && init.method === "PUT"
        ? json(400, { error: { code: "input.invalid", text: "RAW SERVER TEXT" } })
        : json(404, {}),
    );
    await open();
    const toggle = await mode();
    await userEvent.click(toggle);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Die Eingabe ist ungültig");
    expect(document.body.textContent).not.toContain("RAW SERVER TEXT");
    expect(toggle.getAttribute("aria-describedby")).toContain(alert.id);
    expect(toggle.getAttribute("aria-checked")).toBe("false");
  });
});

describe("US-ACC-05 invitation codes", () => {
  const created = {
    id: "i9",
    code: "ABCD-EFGH-JKMN-PQRS-TVWX-YZ01",
    expiresAt: "2026-10-11T10:00:00.000Z",
  };

  it("US-ACC-05 creates a code for 7 days by default and shows it once, with the expiry", async () => {
    serve(async (path, init) => {
      if (path === "/operator/invitations" && init.method === "POST") return json(201, created);
      return json(404, {});
    });
    await open();
    await topic(/^Einladungscodes/);
    const user = userEvent.setup();
    const validity = screen.getByLabelText("Gültig für") as HTMLInputElement;
    expect(validity.value).toBe("7");
    // SG-FORM-01: the unit stands as a suffix inside the field, not in the label.
    expect(validity.parentElement?.textContent).toBe("Tage");
    await user.click(screen.getByRole("button", { name: "Code erstellen" }));
    const box = await screen.findByRole("region", { name: "Neuer Einladungscode" });
    expect(within(box).getByText(created.code)).toBeTruthy();
    expect(box.textContent).toMatch(/nur jetzt/);
    expect(box.textContent).toMatch(/gültig bis/i);
    expect(calls.find((c) => c.method === "POST")?.body).toEqual({ validForDays: 7 });
  });

  it("US-ACC-05 takes the chosen validity and refuses a value outside 1 to 30 before sending", async () => {
    serve(async () => json(201, created));
    await open();
    await topic(/^Einladungscodes/);
    const user = userEvent.setup();
    const days = screen.getByLabelText("Gültig für") as HTMLInputElement;
    expect(days.min).toBe("1");
    expect(days.max).toBe("30");
    await user.clear(days);
    await user.type(days, "31");
    await user.click(screen.getByRole("button", { name: "Code erstellen" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/1 und 30/);
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(0);
    await user.clear(days);
    await user.type(days, "3");
    await user.click(screen.getByRole("button", { name: "Code erstellen" }));
    await screen.findByRole("region", { name: "Neuer Einladungscode" });
    expect(calls.find((c) => c.method === "POST")?.body).toEqual({ validForDays: 3 });
  });

  it("US-ACC-05 · US-QS-32 · SG-STATE-03 a refusal of the server stays visible under the error mark and no code is shown", async () => {
    serve(async () =>
      json(403, { error: { code: "access.denied", text: "Darauf hast du keinen Zugriff." } }),
    );
    await open();
    await topic(/^Einladungscodes/);
    await userEvent.setup().click(screen.getByRole("button", { name: "Code erstellen" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("Darauf hast du keinen Zugriff.");
    expect(hasErrorMark(alert)).toBe(true);
    expect(screen.queryByRole("region", { name: "Neuer Einladungscode" })).toBeNull();
  });

  it("US-QS-03 · P-10 a key conflict of the code offers 'Hinweis schließen', which clears the notice and frees the key for the next code", async () => {
    serve(async () =>
      json(409, { error: { code: "idempotency.key_conflict", text: "raw server text" } }),
    );
    await open();
    await topic(/^Einladungscodes/);
    const user = userEvent.setup();
    const create = screen.getByRole("button", { name: "Code erstellen" });
    await user.click(create);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Deine erste Eingabe ist gesichert.");
    await user.click(within(alert).getByRole("button", { name: "Hinweis schließen" }));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(document.activeElement).toBe(create);
    await user.click(create);
    await screen.findByRole("alert");
    const keys = calls.filter((c) => c.method === "POST").map((c) => c.headers["Idempotency-Key"]);
    expect(keys).toHaveLength(2);
    expect(keys[1]).not.toBe(keys[0]);
  });

  it("US-ACC-05 lists invitations with a visible state in words, never a code", async () => {
    current = overview({
      invitations: [
        {
          id: "a",
          createdAt: "2026-10-04T10:00:00.000Z",
          expiresAt: "2026-10-11T10:00:00.000Z",
          redeemedAt: null,
          withdrawnAt: null,
          status: "open",
        },
        {
          id: "b",
          createdAt: "2026-10-03T10:00:00.000Z",
          expiresAt: "2026-10-10T10:00:00.000Z",
          redeemedAt: "2026-10-04T08:00:00.000Z",
          withdrawnAt: null,
          status: "redeemed",
        },
        {
          id: "c",
          createdAt: "2026-09-01T10:00:00.000Z",
          expiresAt: "2026-09-08T10:00:00.000Z",
          redeemedAt: null,
          withdrawnAt: null,
          status: "expired",
        },
      ],
    });
    serve();
    await open();
    await topic(/^Einladungscodes/);
    const items = within(await screen.findByRole("grid", { name: "Einladungen" })).getAllByRole(
      "row",
    );
    expect(items.map((i) => /offen|eingelöst|abgelaufen/.exec(i.textContent ?? "")?.[0])).toEqual([
      "offen",
      "eingelöst",
      "abgelaufen",
    ]);
  });

  it("US-ACC-05 without invitations the page says how to create one (P-09)", async () => {
    await open();
    await topic(/^Einladungscodes/);
    expect(await screen.findByText(/Noch keine Einladung/)).toBeTruthy();
  });

  it("US-ACC-05 shows the expiry in the time zone of the profile", async () => {
    const { setProfileTimeZone } = await import("../../../shared/data");
    setProfileTimeZone("Pacific/Auckland");
    current = overview({
      invitations: [
        {
          id: "a",
          createdAt: "2026-10-04T10:00:00.000Z",
          expiresAt: "2026-10-11T12:00:00.000Z",
          redeemedAt: null,
          withdrawnAt: null,
          status: "open",
        },
      ],
    });
    serve();
    await open();
    await topic(/^Einladungscodes/);
    // 2026-10-11T12:00Z is 12 Oct 01:00 in Auckland (UTC+13 in October).
    await waitFor(() =>
      expect(
        within(screen.getByRole("grid", { name: "Einladungen" })).getByText(/12\.10\.2026/),
      ).toBeTruthy(),
    );
    setProfileTimeZone(null);
  });
});

describe("US-ACC-05 US-QS-32 the new code: one line, share or copy (fixture code only)", () => {
  const created = {
    id: "i9",
    code: "ABCD-EFGH-JKMN-PQRS-TVWX-YZ01",
    expiresAt: "2026-10-11T10:00:00.000Z",
  };
  const listed = {
    id: "i9",
    createdAt: "2026-10-04T10:00:00.000Z",
    expiresAt: "2026-10-11T10:00:00.000Z",
    redeemedAt: null,
    withdrawnAt: null,
  };
  const copied = "Kopiert";
  const hand = "Kopieren nicht möglich. Markiere den Code und kopiere ihn von Hand.";

  /**
   * Creates a code in the layer and returns its box and the clipboard write to watch. The write is watched after the
   * first user event: user-event puts its clipboard stub on navigator then, and the spy replaces its writeText.
   */
  const createCode = async (writeFails = false) => {
    serve(async (path, init) => {
      if (path !== "/operator/invitations" || init.method !== "POST") return json(404, {});
      // As the server does: the reload after a create lists the new code, so the empty list's action is gone.
      current = overview({ invitations: [{ ...listed, status: "open" as const }] });
      return json(201, created);
    });
    await open();
    const dialog = await topic(/^Einladungscodes/);
    const write = vi.spyOn(navigator.clipboard, "writeText");
    if (writeFails) write.mockRejectedValue(new Error("denied"));
    else write.mockResolvedValue(undefined);
    await userEvent.setup().click(screen.getByRole("button", { name: "Code erstellen" }));
    const box = await screen.findByRole("region", { name: "Neuer Einladungscode" });
    return { dialog, box, write };
  };

  afterEach(() => {
    vi.restoreAllMocks();
    Reflect.deleteProperty(navigator, "share");
  });

  it("US-ACC-05 US-QS-32 after creating a code the layer has one filled button, Code teilen and Code kopieren", async () => {
    const { dialog, box } = await createCode();
    // "Code teilen" is tinted, without a border (SG-BTN-01, FX-39 sweep 3, F-0339); "Code kopieren" is a text link.
    const share = within(box).getByRole("button", { name: "Code teilen" });
    expect(isTinted(share)).toBe(true);
    expect(hasOwnBorder(share)).toBe(false);
    expect(isTinted(within(box).getByRole("button", { name: "Code kopieren" }))).toBe(false);
    expect(filledIn(dialog).map((b) => b.textContent)).toEqual(["Code erstellen"]);
  });

  it("US-ACC-05 US-QS-32 the code is one line in 16 px monospace that scrolls on its own, and stays selectable", async () => {
    const { box } = await createCode();
    const code = within(box).getByText(created.code);
    expect(code.className.split(" ")).toEqual(
      expect.arrayContaining(["font-mono", "text-base", "whitespace-nowrap", "select-all"]),
    );
    expect(code.closest('[role="region"]')?.className).toContain("overflow-x-auto");
  });

  it("US-ACC-05 US-QS-32 Code teilen shares only the code through the share sheet", async () => {
    const share = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "share", { configurable: true, value: share });
    const { box, write } = await createCode();
    await userEvent.click(within(box).getByRole("button", { name: "Code teilen" }));
    expect(share).toHaveBeenCalledWith({ text: created.code });
    expect(write).not.toHaveBeenCalled();
    expect(within(box).queryByRole("button", { name: copied })).toBeNull();
  });

  it("US-ACC-05 US-QS-32 without the Web Share API Code teilen copies the code and the copy button reads Kopiert", async () => {
    const { box, write } = await createCode();
    await userEvent.click(within(box).getByRole("button", { name: "Code teilen" }));
    expect(write).toHaveBeenCalledWith(created.code);
    expect(await within(box).findByRole("button", { name: copied })).toBeTruthy();
  });

  it("US-ACC-05 US-QS-32 Code kopieren copies the code and then reads Kopiert", async () => {
    const { box, write } = await createCode();
    await userEvent.click(within(box).getByRole("button", { name: "Code kopieren" }));
    expect(write).toHaveBeenCalledWith(created.code);
    expect(await within(box).findByRole("button", { name: copied })).toBeTruthy();
    expect(within(box).queryByText(hand)).toBeNull();
  });

  it("US-ACC-05 US-QS-32 a failing copy shows the hand-copy line and no fake success", async () => {
    const { box } = await createCode(true);
    await userEvent.click(within(box).getByRole("button", { name: "Code kopieren" }));
    expect(await within(box).findByText(hand)).toBeTruthy();
    expect(hasErrorMark(within(box).getByRole("alert"))).toBe(true); // SG-STATE-03
    expect(within(box).queryByRole("button", { name: copied })).toBeNull();
    expect(within(box).getByRole("button", { name: "Code kopieren" })).toBeTruthy();
  });

  it("US-ACC-05 US-QS-32 a share sheet the keeper closes changes nothing", async () => {
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: async () => {
        throw Object.assign(new Error("closed"), { name: "AbortError" });
      },
    });
    const { box, write } = await createCode();
    await userEvent.click(within(box).getByRole("button", { name: "Code teilen" }));
    expect(write).not.toHaveBeenCalled();
    expect(within(box).queryByRole("button", { name: copied })).toBeNull();
    expect(within(box).queryByText(hand)).toBeNull();
  });

  it("US-ACC-05 US-QS-32 a share sheet that refuses for another reason falls back to copying the code", async () => {
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: async () => {
        throw Object.assign(new Error("not allowed"), { name: "NotAllowedError" });
      },
    });
    const { box, write } = await createCode();
    await userEvent.click(within(box).getByRole("button", { name: "Code teilen" }));
    expect(write).toHaveBeenCalledWith(created.code);
    expect(await within(box).findByRole("button", { name: copied })).toBeTruthy();
  });

  it("US-ACC-05 US-QS-32 the copied code is announced politely through the shared live region", async () => {
    serve(async (path, init) =>
      path === "/operator/invitations" && init.method === "POST"
        ? json(201, created)
        : json(404, {}),
    );
    render(
      <MemoryRouter initialEntries={["/operator"]}>
        <AnnouncerProvider>{areaRoutes}</AnnouncerProvider>
      </MemoryRouter>,
    );
    await screen.findByRole("link", { name: /^Zahlen/ });
    await topic(/^Einladungscodes/);
    vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
    await userEvent.click(screen.getByRole("button", { name: "Code erstellen" }));
    const box = await screen.findByRole("region", { name: "Neuer Einladungscode" });
    await userEvent.click(within(box).getByRole("button", { name: "Code kopieren" }));
    await waitFor(() =>
      expect(document.querySelector('[aria-live="polite"]')?.textContent).toContain(
        "Der Code liegt in der Zwischenablage.",
      ),
    );
  });
});

describe("US-QS-15 operator overview: one row per topic; a read view is a page, the codes are a sheet", () => {
  it("US-QS-15 each row names its topic and its value: Zahlen, Einstieg and Löschfristen are links to their pages, the codes open a sheet", async () => {
    current = overview({ cost: { amountCents: 4999, currency: "EUR", month: "2026-09" } });
    await open();
    const pages: [RegExp, string, string][] = [
      [/^Zahlen/, "12 Konten · 5 aktiv", "/operator/zahlen"],
      [/^Einstieg/, "Dauer und Schritte beim Einstieg neuer Konten", "/operator/einstieg"],
    ];
    for (const [name, value, address] of pages) {
      const row = screen.getByRole("link", { name });
      expect(plain(row.textContent)).toContain(plain(value));
      expect(row.getAttribute("href")).toBe(address);
      expect(row.getAttribute("aria-haspopup")).toBeNull();
    }
    const deadlines = await screen.findByRole("link", { name: /^Löschfristen/ });
    expect(deadlines.getAttribute("href")).toBe("/operator/fristen");
    const codes = screen.getByRole("button", { name: /^Einladungscodes/ });
    expect(plain(codes.textContent)).toContain("noch keine");
    expect(codes.getAttribute("aria-haspopup")).toBe("dialog");
    // The monthly cost is a figure of the page Zahlen, no row of the overview (each fact once).
    expect(screen.queryByRole("button", { name: /^Monatliche Kosten/ })).toBeNull();
    expect(screen.queryByRole("link", { name: /^Monatliche Kosten/ })).toBeNull();
    expect(document.body.textContent).not.toMatch(/49,99/);
  });

  it("US-QS-15 a row of a read view opens its page with the chevron back to Betreiber, and no sheet", async () => {
    await open();
    await userEvent.click(screen.getByRole("link", { name: /^Einstieg/ }));
    expect(await screen.findByRole("heading", { name: "Einstieg" })).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Zurück zu Betreiber" }));
    expect(await screen.findByRole("heading", { name: "Betreiber" })).toBeTruthy();
  });

  it("US-ACC-05 issue 2798 the page Betreiber has the chevron back to Konto", async () => {
    await open();
    expect(screen.getByRole("button", { name: "Zurück zu Konto" })).toBeTruthy();
  });

  it("US-ACC-05 a name that is no section goes back to the rows of Betreiber, never an empty page (P-10)", async () => {
    show("/operator/unbekannt");
    expect(await screen.findByRole("link", { name: /^Zahlen/ })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Betreiber" })).toBeTruthy();
  });

  it("US-ACC-05 issue 2043 the accounts are called Konten, and no text of the page Zahlen says Nutzer", async () => {
    await numbers();
    expect(document.body.textContent).not.toMatch(/Nutzer/);
    expect(document.body.textContent).toMatch(/Aktive Konten/);
  });

  it("US-QS-15 a long list of invitations is one scroll list in its layer: every entry, no 'Seite n von m', no Weiter", async () => {
    setViewportWidth(768);
    current = overview({
      invitations: Array.from({ length: 7 }, (_, i) => ({
        id: `i${i}`,
        createdAt: "2026-10-04T10:00:00.000Z",
        expiresAt: "2026-10-11T10:00:00.000Z",
        redeemedAt: null,
        withdrawnAt: null,
        status: "open" as const,
      })),
    });
    serve();
    await open();
    const dialog = await topic(/^Einladungscodes/);
    const list = await within(dialog).findByRole("grid", { name: "Einladungen" });
    expect(within(list).getAllByRole("row")).toHaveLength(7);
    expect(within(dialog).queryByText(/Seite \d+ von \d+/)).toBeNull();
    expect(within(dialog).queryByRole("button", { name: "Weiter" })).toBeNull();
  });

  it("US-QS-15 the page is one screen (DS-61): its frame marks the fit, so at a large text size only the content region scrolls", async () => {
    show();
    const heading = await screen.findByRole("heading", { name: "Betreiber" });
    expect(heading.closest("[data-scroll-region]")).toBeNull();
  });

  it("US-QS-15 the figures of Zahlen take their columns from the width of their layer, not the window (issue 1640)", async () => {
    const region = await numbers();
    const list = region.querySelector("dl") as HTMLElement;
    expect(region.className.split(" ")).toContain("@container");
    expect(list.className.split(" ")).toContain("@min-[24rem]:grid-cols-[auto_minmax(0,1fr)]");
    expect(list.className.split(" ").filter((c) => /^(sm|md|lg|xl):/.test(c))).toEqual([]);
  });
});

describe("US-QS-15 title and content of the operator pages end at the same edge (issue 3171)", () => {
  afterEach(() => setViewportWidth(390));

  /** The content column of the frame that holds the page's title: title and content stand in it, both capped at 720 px. */
  const columnOf = (heading: HTMLElement) =>
    heading.closest("[data-layer-host]")?.firstElementChild as HTMLElement | undefined;

  it("US-QS-15 Betreiber: the rows stand in the column of the title", async () => {
    setViewportWidth(1440);
    await open();
    const column = columnOf(screen.getByRole("heading", { level: 1, name: "Betreiber" }));
    expect(column?.contains(screen.getByRole("link", { name: /^Zahlen/ }))).toBe(true);
  });

  it("US-QS-15 Zahlen: the figures stand in the column of the title", async () => {
    setViewportWidth(1440);
    const region = await numbers();
    const column = columnOf(screen.getByRole("heading", { level: 1, name: "Zahlen" }));
    expect(column?.contains(region)).toBe(true);
  });
});

describe("US-ACC-05 · DS-52 to DS-49 states and primitives", () => {
  it("US-ACC-05 · DS-52 while loading, a skeleton of the page stands in with one status and hidden blocks", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>(() => {})),
    );
    delayLoads();
    const { container } = render(
      <MemoryRouter>
        <OperatorPage api="http://api" token={token} />
      </MemoryRouter>,
    );
    expect((await screen.findByRole("status")).textContent).toContain("Zahlen werden geladen");
    expect(container.querySelectorAll('[aria-hidden="true"]').length).toBeGreaterThan(3);
  });

  it("US-QS-32 · SG-BTN-02 the codes layer has one filled button, and an empty list names its next step in words (P-09)", async () => {
    await open();
    const layer = await topic(/^Einladungscodes/);
    const filled = within(layer)
      .getAllByRole("button")
      .filter((b) => b.className.split(/\s+/).includes("bg-primary"));
    expect(filled.map((b) => b.textContent)).toEqual(["Code erstellen"]);
    expect(within(layer).getByText(/Erstelle oben einen Code\./)).toBeTruthy();
  });

  it("US-ACC-05 · DS-49 a refusal shows the German text of its error code, never the raw server text", async () => {
    serve(async () => json(403, { error: { code: "access.denied", text: "RAW SERVER TEXT" } }));
    await open();
    await topic(/^Einladungscodes/);
    await userEvent.setup().click(screen.getByRole("button", { name: "Code erstellen" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("Darauf hast du keinen Zugriff.");
  });

  it("US-ACC-05 · DS-48 an invalid amount marks the field and moves the focus to it", async () => {
    await openCost();
    const user = userEvent.setup();
    const amount = screen.getByLabelText("Betrag");
    await user.type(amount, "12,345");
    await user.click(screen.getByRole("button", { name: "Kosten sichern" }));
    const alert = await screen.findByRole("alert");
    expect(amount.getAttribute("aria-invalid")).toBe("true");
    expect(amount.getAttribute("aria-describedby")).toContain(alert.id);
    expect(document.activeElement).toBe(amount);
  });
});

describe("US-QS-14 operator page keeps the focus while and after a save (SC 2.4.3)", () => {
  const created = { id: "i9", code: "ABCD-EFGH", expiresAt: "2026-10-11T10:00:00.000Z" };
  /** The cost is entered on its page, the codes in their sheet over the rows. */
  const openCodes = async () => {
    await open();
    await topic(/^Einladungscodes/);
  };
  const cases = [{ enter: openCodes, button: "Code erstellen", done: "Einladungscode erstellt." }];
  for (const c of cases)
    it(`US-QS-14 after "${c.button}" the focus stays on the control, not on the body`, async () => {
      let release: () => void = () => undefined;
      serve(
        (path, init) =>
          new Promise<Response>((resolve) => {
            release = () =>
              resolve(
                path === "/operator/invitations"
                  ? new Response(JSON.stringify(created), { status: 201 })
                  : new Response(JSON.stringify(JSON.parse(String(init.body ?? "{}"))), {
                      status: 200,
                    }),
              );
          }),
      );
      await c.enter();
      const user = userEvent.setup();
      const button = screen.getByRole("button", { name: c.button });
      await user.click(button);
      // While the write runs the control stays focused and says it is busy; it does not drop the focus.
      await waitFor(() => expect(button.getAttribute("aria-busy")).toBe("true"));
      expect(document.activeElement).toBe(button);
      release();
      await screen.findByText(c.done);
      expect(document.activeElement).not.toBe(document.body);
      expect(document.activeElement?.textContent).toBe(button.textContent);
    });
});

describe("US-ACC-04 operator area: the page Löschfristen", () => {
  it("US-ACC-04 marking an identity removal posts once and confirms it in words (issue 1673)", async () => {
    const identity = {
      kind: "identity",
      entryId: "e-1",
      requestedAt: "2026-09-01T08:00:00.000Z",
      deadline: "2026-10-01T08:00:00.000Z",
      subject: "sub-1",
      completedAt: "2026-09-02T08:00:00.000Z",
    };
    serve((path, init) =>
      path === "/operator/deletion-log/e-1/identity-removed" && init.method === "POST"
        ? json(200, { entryId: "e-1", outcome: "marked" })
        : json(404, {}),
    );
    deletions = { warningDays: 7, near: [], past: [], identityRemovals: [identity] };
    show("/operator/fristen");
    await userEvent.click(
      await screen.findByRole("button", { name: "Als entfernt markieren, Kennung sub-1" }),
    );
    expect(await screen.findByText("Eintrag als entfernt markiert.")).toBeTruthy();
    expect(calls.filter((c) => c.method === "POST").map((c) => c.path)).toEqual([
      "/operator/deletion-log/e-1/identity-removed",
    ]);
  });

  it("US-ACC-04 a tap on the row Löschfristen while its counts still load opens the page, which shows them once they arrive (issue 1722)", async () => {
    let answer: () => void = () => undefined;
    deletionsGate = new Promise<void>((resolve) => {
      answer = resolve;
    });
    await open();
    // The row names its loading for assistive technology while the counts are on their way (SG-STATE-02).
    const row = await screen.findByRole("link", { name: /Löschfristen werden geladen/ });
    await userEvent.click(row);
    expect(await screen.findByRole("heading", { name: "Löschfristen" })).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    answer();
    expect(await screen.findByText("Nichts zu tun.")).toBeTruthy();
  });

  it("US-QS-32 · SG-STATE-02 while its counts load the row Löschfristen keeps the line of its common answer, no number (F-0338, issue 2038)", async () => {
    let answer: () => void = () => undefined;
    deletionsGate = new Promise<void>((resolve) => {
      answer = resolve;
    });
    await open();
    const row = await screen.findByRole("link", { name: /Löschfristen werden geladen/ });
    const shape = row.querySelector("[data-deadline-skeleton] [aria-hidden='true']");
    expect(shape?.textContent).toBe("Keine Frist offen");
    expect(shape?.textContent).not.toMatch(/\d/);
    expect(shape?.className).toContain("text-transparent");
    answer();
    expect(await screen.findByRole("link", { name: /Keine Frist offen/ })).toBe(row);
  });

  it("US-ACC-04 a press on the row Löschfristen that starts while its counts load and ends after they arrive still opens the page (issue 1722)", async () => {
    let answer: () => void = () => undefined;
    deletionsGate = new Promise<void>((resolve) => {
      answer = resolve;
    });
    await open();
    const row = await screen.findByRole("link", { name: /Löschfristen werden geladen/ });
    fireEvent.pointerDown(row);
    answer();
    // The counts arrive while the press is still on the row; the row must stay the one the press started on.
    expect(await screen.findByRole("link", { name: /Keine Frist offen/ })).toBe(row);
    fireEvent.pointerUp(row);
    fireEvent.click(row);
    expect(await screen.findByRole("heading", { name: "Löschfristen" })).toBeTruthy();
  });
});

describe("US-ACC-05 US-QS-32 the cost and codes layers ask before they discard typed input (SG-FORM-06)", () => {
  const created = {
    id: "i9",
    code: "ABCD-EFGH-JKMN-PQRS-TVWX-YZ01",
    expiresAt: "2026-10-11T10:00:00.000Z",
  };
  const question = { name: "Eingabe verwerfen?" };
  const costLayer = { name: "Monatliche Kosten" };
  const codesLayer = { name: "Einladungscodes" };

  beforeEach(() => setViewportWidth(360));

  /** The page Zahlen on the browser history, so that Back is a real history step (US-QS-15, US-QS-32). */
  const openOnBrowser = async () => {
    window.history.replaceState(null, "", "/operator/zahlen");
    render(<BrowserRouter>{areaRoutes}</BrowserRouter>);
    await screen.findByRole("heading", { name: "Zahlen" });
    await figures();
  };

  /** Opens the cost layer of the page Zahlen and types an amount into it, which is not saved. */
  const typeAmount = async (amount: string) => {
    const layer = await enterCost();
    await userEvent.type(within(layer).getByLabelText("Betrag"), amount);
    return layer;
  };

  const askedQuestion = () => screen.findByRole("dialog", question);
  const noQuestion = () => waitFor(() => expect(screen.queryByRole("dialog", question)).toBeNull());

  it("US-ACC-05 US-QS-32 Escape with a changed amount asks Eingabe verwerfen?; Weiter bearbeiten keeps the amount and the layer", async () => {
    await numbers();
    await typeAmount("12,50");
    await userEvent.keyboard("{Escape}");
    await userEvent.click(
      within(await askedQuestion()).getByRole("button", { name: "Weiter bearbeiten" }),
    );
    await noQuestion();
    expect(screen.getByRole("dialog", costLayer)).toBeTruthy();
    expect((screen.getByLabelText("Betrag") as HTMLInputElement).value).toBe("12,50");
  });

  it("US-ACC-05 US-QS-32 Escape with a changed amount, then Verwerfen, closes the cost layer", async () => {
    await numbers();
    await typeAmount("12,50");
    await userEvent.keyboard("{Escape}");
    await userEvent.click(
      within(await askedQuestion()).getByRole("button", { name: "Eingabe verwerfen" }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog", costLayer)).toBeNull());
    expect(screen.queryByRole("dialog", question)).toBeNull();
  });

  it("US-ACC-05 US-QS-32 Abbrechen, the one close control of the cost layer from md, asks while the amount is changed", async () => {
    setViewportWidth(800);
    await numbers();
    const layer = await typeAmount("12,50");
    expect(within(layer).queryByRole("button", { name: "Schließen" })).toBeNull();
    await userEvent.click(within(layer).getByRole("button", { name: "Abbrechen" }));
    expect(await askedQuestion()).toBeTruthy();
    expect(screen.getByLabelText("Betrag")).toBeTruthy();
  });

  it("US-ACC-05 US-QS-32 an outside tap on the scrim of the cost sheet asks while the amount is changed", async () => {
    await numbers();
    await typeAmount("12,50");
    const scrim = document.querySelector<HTMLElement>(".bg-scrim");
    expect(scrim).not.toBeNull();
    await userEvent.click(scrim as HTMLElement);
    expect(await askedQuestion()).toBeTruthy();
  });

  it("US-ACC-05 US-QS-32 an outside tap on the scrim closes an unchanged cost sheet at once, with no question", async () => {
    await openCost();
    const scrim = document.querySelector<HTMLElement>(".bg-scrim");
    expect(scrim).not.toBeNull();
    await userEvent.click(scrim as HTMLElement);
    await waitFor(() => expect(screen.queryByRole("dialog", costLayer)).toBeNull());
    expect(screen.queryByRole("dialog", question)).toBeNull();
  });

  it("US-ACC-05 US-QS-32 Back with a changed amount asks; Verwerfen lands on the page, its address without ?sheet", async () => {
    await openOnBrowser();
    await typeAmount("12,50");
    window.history.back();
    const ask = await askedQuestion();
    expect(window.location.search).toContain("sheet=kosten");
    await userEvent.click(within(ask).getByRole("button", { name: "Eingabe verwerfen" }));
    await waitFor(() => expect(window.location.search).toBe(""));
    // The address changes before React has rendered it, so the closed layer is waited for too.
    await waitFor(() => expect(screen.queryByRole("dialog", costLayer)).toBeNull());
  });

  it("US-ACC-05 US-QS-32 an unchanged cost layer closes at once on Escape, with no question", async () => {
    await openCost();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog", costLayer)).toBeNull());
    expect(screen.queryByRole("dialog", question)).toBeNull();
  });

  it("US-ACC-05 US-QS-32 an unchanged cost layer closes at once on Back, with no question", async () => {
    await openOnBrowser();
    await enterCost();
    window.history.back();
    await waitFor(() => expect(window.location.search).toBe(""));
    // The address changes before React has rendered it, so the closed layer is waited for too.
    await waitFor(() => expect(screen.queryByRole("dialog", costLayer)).toBeNull());
    expect(screen.queryByRole("dialog", question)).toBeNull();
  });

  it("US-ACC-05 US-QS-32 a refused cost save keeps the amount unsaved, so Escape still asks", async () => {
    serve(() =>
      json(400, {
        error: {
          code: "operator_cost.month_in_future",
          text: "Dieser Monat liegt in der Zukunft. Trage die Kosten eines Monats ein, der schon begonnen hat.",
        },
      }),
    );
    await numbers();
    await typeAmount("10");
    await userEvent.click(screen.getByRole("button", { name: "Kosten sichern" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/Zukunft/);
    await userEvent.keyboard("{Escape}");
    expect(await askedQuestion()).toBeTruthy();
  });

  it("US-ACC-05 US-QS-32 the validity field of the codes layer asks on Escape after a changed value", async () => {
    await open();
    const layer = await topic(/^Einladungscodes/);
    const days = within(layer).getByLabelText("Gültig für");
    await userEvent.clear(days);
    await userEvent.type(days, "3");
    await userEvent.keyboard("{Escape}");
    await userEvent.click(
      within(await askedQuestion()).getByRole("button", { name: "Eingabe verwerfen" }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog", codesLayer)).toBeNull());
  });

  it("US-ACC-05 US-QS-32 after a created code the codes layer is clean: Escape closes it without a question", async () => {
    serve(async (path, init) =>
      path === "/operator/invitations" && init.method === "POST"
        ? json(201, created)
        : json(404, {}),
    );
    await open();
    const layer = await topic(/^Einladungscodes/);
    const days = within(layer).getByLabelText("Gültig für");
    await userEvent.clear(days);
    await userEvent.type(days, "3");
    await userEvent.keyboard("{Escape}");
    await userEvent.click(
      within(await askedQuestion()).getByRole("button", { name: "Weiter bearbeiten" }),
    );
    await noQuestion();
    await userEvent.click(screen.getByRole("button", { name: "Code erstellen" }));
    await screen.findByRole("region", { name: "Neuer Einladungscode" });
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog", codesLayer)).toBeNull());
    expect(screen.queryByRole("dialog", question)).toBeNull();
  });
});

describe("US-QS-14 · US-QS-32 the registration switch keeps the focus while and after its save (SC 2.4.3)", () => {
  it("US-QS-14 after the switch is turned the focus stays on the switch, not on the body", async () => {
    let release: () => void = () => undefined;
    serve(
      (_path, init) =>
        new Promise<Response>((resolve) => {
          release = () => resolve(new Response(String(init.body ?? "{}"), { status: 200 }));
        }),
    );
    await open();
    const toggle = await screen.findByRole("switch", { name: "Nur mit Einladungscode" });
    const user = userEvent.setup();
    toggle.focus();
    await user.keyboard(" ");
    await waitFor(() => expect(toggle.getAttribute("aria-disabled")).toBe("true"));
    expect(document.activeElement).toBe(toggle);
    release();
    await waitFor(() => expect(toggle.getAttribute("aria-disabled")).toBeNull());
    expect(document.activeElement).toBe(toggle);
  });
});

describe("US-QS-15 SG-TYPE-05 the lines of the operator area break only between their parts (issue 2675)", () => {
  it("US-QS-15 at 360 px the values of 'Zahlen' and 'Einladungscodes' are one part for each figure", async () => {
    setViewportWidth(360);
    current = overview({
      invitations: [
        {
          id: "a",
          createdAt: "2026-10-04T10:00:00.000Z",
          expiresAt: "2026-10-11T10:00:00.000Z",
          redeemedAt: null,
          withdrawnAt: null,
          status: "open",
        },
      ],
    });
    serve();
    await open();
    expectWholeParts(screen.getByRole("link", { name: /^Zahlen/ }), ["12 Konten ·", "5 aktiv"]);
    expectWholeParts(screen.getByRole("button", { name: /^Einladungscodes/ }), [
      "1 offen ·",
      "1 insgesamt",
    ]);
  });

  it("US-QS-15 at 360 px an invitation is one part for its state, its creation, its expiry and its redemption", async () => {
    setViewportWidth(360);
    current = overview({
      invitations: [
        {
          id: "b",
          createdAt: "2026-10-03T10:00:00.000Z",
          expiresAt: "2026-10-10T10:00:00.000Z",
          redeemedAt: "2026-10-04T08:00:00.000Z",
          withdrawnAt: null,
          status: "redeemed",
        },
      ],
    });
    serve();
    await open();
    await topic(/^Einladungscodes/);
    const list = await screen.findByRole("grid", { name: "Einladungen" });
    const item = within(list).getByRole("row");
    const parts = expectWholeParts(item, [
      "eingelöst ·",
      /^erstellt 03\.10\.2026, \d\d:00 ·$/,
      /^gültig bis 10\.10\.2026, \d\d:00 ·$/,
      /^eingelöst 04\.10\.2026, \d\d:00$/,
    ]);
    // The state stays the bold word of its part.
    expect(parts[0]?.querySelector("strong")?.textContent).toBe("eingelöst");
  });
});

describe("US-ACC-05 issue 2080 an open code is withdrawn in its place, and Rückgängig takes it back for 8 seconds", () => {
  const record = {
    id: "a",
    createdAt: "2026-10-04T10:00:00.000Z",
    expiresAt: "2026-10-11T10:00:00.000Z",
    redeemedAt: null,
    withdrawnAt: null,
    status: "open" as const,
  };
  const withdrawn = {
    ...record,
    status: "withdrawn" as const,
    withdrawnAt: "2026-10-05T10:00:00.000Z",
  };
  const withdraw = { name: /^Code zurückziehen, erstellt/ };
  const undo = { name: /^Rückgängig: Code zurückziehen/ };

  /** The server: a withdrawal turns the code withdrawn, a restore opens it again, a late restore is refused (issue 2080). */
  const withServer = (late = false) => {
    current = overview({ invitations: [record] });
    serve((path, init) => {
      if (init.method !== "POST") return json(404, {});
      if (path === "/operator/invitations/a/withdraw") {
        current = overview({ invitations: [withdrawn] });
        return json(200, { id: "a", status: "withdrawn" });
      }
      if (path === "/operator/invitations/a/restore") {
        if (late)
          return json(409, { error: { code: "invitation.undo_expired", text: "RAW SERVER TEXT" } });
        current = overview({ invitations: [record] });
        return json(200, { id: "a", status: "open" });
      }
      return json(404, {});
    });
  };
  const posts = () => calls.filter((c) => c.method === "POST");

  /** The list of the codes sheet with the one code in it. */
  const list = async () => {
    await open();
    await topic(/^Einladungscodes/);
    return screen.findByRole("grid", { name: "Einladungen" });
  };

  afterEach(() => vi.useRealTimers());

  it("US-ACC-05 an open code has a plain button Code zurückziehen; a code that is not open has none", async () => {
    current = overview({
      invitations: [
        record,
        { ...record, id: "b", status: "redeemed", redeemedAt: "2026-10-05T10:00:00.000Z" },
        { ...record, id: "c", status: "expired" },
      ],
    });
    serve();
    await open();
    await topic(/^Einladungscodes/);
    const items = within(await screen.findByRole("grid", { name: "Einladungen" })).getAllByRole(
      "row",
    );
    expect(items).toHaveLength(3);
    const button = within(items[0] as HTMLElement).getByRole("button", withdraw);
    expect(isPlain(button)).toBe(true);
    expect(button.textContent).toBe("Code zurückziehen");
    expect(within(items[1] as HTMLElement).queryByRole("button")).toBeNull();
    expect(within(items[2] as HTMLElement).queryByRole("button")).toBeNull();
  });

  it("US-ACC-05 Code zurückziehen sends one write with a repeat-guard key; the row says 'Zurückgezogen · Rückgängig' in its place", async () => {
    withServer();
    const codes = await list();
    await userEvent.click(within(codes).getByRole("button", withdraw));
    const row = (await within(codes).findByText("Zurückgezogen")).closest("li") as HTMLElement;
    expect(plain(row.textContent)).toContain("Zurückgezogen · Rückgängig");
    expect(within(row).queryByRole("button", withdraw)).toBeNull();
    // The state word is replaced by the result, the dates stay (each fact once).
    expect(within(row).queryByText("offen")).toBeNull();
    expect(row.textContent).toMatch(/erstellt 04\.10\.2026/);
    expect(posts().map((c) => [c.path, c.body])).toEqual([
      ["/operator/invitations/a/withdraw", {}],
    ]);
    expect(posts()[0]?.headers["Idempotency-Key"]).toBeTruthy();
    // The row keeps its place while the list reloads with the server state (withdrawn).
    await waitFor(() =>
      expect(
        calls.filter((c) => c.path.startsWith("/operator/invitations?")).length,
      ).toBeGreaterThan(1),
    );
    expect(within(codes).getAllByRole("row")).toHaveLength(1);
    expect(within(codes).getByRole("button", undo)).toBeTruthy();
    // The focus moved from the pressed button to the undo, so it is not lost to the body.
    expect(document.activeElement).toBe(within(codes).getByRole("button", undo));
  });

  it("US-ACC-05 Rückgängig sends the restore, and the row is the open code again with its button and its focus", async () => {
    withServer();
    const codes = await list();
    await userEvent.click(within(codes).getByRole("button", withdraw));
    await userEvent.click(await within(codes).findByRole("button", undo));
    await waitFor(() => expect(within(codes).getByRole("button", withdraw)).toBeTruthy());
    expect(within(codes).getByText("offen")).toBeTruthy();
    expect(within(codes).queryByText("Zurückgezogen")).toBeNull();
    expect(posts().map((c) => c.path)).toEqual([
      "/operator/invitations/a/withdraw",
      "/operator/invitations/a/restore",
    ]);
    expect(document.activeElement).toBe(within(codes).getByRole("button", withdraw));
  });

  it("US-ACC-05 after 8 seconds the row shows what the server says: zurückgezogen, with no undo", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    withServer();
    const codes = await list();
    await userEvent
      .setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) })
      .click(within(codes).getByRole("button", withdraw));
    await within(codes).findByRole("button", undo);
    await act(async () => {
      vi.advanceTimersByTime(8000);
    });
    await waitFor(() => expect(within(codes).queryByRole("button", undo)).toBeNull());
    const row = within(codes).getByRole("row");
    expect(within(row).getByText("zurückgezogen")).toBeTruthy();
    expect(within(row).queryByRole("button")).toBeNull();
  });

  it("US-ACC-05 a restore the server refuses as too late shows its German text and the row shows the real state (P-10)", async () => {
    withServer(true);
    const codes = await list();
    await userEvent.click(within(codes).getByRole("button", withdraw));
    await userEvent.click(await within(codes).findByRole("button", undo));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Die Zeit zum Rückgängigmachen ist vorbei.");
    expect(document.body.textContent).not.toContain("RAW SERVER TEXT");
    await waitFor(() => expect(within(codes).getByText("zurückgezogen")).toBeTruthy());
    expect(within(codes).queryByRole("button", undo)).toBeNull();
  });

  it("US-ACC-05 a withdrawal the server refuses (the code is not open) shows its German text at the sheet (P-10)", async () => {
    current = overview({ invitations: [record] });
    serve((path, init) =>
      path === "/operator/invitations/a/withdraw" && init.method === "POST"
        ? json(409, { error: { code: "invitation.not_open", text: "RAW SERVER TEXT" } })
        : json(404, {}),
    );
    const codes = await list();
    await userEvent.click(within(codes).getByRole("button", withdraw));
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Dieser Einladungscode ist schon eingelöst, abgelaufen oder zurückgezogen.",
    );
    expect(within(codes).getByRole("button", withdraw)).toBeTruthy();
    expect(within(codes).queryByRole("button", undo)).toBeNull();
  });
});

describe("US-ACC-05 issue 1613 the list reaches every invitation in pages of 20, with no silent cap", () => {
  const invitation = (i: number) => ({
    id: `i${String(i).padStart(2, "0")}`,
    createdAt: "2026-10-04T10:00:00.000Z",
    expiresAt: "2026-10-11T10:00:00.000Z",
    redeemedAt: null,
    withdrawnAt: null,
    status: "open" as const,
  });

  it("US-ACC-05 45 invitations arrive as pages of 20 at offsets 0, 20 and 40, and all 45 stand in the list", async () => {
    invitationsAll = Array.from({ length: 45 }, (_, i) => invitation(i));
    // The overview carries the newest 20 and the total; its row says the total, not an open count it cannot know.
    current = overview({ invitations: invitationsAll.slice(0, 20), invitationTotal: 45 });
    serve();
    await open();
    expect(plain(screen.getByRole("button", { name: /^Einladungscodes/ }).textContent)).toContain(
      "45 insgesamt",
    );
    await topic(/^Einladungscodes/);
    const codes = await screen.findByRole("grid", { name: "Einladungen" });
    await waitFor(() => expect(within(codes).getAllByRole("row")).toHaveLength(45));
    const asked = calls
      .filter((c) => c.path.startsWith("/operator/invitations?"))
      .map((c) => c.path);
    expect(asked).toEqual([
      "/operator/invitations?offset=0&limit=20",
      "/operator/invitations?offset=20&limit=20",
      "/operator/invitations?offset=40&limit=20",
    ]);
    expect(screen.queryByText(/Seite \d+ von \d+/)).toBeNull();
  });

  it("US-ACC-05 · US-QS-32 · SG-STATE-03 a failed first page is the error notice in German and offers Erneut versuchen, which loads the list (P-10)", async () => {
    current = overview({ invitations: [invitation(1)] });
    let failing = true;
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (input, init = {}) => {
        const path = String(input).replace("http://api", "");
        if (path === "/operator/overview") return json(200, current);
        if (path === "/operator/deletions") return json(200, deletions);
        if (path.startsWith("/operator/invitations?") && (init.method ?? "GET") === "GET")
          return failing
            ? json(403, { error: { code: "access.denied", text: "RAW SERVER TEXT" } })
            : json(200, { invitations: [invitation(1)], total: 1, offset: 0, limit: 20 });
        return json(404, {});
      }),
    );
    await open();
    await topic(/^Einladungscodes/);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Darauf hast du keinen Zugriff.");
    expect(alert.textContent).not.toContain("RAW SERVER TEXT");
    expect(hasErrorMark(alert)).toBe(true);
    failing = false;
    await userEvent.click(screen.getByRole("button", { name: "Erneut versuchen" }));
    expect(await screen.findByRole("grid", { name: "Einladungen" })).toBeTruthy();
  });
});

describe("US-ACC-05 issue 2066 Betrag entfernen stays in its place as 'Entfernt · Rückgängig' and can be taken back", () => {
  const figure = { amountCents: 4999, currency: "EUR", month: "2026-09" };
  const remove = { name: "Betrag entfernen" };
  const undo = { name: "Rückgängig: Betrag entfernen" };

  /** The server: the clear answers the removed figure, a PUT sets one again (issue 2066). */
  const withFigure = () => {
    current = overview({ cost: figure });
    serve((path, init) => {
      if (path === "/operator/cost/clear" && init.method === "POST") {
        current = overview();
        return json(200, figure);
      }
      if (path === "/operator/cost" && init.method === "PUT") {
        current = overview({ cost: JSON.parse(String(init.body)) });
        return json(200, JSON.parse(String(init.body)));
      }
      return json(404, {});
    });
  };
  const amount = () => screen.getByLabelText("Betrag") as HTMLInputElement;
  const posts = () => calls.filter((c) => c.method === "POST" || c.method === "PUT");

  it("US-ACC-05 the button Betrag entfernen is a red plain button, there only while an amount is entered", async () => {
    withFigure();
    const dialog = await openCost();
    const button = within(dialog).getByRole("button", remove);
    expect(button.className.split(/\s+/)).toContain("text-destructive");
    // No fill of its own at rest: a plain button, red by its text (hover tint aside).
    expect(button.className.split(/\s+/).filter((c) => c.startsWith("bg-"))).toEqual([]);
    cleanup();
    current = overview();
    serve();
    const empty = await openCost();
    expect(within(empty).queryByRole("button", remove)).toBeNull();
  });

  it("US-ACC-05 Betrag entfernen sends one clear; the button turns into 'Entfernt · Rückgängig' and the form is empty", async () => {
    withFigure();
    const dialog = await openCost();
    expect(amount().value).toMatch(/^49,99$/);
    await userEvent.click(within(dialog).getByRole("button", remove));
    const row = (await within(dialog).findByText("Entfernt")).closest("p") as HTMLElement;
    expect(plain(row.textContent)).toBe("Entfernt · Rückgängig");
    expect(within(dialog).queryByRole("button", remove)).toBeNull();
    expect(posts().map((c) => [c.method, c.path, c.body])).toEqual([
      ["POST", "/operator/cost/clear", {}],
    ]);
    expect(posts()[0]?.headers["Idempotency-Key"]).toBeTruthy();
    await waitFor(() => expect(amount().value).toBe(""));
    // The focus moved from the removed button to the undo.
    expect(document.activeElement).toBe(within(dialog).getByRole("button", undo));
  });

  it("US-ACC-05 Rückgängig puts the same figure back with one PUT and refills the form; the button returns", async () => {
    withFigure();
    const dialog = await openCost();
    await userEvent.click(within(dialog).getByRole("button", remove));
    await userEvent.click(await within(dialog).findByRole("button", undo));
    await waitFor(() => expect(within(dialog).getByRole("button", remove)).toBeTruthy());
    expect(posts().map((c) => [c.method, c.path, c.body])).toEqual([
      ["POST", "/operator/cost/clear", {}],
      ["PUT", "/operator/cost", figure],
    ]);
    await waitFor(() => expect(amount().value).toBe("49,99"));
    expect(within(dialog).queryByText("Entfernt")).toBeNull();
  });

  it("US-ACC-05 after the removal the page Zahlen says nicht eingetragen and unbekannt (P-08)", async () => {
    withFigure();
    const dialog = await openCost();
    await userEvent.click(screen.getByRole("button", remove));
    await within(dialog).findByText("Entfernt");
    await userEvent.keyboard("{Escape}");
    const facts = await figures();
    await waitFor(() => expect(fact(facts, "Monatliche Kosten")).toBe("nicht eingetragen"));
    expect(fact(facts, "Kosten pro aktivem Konto")).toBe("unbekannt");
  });

  it("US-ACC-05 a clear the server refuses shows its German text and keeps the button (P-10)", async () => {
    current = overview({ cost: figure });
    serve((path, init) =>
      path === "/operator/cost/clear" && init.method === "POST"
        ? json(404, { error: { code: "operator_cost.not_set", text: "RAW SERVER TEXT" } })
        : json(404, {}),
    );
    const dialog = await openCost();
    await userEvent.click(within(dialog).getByRole("button", remove));
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Es ist noch kein Betrag eingetragen",
    );
    expect(within(dialog).getByRole("button", remove)).toBeTruthy();
    expect(within(dialog).queryByText("Entfernt")).toBeNull();
  });
});

describe("US-QS-30 operator actions that write at once are inactive offline", () => {
  const figure = { amountCents: 4999, currency: "EUR", month: "2026-09" };
  const record = (id: string) => ({
    id,
    createdAt: "2026-10-04T10:00:00.000Z",
    expiresAt: "2026-10-11T10:00:00.000Z",
    redeemedAt: null,
    withdrawnAt: null,
    status: "open" as const,
  });
  const writes = () => calls.filter((c) => c.method !== "GET");

  afterEach(() => {
    goOnline();
    vi.restoreAllMocks();
  });

  it("US-QS-30 · 'Betrag entfernen' and its undo say why, send nothing, and work again online", async () => {
    current = overview({ cost: figure });
    serve((path) => (path === "/operator/cost/clear" ? json(200, figure) : json(404, {})));
    const dialog = await openCost();
    const remove = within(dialog).getByRole("button", { name: "Betrag entfernen" });
    goOffline();
    expectInactiveOffline(remove);
    await userEvent.click(remove);
    expect(writes()).toEqual([]);
    goOnline();
    expect(remove.hasAttribute("aria-disabled")).toBe(false);
    await userEvent.click(remove);
    const undo = await within(dialog).findByRole("button", {
      name: "Rückgängig: Betrag entfernen",
    });
    goOffline();
    expectInactiveOffline(undo);
    await userEvent.click(undo);
    expect(writes().map((c) => c.path)).toEqual(["/operator/cost/clear"]);
  });

  it("US-QS-30 · 'Code zurückziehen' of every open code shares one reason line and sends nothing", async () => {
    current = overview({ invitations: [record("a"), record("b")] });
    serve();
    await open();
    await topic(/^Einladungscodes/);
    const grid = await screen.findByRole("grid", { name: "Einladungen" });
    const buttons = within(grid).getAllByRole("button", { name: /^Code zurückziehen/ });
    expect(buttons).toHaveLength(2);
    goOffline();
    for (const button of buttons) expectInactiveOffline(button);
    await userEvent.click(buttons[0] as HTMLElement);
    expect(writes()).toEqual([]);
    const reasons = buttons.map((b) => b.getAttribute("aria-describedby"));
    expect(new Set(reasons).size).toBe(1);
  });

  it("US-QS-30 · a list with only closed codes shows no reason line of its own offline", async () => {
    current = overview({ invitations: [{ ...record("a"), status: "expired" as const }] });
    serve();
    await open();
    await topic(/^Einladungscodes/);
    await screen.findByRole("grid", { name: "Einladungen" });
    goOffline();
    // The switch and the form keep their lines; a line that no control names would be the list's.
    const described = [...document.querySelectorAll("[aria-describedby]")];
    const named = described.flatMap((el) => (el.getAttribute("aria-describedby") ?? "").split(" "));
    const lines = screen.getAllByText(OFFLINE_REASON);
    expect(lines.filter((line) => !named.includes(line.id))).toEqual([]);
  });
});
