// @vitest-environment jsdom
import type { ReactElement } from "react";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { plain } from "@/shared/testing/plain-text";
import { endSheetExit, holdSheetExit, releaseSheetExits } from "@/shared/testing/sheet-exit";
import { classesOf, hasOwnBorder, isFilled, isPlain } from "@/shared/ui/button.roles";
import { WishlistPage } from "./wishlist-page";
import { delayLoads } from "@/shared/ui/skeleton.loading-contract";

afterEach(releaseSheetExits);

/** Renders in a router, because layers and pages live in the address (US-QS-22); `url` opens a layer. */
let at = "/";
const view = (ui: ReactElement, url = at) =>
  render(<MemoryRouter initialEntries={[url]}>{ui}</MemoryRouter>);

// The layers are dialogs and drawers; jsdom lacks pointer capture, which they use.
Element.prototype.setPointerCapture ??= () => undefined;
Element.prototype.releasePointerCapture ??= () => undefined;

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const token = async () => "tok";

const zones = [
  { zoneId: "z2", name: "Lampe 2", count: 3 },
  { zoneId: "z3", name: "Fenster 3", count: 1 },
];
const candidate = (extra: Record<string, unknown> = {}) => ({
  id: "w1",
  name: "Calathea orbifolia",
  german: "Korbmarante",
  title: "Korbmarante (Calathea orbifolia)",
  zone: { id: "z3", name: "Fenster 3" },
  stock: 1,
  zoneText: "Fenster 3 — 1 Pflanze",
  difficulty: 2,
  reasoning: "Mag gleichmäßig feuchte Erde.",
  image: { url: "https://upload.example/c.jpg", source: "Wikimedia Commons" },
  priority: {
    kind: "thinnest",
    text: "Die Zone mit den wenigsten Pflanzen (1): hier ist am meisten Platz.",
  },
  ...extra,
});
const list = (
  candidates: unknown[],
  hint: { text: string; nextAction: string | null } = {
    text: "Als Nächstes dran: Korbmarante.",
    // The thinnest zone says its room in the row, so the page shows no line of its own (US-QS-32, F-0162).
    nextAction: null,
  },
) => ({
  candidates,
  zones,
  hint,
  duplicates: [],
  unfit: [],
  duplicateHint: null,
  replenishment: {
    buffer: 2,
    zones: [],
    actions: { discover: false, suggestions: false },
    nextAction: null,
  },
});

const NONE_BOUGHT = {
  bought: [],
  hint: { text: "Noch kein Wunsch ist als gekauft vermerkt.", nextAction: "Tippe auf „Gekauft“." },
};
const NONE_DISCARDED = {
  discarded: [],
  hint: { text: "Kein Wunsch ist verworfen.", nextAction: "Tippe auf „Verwerfen“." },
};
/** The list of discarded wishes (US-WUN-05) is loaded with the page; stubs that know nothing else answer it empty. */
const fallback = (url: unknown) =>
  String(url).endsWith("/wishes/discarded") ? response(200, NONE_DISCARDED) : response(404, {});

/** The histories of bought (US-WUN-03) and discarded (US-WUN-05) wishes are loaded with the list; this answers them for stubs that know one body. */
const boughtOr = (url: unknown, body: unknown) =>
  response(
    200,
    String(url).endsWith("/wishes/bought")
      ? NONE_BOUGHT
      : String(url).endsWith("/wishes/discarded")
        ? NONE_DISCARDED
        : body,
  );

function fakeServer(initial: unknown, post?: () => Promise<Response>) {
  let current = initial;
  const fetchFn = vi.fn<typeof fetch>(async (url, init) => {
    const path = new URL(String(url)).pathname;
    if (path === "/wishes/candidates") return response(200, current);
    if (path === "/species")
      return response(200, {
        species: [{ id: "sp9", latinName: "Epipremnum aureum", germanName: "Efeutute" }],
      });
    if (path === "/wishes/bought") return response(200, NONE_BOUGHT);
    if (path === "/wishes" && init?.method === "POST" && post) {
      const r = await post();
      if (r.ok) current = list([candidate({ id: "w2", name: "Neu", german: null, title: "Neu" })]);
      return r;
    }
    return fallback(url);
  });
  vi.stubGlobal("fetch", fetchFn);
  return fetchFn;
}

afterEach(() => {
  at = "/";
  cleanup();
  vi.unstubAllGlobals();
  setViewportWidth(360);
});

describe("US-WUN-01 page of the candidate list", () => {
  it("US-WUN-01 · US-QS-22 shows per candidate the rank, title, zone with stock and difficulty word on a compact row", async () => {
    fakeServer(list([candidate()]));
    delayLoads();
    view(<WishlistPage api="http://api" token={token} />);
    expect((await screen.findByRole("status")).textContent).toContain("geladen");
    const item = (await screen.findAllByRole("listitem"))[0] as HTMLElement;
    expect(item.textContent).toContain("1. Korbmarante");
    // The scientific name is italic on the meta line, once (US-QS-32, SG-TYPE-08).
    expect(within(item).getByText("Calathea orbifolia").tagName).toBe("I");
    expect(item.textContent).toContain("Fenster 3 — 1 Pflanze");
    expect(item.textContent).toContain("Mittel");
    expect(screen.queryByText(/Besorge diese Pflanze/)).toBeNull();
  });

  it("US-QS-32 F-0162 a tie keeps its one line above the list; no line is repeated when the first row says the room", async () => {
    fakeServer(
      list([candidate()], {
        text: "Als Nächstes dran: Korbmarante.",
        nextAction: "Die Zonen sind gleich belegt: Beginne oben.",
      }),
    );
    view(<WishlistPage api="http://api" token={token} />);
    expect(await screen.findByText("Die Zonen sind gleich belegt: Beginne oben.")).toBeTruthy();
  });

  it("US-QS-08 · WCAG 2.5.3 the wish row's details button name contains its visible rank, title and zone", async () => {
    fakeServer(list([candidate()]));
    view(<WishlistPage api="http://api" token={token} />);
    const btn = await screen.findByRole("button", { name: /^1\. Korbmarante/ });
    // The name is the visible text in its visible order (no aria-label that could differ from it).
    expect(btn.hasAttribute("aria-label")).toBe(false);
    const label = btn.textContent ?? "";
    for (const text of ["1. Korbmarante Calathea orbifolia", "Fenster 3 — 1 Pflanze", "Mittel"])
      expect(label).toContain(text);
  });

  it("US-QS-32 each wish is one object row in one group, with the drawn placeholder and its actions beside it", async () => {
    fakeServer(list([candidate({ image: null })]));
    view(<WishlistPage api="http://api" token={token} />);
    const group = await screen.findByRole("list", { name: "Offene Kandidaten" });
    expect(group.className).toContain("[&>li:first-child]:rounded-t-card");
    const item = within(group).getAllByRole("listitem")[0] as HTMLElement;
    expect(item.querySelector('[class~="size-[56px]"] svg')).not.toBeNull();
    expect(
      within(item).getByRole("button", { name: "Gekauft: Korbmarante (Calathea orbifolia)" }),
    ).toBeTruthy();
  });

  it("US-WUN-01 · US-QS-22 · issue 1154 the candidates page by the free height below the controls", async () => {
    fakeServer(list([candidate()]));
    view(<WishlistPage api="http://api" token={token} host={{ onCaption: () => undefined }} />);
    const rows = await screen.findByRole("list", { name: "Offene Kandidaten" });
    expect(rows.hasAttribute("data-page-fit")).toBe(true);
    // Every region between the destination and the list passes the free height on.
    let region = rows.parentElement;
    while (region && region.getAttribute("aria-labelledby") !== "wishlist-title") {
      expect(region.className).toContain("flex-1");
      region = region.parentElement;
    }
    expect(region?.className).toContain("flex-1");
  });

  it("US-WUN-01 · US-QS-22 a row opens the full card in a layer: reasoning, picture with source and the why", async () => {
    fakeServer(list([candidate()]));
    view(<WishlistPage api="http://api" token={token} />, "/?sheet=wish-w1");
    const item = await screen.findByRole("heading", {
      name: "Korbmarante",
      level: 2,
    });
    const card = item.closest("li") as HTMLElement;
    expect(card.textContent).toContain("Mag gleichmäßig feuchte Erde.");
    expect(card.textContent).toContain("hier ist am meisten Platz");
    expect(card.textContent).toContain("Quelle: Wikimedia Commons");
    // P-05: no remote picture is loaded in the keeper's browser; only an explicit link to the address (until US-WUN-04).
    expect(card.querySelector("img")).toBeNull();
    const link = within(card).getByRole("link", { name: "Bild ansehen (öffnet extern)" });
    expect(link.getAttribute("href")).toBe("https://upload.example/c.jpg");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(link.getAttribute("referrerpolicy")).toBe("no-referrer");
  });

  it("US-WUN-01 keeps the order of the server and says unknown instead of guessing", async () => {
    fakeServer(
      list([
        candidate(),
        candidate({
          id: "w9",
          name: "Ficus",
          german: null,
          title: "Ficus",
          zone: null,
          stock: null,
          zoneText: "Ziel-Zone unbekannt",
          difficulty: null,
          reasoning: null,
          image: null,
          priority: {
            kind: "zone_unknown",
            text: "Ziel-Lichtzone unbekannt: dieser Wunsch zählt noch nicht mit.",
          },
        }),
      ]),
    );
    view(<WishlistPage api="http://api" token={token} />);
    await screen.findAllByRole("listitem");
    const rows = screen.getAllByRole("listitem");
    expect(rows[0]?.textContent).toContain("1. Korbmarante");
    expect(rows[1]?.textContent).toContain("2. Ficus");
    expect(plain(rows[1]?.textContent)).toContain("Ziel-Zone unbekannt · Schwierigkeit: unbekannt");
  });

  it("US-WUN-01 · US-QS-22 the card of a wish without picture says 'Kein Bild' and 'Schwierigkeit: unbekannt'", async () => {
    fakeServer(
      list([
        candidate({
          id: "w9",
          name: "Ficus",
          german: null,
          title: "Ficus",
          zone: null,
          stock: null,
          zoneText: "Ziel-Zone unbekannt",
          difficulty: null,
          reasoning: null,
          image: null,
          priority: { kind: "zone_unknown", text: "Ziel-Lichtzone unbekannt." },
        }),
      ]),
    );
    view(<WishlistPage api="http://api" token={token} />, "/?sheet=wish-w9");
    const card = (await screen.findByRole("heading", { name: "Ficus", level: 2 })).closest(
      "li",
    ) as HTMLElement;
    expect(card.textContent).toContain("Schwierigkeit: unbekannt");
    expect(card.textContent).toContain("Kein Bild");
    expect(card.querySelector("img")).toBeNull();
  });

  it("US-WUN-01 without open candidates says so and what to do next", async () => {
    fakeServer(
      list([], {
        text: "Keine offenen Kandidaten in der Wunschliste.",
        nextAction: "Erfasse einen Wunsch mit Ziel-Lichtzone.",
      }),
    );
    view(<WishlistPage api="http://api" token={token} />);
    await screen.findByRole("heading", { name: "Keine offenen Kandidaten" });
    expect(screen.getByText(/Erfasse einen Wunsch mit Ziel-Lichtzone\./)).toBeTruthy();
    expect(screen.queryByText("Keine offenen Kandidaten in der Wunschliste.")).toBeNull();
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
  });

  it("US-WUN-02 shows the replenishment warning of the server in the layer Hinweise (US-QS-22)", async () => {
    fakeServer({
      ...list([candidate()]),
      replenishment: {
        buffer: 2,
        zones: [
          {
            zoneId: "z3",
            zoneNumber: 3,
            name: "Fenster 3",
            open: 1,
            text: "Fenster 3 braucht Nachschub (1 offener Kandidat).",
          },
        ],
        actions: { discover: false, suggestions: false },
        nextAction: "Erfasse einen Wunsch mit Ziel-Zone Fenster 3.",
      },
    });
    view(<WishlistPage api="http://api" token={token} />);
    await userEvent.click(await screen.findByRole("button", { name: "Hinweise (1)" }));
    expect(
      await screen.findByText("Fenster 3 braucht Nachschub (1 offener Kandidat)."),
    ).toBeTruthy();
    expect(screen.getByText("Erfasse einen Wunsch mit Ziel-Zone Fenster 3.")).toBeTruthy();
  });

  it("US-WUN-01 shows a load error with a way to retry", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        response(500, { error: { code: "server.error", text: "Der Server antwortet nicht." } }),
      ),
    );
    view(<WishlistPage api="http://api" token={token} />);
    await screen.findByText("Der Server antwortet nicht.");
    expect(screen.getByRole("button", { name: /Erneut versuchen/ })).toBeTruthy();
  });
});

describe("US-QS-07 · DS-09 wishlist on the data layer", () => {
  it("US-QS-07 · DS-09 pending shows the skeleton with the one loading status", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>(() => undefined)),
    );
    delayLoads();
    view(<WishlistPage api="http://api" token={token} />);
    expect(await screen.findAllByRole("status")).toHaveLength(1);
    expect(screen.getByRole("status").textContent).toContain("Wunschliste wird geladen");
  });

  it("US-QS-07 · DS-09 a domain error shows the text and 'Erneut versuchen' loads again", async () => {
    let attempt = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: unknown) =>
        ++attempt === 1
          ? response(500, { error: { code: "server.error", text: "Der Server antwortet nicht." } })
          : boughtOr(url, list([candidate()])),
      ),
    );
    view(<WishlistPage api="http://api" token={token} />);
    await screen.findByText("Der Server antwortet nicht.");
    await userEvent.click(screen.getByRole("button", { name: "Erneut versuchen" }));
    expect(await screen.findByText(/Korbmarante$/)).toBeTruthy();
  });

  it("US-QS-07 · DS-09 offline after an earlier load shows the cached list with the note", async () => {
    let offline = false;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: unknown) => {
        if (offline) throw new TypeError("Failed to fetch");
        return boughtOr(url, list([candidate()]));
      }),
    );
    function Toggle() {
      const [open, setOpen] = useState(true);
      return (
        <>
          <button onClick={() => setOpen((o) => !o)}>umschalten</button>
          {open && <WishlistPage api="http://api" token={token} />}
        </>
      );
    }
    view(<Toggle />);
    await screen.findByText(/Korbmarante$/);
    offline = true;
    await userEvent.click(screen.getByRole("button", { name: "umschalten" }));
    await userEvent.click(screen.getByRole("button", { name: "umschalten" }));
    expect(await screen.findByText("Offline - zuletzt geladene Daten")).toBeTruthy();
    expect(screen.getByText(/Korbmarante$/)).toBeTruthy();
  });

  it("US-QS-07 · DS-09 a saved wish refreshes the list without a page reload", async () => {
    fakeServer(list([candidate()]), () => response(201, { wish: { id: "w2" } }));
    view(<WishlistPage api="http://api" token={token} />);
    await screen.findByText(/Korbmarante$/);
    await userEvent.click(screen.getByRole("button", { name: "Wunsch erfassen" }));
    await userEvent.type(await screen.findByLabelText("Name"), "Neu");
    await userEvent.click(screen.getByRole("button", { name: "Wunsch sichern" }));
    // The layer closes and the new row stands in the list (US-QS-22).
    expect(await screen.findByRole("button", { name: /^1\. Neu\b/ })).toBeTruthy();
    expect(screen.queryByText(/Korbmarante$/)).toBeNull();
    await waitFor(() => expect(screen.queryByLabelText("Name")).toBeNull());
  });
});

describe("US-QS-15 · F12 the wish layer leaves as it came", () => {
  it("US-QS-15 · F12 a wish layer keeps its card while it slides out, then removes it", async () => {
    holdSheetExit();
    fakeServer(list([candidate()]));
    view(<WishlistPage api="http://api" token={token} />, "/?sheet=wish-w1");
    await screen.findByRole("heading", { name: "Korbmarante", level: 2 });
    await userEvent.keyboard("{Escape}");
    expect(screen.getByText("Mag gleichmäßig feuchte Erde.")).toBeTruthy();
    endSheetExit();
    await waitFor(() => expect(screen.queryByText("Mag gleichmäßig feuchte Erde.")).toBeNull());
  });
});

describe("US-WUN-01 no remote picture is loaded (P-05)", () => {
  it("US-WUN-01 an address that is not https is not linked and nothing is embedded", async () => {
    fakeServer(list([candidate({ image: { url: "javascript:alert(1)", source: "Irgendwer" } })]));
    view(<WishlistPage api="http://api" token={token} />, "/?sheet=wish-w1");
    const item = (await screen.findByRole("heading", { name: /Korbmarante/, level: 2 })).closest(
      "li",
    ) as HTMLElement;
    expect(item.querySelector("img")).toBeNull();
    expect(item.querySelector("a")).toBeNull();
    expect(item.textContent).toContain("Kein Bild");
  });
});

describe("US-WUN-01 recording a wish", () => {
  beforeEach(() => {
    at = "/?sheet=new-wish";
  });
  const fill = async (name: string) => {
    await screen.findByRole("heading", { name: "Neuer Wunsch" });
    await userEvent.type(screen.getByLabelText("Name"), name);
  };

  it("US-WUN-01 sends the wish with the chosen zone and difficulty, reloads the list and confirms", async () => {
    const fetchFn = fakeServer(list([candidate()]), () => response(201, { wish: { id: "w2" } }));
    view(<WishlistPage api="http://api" token={token} />);
    await fill("Neu");
    await userEvent.selectOptions(screen.getByLabelText("Ziel-Lichtzone (optional)"), "z2");
    await userEvent.selectOptions(screen.getByLabelText("Schwierigkeit (optional)"), "3");
    await userEvent.click(screen.getByRole("button", { name: "Wunsch sichern" }));
    await screen.findByText(/Wunsch „Neu“ gesichert/);
    const post = fetchFn.mock.calls.find(([, init]) => init?.method === "POST");
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({
      name: "Neu",
      targetZoneId: "z2",
      difficulty: 3,
    });
    expect((post?.[1]?.headers as Record<string, string>)["Idempotency-Key"]).toBeTruthy();
    // The saved wish stands in the list, the layer is closed and its form is gone (US-QS-22).
    expect(await screen.findByRole("button", { name: /^1\. Neu\b/ })).toBeTruthy();
    await waitFor(() => expect(screen.queryByLabelText("Name")).toBeNull());
  });

  const refusal = (status: number, code: string, text: string, details?: unknown) => () =>
    response(status, { error: { code, text, ...(details ? { details } : {}) } });
  const save = () => userEvent.click(screen.getByRole("button", { name: "Wunsch sichern" }));
  const describedText = (el: HTMLElement) =>
    (el.getAttribute("aria-describedby") ?? "")
      .split(" ")
      .map((id) => document.getElementById(id)?.textContent ?? "")
      .join(" ");

  it("US-WUN-01 marks the name field when the name is taken: text next to it, focus, value kept, no success", async () => {
    fakeServer(
      list([candidate()]),
      refusal(409, "wish.name_taken", "Einen Wunsch mit diesem Namen gibt es schon."),
    );
    view(<WishlistPage api="http://api" token={token} />);
    await fill("Neu");
    await save();
    const name = screen.getByLabelText("Name") as HTMLInputElement;
    await vi.waitFor(() => expect(name.getAttribute("aria-invalid")).toBe("true"));
    expect(describedText(name)).toContain("gibt es schon");
    expect(document.activeElement).toBe(name);
    expect(name.value).toBe("Neu");
    expect(screen.queryByText(/gesichert/)).toBeNull();
    expect(screen.getByLabelText("Schwierigkeit (optional)").getAttribute("aria-invalid")).not.toBe(
      "true",
    );
  });

  it("US-WUN-01 marks the zone field when the server says the zone is not the keeper's", async () => {
    fakeServer(
      list([candidate()]),
      refusal(404, "light_zone.not_found", "Diese Lichtzone gibt es nicht."),
    );
    view(<WishlistPage api="http://api" token={token} />);
    await fill("Neu");
    await userEvent.selectOptions(screen.getByLabelText("Ziel-Lichtzone (optional)"), "z2");
    await save();
    const zone = screen.getByLabelText("Ziel-Lichtzone (optional)") as HTMLSelectElement;
    await vi.waitFor(() => expect(zone.getAttribute("aria-invalid")).toBe("true"));
    expect(describedText(zone)).toContain("gibt es nicht");
    expect(document.activeElement).toBe(zone);
    expect(zone.value).toBe("z2");
  });

  it("US-WUN-01 marks the field the server names in the details", async () => {
    fakeServer(
      list([candidate()]),
      refusal(422, "input.invalid", "Eine Eingabe ist ungültig.", [
        { field: "imageUrl", code: "input.invalid" },
      ]),
    );
    view(<WishlistPage api="http://api" token={token} />);
    await fill("Neu");
    await save();
    const url = screen.getByLabelText("Bild-Adresse (optional)");
    await vi.waitFor(() => expect(url.getAttribute("aria-invalid")).toBe("true"));
    expect(document.activeElement).toBe(url);
  });

  it("US-WUN-01 a refusal that names no field stays in an alert that takes the focus", async () => {
    fakeServer(list([candidate()]), refusal(500, "system.unexpected", "NullPointer at line 3"));
    view(<WishlistPage api="http://api" token={token} />);
    await fill("Neu");
    await save();
    const alert = await screen.findByRole("alert");
    // DS-49: the German text of the error code, never the raw server text.
    expect(alert.textContent).toContain("unerwarteter Fehler");
    expect(alert.textContent).not.toContain("NullPointer");
    await vi.waitFor(() => expect(document.activeElement).toBe(alert));
    expect(screen.getByLabelText("Name").getAttribute("aria-invalid")).not.toBe("true");
  });

  it("US-WUN-01 · FR-QG-11 an unreachable server shows the app's network text in the alert that takes the focus, not the generic error text", async () => {
    fakeServer(list([candidate()]), () => Promise.reject(new TypeError("Failed to fetch")));
    view(<WishlistPage api="http://api" token={token} />);
    await fill("Neu");
    await save();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Der Server ist gerade nicht erreichbar");
    expect(alert.textContent).not.toContain("Es ist ein Fehler aufgetreten");
    await vi.waitFor(() => expect(document.activeElement).toBe(alert));
  });

  it("US-WUN-01 refuses an empty name before sending: field marked, described, focused", async () => {
    const fetchFn = fakeServer(list([candidate()]), () => response(201, { wish: {} }));
    view(<WishlistPage api="http://api" token={token} />);
    await screen.findByRole("heading", { name: "Neuer Wunsch" });
    await save();
    const name = screen.getByLabelText("Name");
    expect(name.getAttribute("aria-invalid")).toBe("true");
    expect(describedText(name)).toContain("Name");
    await vi.waitFor(() => expect(document.activeElement).toBe(name));
    expect(fetchFn.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
  });

  it("US-WUN-01 refuses a picture address without source: the source field is marked and focused, values kept", async () => {
    const fetchFn = fakeServer(list([candidate()]), () => response(201, { wish: {} }));
    view(<WishlistPage api="http://api" token={token} />);
    await fill("Neu");
    await userEvent.type(
      screen.getByLabelText("Bild-Adresse (optional)"),
      "https://x.example/a.jpg",
    );
    await save();
    const source = screen.getByLabelText("Bildquelle (optional)");
    expect(source.getAttribute("aria-invalid")).toBe("true");
    expect(describedText(source)).toContain("Quelle");
    await vi.waitFor(() => expect(document.activeElement).toBe(source));
    expect((screen.getByLabelText("Bild-Adresse (optional)") as HTMLInputElement).value).toBe(
      "https://x.example/a.jpg",
    );
    expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe("Neu");
    expect(fetchFn.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
  });

  it("US-WUN-01 refuses an address that is not https and one with credentials on the address field", async () => {
    fakeServer(list([candidate()]));
    view(<WishlistPage api="http://api" token={token} />);
    await fill("Neu");
    await userEvent.type(screen.getByLabelText("Bildquelle (optional)"), "Quelle");
    const url = screen.getByLabelText("Bild-Adresse (optional)");
    await userEvent.type(url, "http://x.example/a.jpg");
    await save();
    expect(url.getAttribute("aria-invalid")).toBe("true");
    await userEvent.clear(url);
    await userEvent.type(url, "https://me:pw@x.example/a.jpg");
    await save();
    expect(url.getAttribute("aria-invalid")).toBe("true");
    expect(describedText(url)).toContain("https://");
  });

  it("US-WUN-01 a field loses its mark again when the next input is fine", async () => {
    fakeServer(list([candidate()]), () => response(201, { wish: { id: "w2" } }));
    view(<WishlistPage api="http://api" token={token} />);
    await screen.findByRole("heading", { name: "Neuer Wunsch" });
    await save();
    const name = screen.getByLabelText("Name");
    expect(name.getAttribute("aria-invalid")).toBe("true");
    await userEvent.type(name, "Neu");
    await save();
    await screen.findByText(/gesichert/);
    expect(name.getAttribute("aria-invalid")).not.toBe("true");
  });

  it("US-WUN-01 a server refusal of a field disappears as soon as that field is edited, without moving the focus", async () => {
    fakeServer(
      list([candidate()]),
      refusal(409, "wish.name_taken", "Einen Wunsch mit diesem Namen gibt es schon."),
    );
    view(<WishlistPage api="http://api" token={token} />);
    await fill("Neu");
    await save();
    const name = screen.getByLabelText("Name") as HTMLInputElement;
    await vi.waitFor(() => expect(name.getAttribute("aria-invalid")).toBe("true"));
    await userEvent.type(name, "x");
    expect(name.getAttribute("aria-invalid")).not.toBe("true");
    expect(screen.queryByText(/gibt es schon/)).toBeNull();
    expect(document.activeElement).toBe(name);
    expect(name.value).toBe("Neux");
  });

  it("US-WUN-01 editing another field keeps the server refusal of the name visible", async () => {
    fakeServer(
      list([candidate()]),
      refusal(409, "wish.name_taken", "Einen Wunsch mit diesem Namen gibt es schon."),
    );
    view(<WishlistPage api="http://api" token={token} />);
    await fill("Neu");
    await save();
    const name = screen.getByLabelText("Name");
    await vi.waitFor(() => expect(name.getAttribute("aria-invalid")).toBe("true"));
    await userEvent.type(screen.getByLabelText("Deutscher Name (optional)"), "Ein");
    expect(name.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText(/gibt es schon/)).toBeTruthy();
  });
});

describe("US-WUN-01 · DS-48 states and primitives", () => {
  it("US-WUN-01 · DS-52 while loading, a skeleton of the page stands in with one status and hidden blocks", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>(() => {})),
    );
    delayLoads();
    const { container } = view(<WishlistPage api="http://api" token={token} />);
    const status = await screen.findByRole("status");
    expect(status.textContent).toContain("Wunschliste wird geladen");
    expect(container.querySelectorAll('[aria-hidden="true"]').length).toBeGreaterThan(3);
    expect(screen.queryByRole("form")).toBeNull();
  });

  it("US-WUN-01 · DS-26 the empty list offers the next action: it takes the keeper to the form", async () => {
    fakeServer(
      list([], {
        text: "Keine offenen Kandidaten in der Wunschliste.",
        nextAction: "Erfasse einen Wunsch mit Ziel-Lichtzone.",
      }),
    );
    view(<WishlistPage api="http://api" token={token} />);
    await screen.findByRole("heading", { name: "Keine offenen Kandidaten" });
    await userEvent.click(screen.getByRole("button", { name: "Wunsch erfassen" }));
    // The species pick is the main way into the form (#902), so the focus goes there.
    expect(document.activeElement).toBe(screen.getByLabelText("Art suchen"));
  });

  it("US-WUN-01 · #902 picking a species from the catalog fills the wish; the free fields stay below Mehr Angaben", async () => {
    const fetchFn = fakeServer(list([candidate()]), () => response(201, { wish: { id: "w2" } }));
    view(<WishlistPage api="http://api" token={token} />, "/?sheet=new-wish");
    await screen.findByRole("heading", { name: "Neuer Wunsch" });
    // US-QS-32 (F-0171): the required Name is in the visible part, Mehr Angaben starts closed.
    expect(screen.getByLabelText("Name").closest("details")).toBeNull();
    expect(screen.getByText("Mehr Angaben").closest("details")?.open).toBe(false);
    await userEvent.type(screen.getByLabelText("Art suchen"), "Epip");
    await userEvent.click(await screen.findByRole("button", { name: /Epipremnum aureum/ }));
    expect(await screen.findByText(/Gewählt: Epipremnum aureum \(Efeutute\)/)).toBeTruthy();
    // The pick shows the names, so they do not open the group (issue 1032).
    expect(screen.getByText("Mehr Angaben").closest("details")?.open).toBe(false);
    await userEvent.click(screen.getByRole("button", { name: "Wunsch sichern" }));
    await screen.findByText(/Wunsch „Epipremnum aureum“ gesichert/);
    const post = fetchFn.mock.calls.find(([, init]) => init?.method === "POST");
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({
      name: "Epipremnum aureum",
      german: "Efeutute",
    });
    expect(screen.queryByText(/Gewählt:/)).toBeNull();
  });

  it("US-WUN-01 · #902 · US-QS-32 saving without a species names the missing name at the visible field; Mehr Angaben stays closed", async () => {
    fakeServer(list([candidate()]));
    view(<WishlistPage api="http://api" token={token} />, "/?sheet=new-wish");
    await screen.findByRole("heading", { name: "Neuer Wunsch" });
    await userEvent.click(screen.getByRole("button", { name: "Wunsch sichern" }));
    expect(await screen.findByText("Gib einen Namen ein.")).toBeTruthy();
    expect(screen.getByLabelText("Name").getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText("Mehr Angaben").closest("details")?.open).toBe(false);
  });

  it("US-QS-24 · US-WUN-01 'Neuer Wunsch' has no heading inside the form that repeats the layer title; Mehr Angaben starts closed; the save sits in the bar with Abbrechen, not in a sticky footer", async () => {
    fakeServer(list([candidate()]));
    view(<WishlistPage api="http://api" token={token} />, "/?sheet=new-wish");
    await screen.findByRole("heading", { name: "Neuer Wunsch" });
    const section = screen.getByRole("region", { name: "Wunsch erfassen" });
    expect(within(section).queryByRole("heading")).toBeNull();
    expect(screen.getByText("Mehr Angaben").closest("details")?.open).toBe(false);
    const save = screen.getByRole("button", { name: "Wunsch sichern" });
    const cancel = screen.getByRole("button", { name: "Abbrechen" });
    expect(cancel.compareDocumentPosition(save) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    expect(cancel.parentElement).toBe(save.parentElement);
    expect(document.querySelector("[class*='sticky'][class*='bottom-0']")).toBeNull();
  });

  it("US-WUN-01 · DS-50 the save button is disabled while the write runs, so a double tap writes once", async () => {
    let release: (r: Response) => void = () => {};
    const fetchFn = fakeServer(
      list([candidate()]),
      () => new Promise<Response>((resolve) => (release = resolve)),
    );
    view(<WishlistPage api="http://api" token={token} />, "/?sheet=new-wish");
    await screen.findByRole("heading", { name: "Neuer Wunsch" });
    await userEvent.type(screen.getByLabelText("Name"), "Neu");
    await userEvent.click(screen.getByRole("button", { name: "Wunsch sichern" }));
    const busy = (await screen.findByRole("button", { name: /Sichert/ })) as HTMLButtonElement;
    expect(busy.disabled).toBe(true);
    release(new Response(JSON.stringify({ wish: { id: "w2" } }), { status: 201 }));
    await screen.findByText(/gesichert/);
    expect(fetchFn.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(1);
  });
});

describe("US-WUN-03 record a purchase on the page", () => {
  const BOUGHT_HINT = {
    text: "„Korbmarante (Calathea orbifolia)“ ist als gekauft vermerkt. Der Wunsch steht nicht mehr in der Wunschliste, sondern unter „Gekauft“.",
    nextAction: "Lege die Pflanze jetzt als Pflanze in deiner Sammlung an.",
  };
  const historyOf = (titles: string[]) => ({
    bought: titles.map((title, i) => ({ id: `b${i}`, name: title, title, specimenId: null })),
    hint: {
      text: `${titles.length} Wünsche sind als gekauft vermerkt.`,
      nextAction: "Fehlt eine dieser Pflanzen noch in deiner Sammlung, lege sie dort an.",
    },
  });

  /** A server that moves the wish from the list into the history on "buy", or refuses with `refusal`. */
  function buyServer(refusal?: { status: number; code: string }) {
    let bought = false;
    const empty = list([], {
      text: "Keine offenen Kandidaten in der Wunschliste.",
      nextAction: "Erfasse einen Wunsch.",
    });
    const fetchFn = vi.fn<typeof fetch>(async (url, init) => {
      const path = new URL(String(url)).pathname;
      if (path === "/wishes/candidates") return response(200, bought ? empty : list([candidate()]));
      if (path === "/wishes/bought")
        return response(
          200,
          bought ? historyOf(["Korbmarante (Calathea orbifolia)"]) : NONE_BOUGHT,
        );
      if (path === "/wishes/w1/buy" && init?.method === "POST") {
        if (refusal)
          return response(refusal.status, {
            error: { code: refusal.code, text: "roh vom Server" },
          });
        bought = true;
        return response(200, {
          changed: true,
          wish: { id: "w1", status: "bought" },
          hint: BOUGHT_HINT,
        });
      }
      return fallback(url);
    });
    vi.stubGlobal("fetch", fetchFn);
    return fetchFn;
  }

  it("US-WUN-03 each open candidate offers 'Gekauft'", async () => {
    buyServer();
    view(<WishlistPage api="http://api" token={token} />);
    const item = (await screen.findAllByRole("listitem"))[0] as HTMLElement;
    expect(
      within(item).getByRole("button", { name: "Gekauft: Korbmarante (Calathea orbifolia)" }),
    ).toBeTruthy();
  });

  it("US-WUN-03 'Gekauft' sends the purchase with a repeat-guard key, hides the candidate and keeps it under 'Gekauft'", async () => {
    const fetchFn = buyServer();
    view(<WishlistPage api="http://api" token={token} />);
    await userEvent.click(await screen.findByRole("button", { name: /^Gekauft: / }));
    const done = await screen.findByText(BOUGHT_HINT.text);
    const status = done.closest('[role="status"]') as HTMLElement;
    expect(status.textContent).toContain(BOUGHT_HINT.nextAction);
    await vi.waitFor(() => expect(document.activeElement).toBe(status));
    const posts = fetchFn.mock.calls.filter(([, init]) => init?.method === "POST");
    expect(posts).toHaveLength(1);
    expect(new Headers(posts[0]?.[1]?.headers).get("Idempotency-Key")).toBeTruthy();
    expect(await screen.findByRole("heading", { name: "Keine offenen Kandidaten" })).toBeTruthy();
    // The history is the layer "Gekauft" (US-QS-22), an entry of the menu "Mehr" in the bar (US-WUN-03, SG-HEAD-05).
    await userEvent.click(await screen.findByRole("button", { name: "Mehr" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Gekauft" }));
    const history = await screen.findByRole("list", { name: "Gekaufte Wünsche" });
    expect(within(history).getByText("Korbmarante (Calathea orbifolia)")).toBeTruthy();
    expect(screen.getAllByRole("heading", { name: "Gekauft" }).length).toBeGreaterThan(0);
    expect(screen.getByText(/lege sie dort an/)).toBeTruthy();
  });

  it("US-WUN-03 without bought wishes there is no 'Gekauft' section", async () => {
    buyServer();
    view(<WishlistPage api="http://api" token={token} />);
    await screen.findAllByRole("listitem");
    expect(screen.queryByRole("button", { name: /^Gekauft \(/ })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Gekauft" })).toBeNull();
    // The entry stays in the menu, and its layer says that nothing is bought yet (US-WUN-03, SG-HEAD-05, P-09).
    await userEvent.click(await screen.findByRole("button", { name: "Mehr" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Gekauft" }));
    const layer = await screen.findByRole("dialog", { name: "Gekauft" });
    expect(within(layer).getByText(/Noch kein Wunsch ist als gekauft vermerkt/)).toBeTruthy();
  });

  it("US-WUN-03 a refusal shows the German text of its code, never the raw server text (P-10)", async () => {
    buyServer({ status: 409, code: "wish.not_open" });
    view(<WishlistPage api="http://api" token={token} />);
    await userEvent.click(await screen.findByRole("button", { name: /^Gekauft: / }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("nicht mehr offen");
    expect(alert.textContent).not.toContain("roh vom Server");
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
  });

  it("US-WUN-03 · DS-50 'Gekauft' is disabled while the write runs, so a double tap writes once", async () => {
    let release: (r: Response) => void = () => {};
    const fetchFn = vi.fn<typeof fetch>(async (url, init) => {
      const path = new URL(String(url)).pathname;
      if (path === "/wishes/candidates") return response(200, list([candidate()]));
      if (path === "/wishes/bought") return response(200, NONE_BOUGHT);
      if (init?.method === "POST") return new Promise<Response>((resolve) => (release = resolve));
      return fallback(url);
    });
    vi.stubGlobal("fetch", fetchFn);
    view(<WishlistPage api="http://api" token={token} />);
    const button = (await screen.findByRole("button", { name: /^Gekauft: / })) as HTMLButtonElement;
    await userEvent.click(button);
    await vi.waitFor(() => expect(button.disabled).toBe(true));
    await userEvent.click(button);
    release(
      new Response(JSON.stringify({ changed: true, wish: { id: "w1" }, hint: BOUGHT_HINT }), {
        status: 200,
      }),
    );
    await screen.findByText(BOUGHT_HINT.text);
    expect(fetchFn.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(1);
  });
});

describe("FR-WUN-06 #303 repair of duplicate wish names on the page", () => {
  beforeEach(() => {
    at = "/?sheet=hints";
  });
  const HINT = {
    text: "Diese Wünsche heißen gleich wie ein anderer: umbenennen oder zusammenführen.",
    nextAction: "Benenne jeden dieser Wünsche um oder lösche ihn.",
  };
  const withDuplicates = () => ({
    ...list([candidate()]),
    duplicates: [{ id: "w9", name: "Cafe", title: "Cafe" }],
    duplicateHint: HINT,
  });

  /** Serves the list with one duplicate until a repair succeeds, then without; or refuses with `refusal`. */
  function repairServer(refusal?: { status: number; code: string }) {
    let fixed = false;
    const fetchFn = vi.fn<typeof fetch>(async (url, init) => {
      const path = new URL(String(url)).pathname;
      if (path === "/wishes/candidates")
        return response(200, fixed ? list([candidate()]) : withDuplicates());
      if (path === "/wishes/bought") return response(200, NONE_BOUGHT);
      if (init?.method === "POST" && /^\/wishes\/w9\/(rename|remove-duplicate)$/.test(path)) {
        if (refusal)
          return response(refusal.status, {
            error: { code: refusal.code, text: "roh vom Server" },
          });
        fixed = true;
        return response(200, {
          wish: { id: "w9", name: "Cafe au lait" },
          removed: { id: "w9" },
          hint: { text: "Der Wunsch heißt jetzt „Cafe au lait“.", nextAction: "Prüfe weitere." },
        });
      }
      return fallback(url);
    });
    vi.stubGlobal("fetch", fetchFn);
    return fetchFn;
  }
  const posts = (f: ReturnType<typeof repairServer>) =>
    f.mock.calls.filter(([, init]) => init?.method === "POST");

  it("FR-WUN-06 #303 shows the hint and each duplicate with its actions, in the layer Hinweise (US-QS-22)", async () => {
    repairServer();
    view(<WishlistPage api="http://api" token={token} />);
    const section = await screen.findByRole("region", { name: "Doppelte Namen" });
    expect(within(section).getByText(HINT.text)).toBeTruthy();
    expect(within(section).getByText(HINT.nextAction)).toBeTruthy();
    expect(within(section).getByLabelText("Neuer Name für Cafe")).toBeTruthy();
    expect(within(section).getByRole("button", { name: "Umbenennen: Cafe" })).toBeTruthy();
    expect(within(section).getByRole("button", { name: "Löschen: Cafe" })).toBeTruthy();
  });

  it("US-QS-32 · SG-BTN-03 'Umbenennen' is filled, 'Löschen' is red plain, and the question has a red filled 'Löschen' and a plain 'Abbrechen'", async () => {
    repairServer();
    view(<WishlistPage api="http://api" token={token} />);
    const rename = await screen.findByRole("button", { name: "Umbenennen: Cafe" });
    const remove = screen.getByRole("button", { name: "Löschen: Cafe" });
    expect(isFilled(rename)).toBe(true);
    expect(classesOf(remove)).toContain("text-destructive");
    expect(classesOf(remove).some((c) => /^bg-/.test(c))).toBe(false);
    expect(hasOwnBorder(remove)).toBe(false);
    await userEvent.click(remove);
    expect(classesOf(screen.getByRole("button", { name: "Löschen: Cafe" }))).toContain(
      "bg-destructive",
    );
    const cancel = screen.getByRole("button", { name: "Abbrechen" });
    expect(isPlain(cancel)).toBe(true);
    expect(hasOwnBorder(cancel)).toBe(false);
  });

  it("FR-WUN-06 #303 without duplicates there is no such section", async () => {
    fakeServer(list([candidate()]));
    view(<WishlistPage api="http://api" token={token} />, "/");
    await screen.findAllByRole("listitem");
    expect(screen.queryByRole("region", { name: "Doppelte Namen" })).toBeNull();
  });

  it("FR-WUN-06 #303 rename sends the new name with a repeat-guard key and the hint goes away", async () => {
    const f = repairServer();
    view(<WishlistPage api="http://api" token={token} />);
    const field = await screen.findByLabelText("Neuer Name für Cafe");
    await userEvent.clear(field);
    await userEvent.type(field, "Cafe au lait");
    await userEvent.click(screen.getByRole("button", { name: "Umbenennen: Cafe" }));
    await screen.findByText(/heißt jetzt/);
    expect(posts(f)).toHaveLength(1);
    const [url, init] = posts(f)[0] ?? [];
    expect(String(url)).toBe("http://api/wishes/w9/rename");
    expect(JSON.parse(String(init?.body))).toEqual({ name: "Cafe au lait" });
    expect(new Headers(init?.headers).get("Idempotency-Key")).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Doppelte Namen" })).toBeNull();
  });

  it("FR-WUN-06 #303 a blank name sends nothing and says so", async () => {
    const f = repairServer();
    view(<WishlistPage api="http://api" token={token} />);
    const field = await screen.findByLabelText("Neuer Name für Cafe");
    await userEvent.clear(field);
    await userEvent.click(screen.getByRole("button", { name: "Umbenennen: Cafe" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Name");
    expect(posts(f)).toHaveLength(0);
  });

  it("FR-WUN-06 #303 a taken name shows the German text of its code, never the raw server text (P-10)", async () => {
    repairServer({ status: 409, code: "wish.name_taken" });
    view(<WishlistPage api="http://api" token={token} />);
    await userEvent.click(await screen.findByRole("button", { name: "Umbenennen: Cafe" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Einen Wunsch mit diesem Namen gibt es schon");
    expect(alert.textContent).not.toContain("roh vom Server");
    expect(screen.getByRole("region", { name: "Doppelte Namen" })).toBeTruthy();
  });

  it("FR-WUN-06 #303 delete asks first and sends nothing until it is confirmed", async () => {
    const f = repairServer();
    view(<WishlistPage api="http://api" token={token} />);
    await userEvent.click(await screen.findByRole("button", { name: "Löschen: Cafe" }));
    expect(screen.getByText(/Wirklich löschen/)).toBeTruthy();
    expect(posts(f)).toHaveLength(0);
    await userEvent.click(screen.getByRole("button", { name: "Abbrechen" }));
    expect(screen.queryByText(/Wirklich löschen/)).toBeNull();
    expect(posts(f)).toHaveLength(0);
    await userEvent.click(screen.getByRole("button", { name: "Löschen: Cafe" }));
    await userEvent.click(screen.getByRole("button", { name: "Löschen: Cafe" }));
    await vi.waitFor(() => expect(posts(f)).toHaveLength(1));
    expect(String(posts(f)[0]?.[0])).toBe("http://api/wishes/w9/remove-duplicate");
    await vi.waitFor(() =>
      expect(screen.queryByRole("region", { name: "Doppelte Namen" })).toBeNull(),
    );
  });

  it("FR-WUN-06 #303 · DS-50 the actions wait while a write runs, so a double tap writes once", async () => {
    let release: (r: Response) => void = () => {};
    const fetchFn = vi.fn<typeof fetch>(async (url, init) => {
      const path = new URL(String(url)).pathname;
      if (path === "/wishes/candidates") return response(200, withDuplicates());
      if (path === "/wishes/bought") return response(200, NONE_BOUGHT);
      if (init?.method === "POST") return new Promise<Response>((resolve) => (release = resolve));
      return fallback(url);
    });
    vi.stubGlobal("fetch", fetchFn);
    view(<WishlistPage api="http://api" token={token} />);
    const button = (await screen.findByRole("button", {
      name: "Umbenennen: Cafe",
    })) as HTMLButtonElement;
    await userEvent.click(button);
    await vi.waitFor(() => expect(button.disabled).toBe(true));
    await userEvent.click(button);
    release(
      new Response(JSON.stringify({ wish: {}, hint: { text: "ok", nextAction: "" } }), {
        status: 200,
      }),
    );
    await vi.waitFor(() =>
      expect(fetchFn.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(1),
    );
  });
});

describe("US-QS-14 · US-WUN-01 the wishlist hosted by the Sammlung", () => {
  it("US-QS-14 · US-WUN-01 with a host it has no main heading, names its section and reports the count line", async () => {
    fakeServer(list([candidate()]));
    const onCaption = vi.fn();
    const shown = view(<WishlistPage api="http://api" token={token} host={{ onCaption }} />);
    await screen.findByRole("list", { name: "Offene Kandidaten" });
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
    expect(screen.getByRole("heading", { level: 2, name: "Wunschliste" })).toBeTruthy();
    expect(onCaption).toHaveBeenLastCalledWith("1 offener Wunsch");
    shown.unmount();
    expect(onCaption).toHaveBeenLastCalledWith(null);
  });

  it("US-WUN-03 · SG-HEAD-05 with a host the '+' and the menu 'Mehr' go to the host's header as its two trailing actions and are taken back with the page", async () => {
    fakeServer(list([candidate()]));
    const onActions = vi.fn();
    const shown = view(
      <WishlistPage api="http://api" token={token} host={{ onCaption: vi.fn(), onActions }} />,
    );
    await screen.findByRole("list", { name: "Offene Kandidaten" });
    // The page draws neither of them itself: the host's header does (below md in the top bar).
    expect(screen.queryByRole("button", { name: "Wunsch erfassen" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Mehr" })).toBeNull();
    const last = onActions.mock.calls.at(-1)?.[0] as unknown[];
    expect(last).toHaveLength(2);
    shown.unmount();
    expect(onActions).toHaveBeenLastCalledWith(null);
  });
});

describe("US-QS-22 the wishlist fits one screen", () => {
  const many = (n: number) =>
    list(
      Array.from({ length: n }, (_, i) =>
        candidate({
          id: `w${i + 1}`,
          title: `Wunsch ${i + 1}`,
          name: `Wunsch ${i + 1}`,
          german: null,
        }),
      ),
    );

  it("US-QS-22 · US-QS-15 the wishes are compact rows on one scrolling list, ranked as before, at a tablet width too, with no pages", async () => {
    // The list of a page scrolls at every width (SG-LIST-01).
    setViewportWidth(1024);
    fakeServer(many(12));
    view(<WishlistPage api="http://api" token={token} />);
    await screen.findByRole("button", { name: /^1\. Wunsch 1\b/ });
    expect(screen.getAllByRole("listitem")).toHaveLength(12);
    expect(screen.getByRole("button", { name: /^12\. Wunsch 12\b/ })).toBeTruthy();
    expect(screen.queryByText(/^Seite \d+ von \d+$/)).toBeNull();
    expect(screen.queryByRole("button", { name: /^(Zurück|Weiter)$/ })).toBeNull();
  });

  it("US-QS-22 · US-WUN-03 'Wunsch erfassen' is the one filled action, the '+' of the header, and opens the form as a layer", async () => {
    fakeServer(many(2));
    view(<WishlistPage api="http://api" token={token} />);
    const primary = await screen.findByRole("button", { name: "Wunsch erfassen" });
    await waitFor(() => expect(screen.queryByLabelText("Name")).toBeNull());
    // An icon button without a visible word; the heading of the page is in the same row (SG-HEAD-05).
    expect(isFilled(primary)).toBe(true);
    expect(primary.textContent).toBe("");
    expect(primary.closest("[data-page-header]")?.querySelector("h1")?.textContent).toBe(
      "Wunschliste",
    );
    // The other controls are in the menu "Mehr", not buttons of the content.
    expect(screen.queryByRole("button", { name: /^Gekauft \(/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Verworfen \(/ })).toBeNull();
    await userEvent.click(primary);
    const layer = await screen.findByRole("dialog", { name: "Neuer Wunsch" });
    expect(within(layer).getByLabelText("Name")).toBeTruthy();
  });

  it("US-QS-22 · P-10 · US-WUN-03 the bought and the discarded wishes are reachable from the menu 'Mehr', the hints from the row of controls", async () => {
    fakeServer({
      ...many(1),
      duplicates: [{ id: "w9", name: "Cafe", title: "Cafe" }],
      duplicateHint: { text: "Doppelt.", nextAction: "Benenne um." },
    });
    view(<WishlistPage api="http://api" token={token} />);
    const hints = await screen.findByRole("button", { name: "Hinweise (1)" });
    await userEvent.click(hints);
    expect(await screen.findByRole("dialog", { name: "Hinweise" })).toBeTruthy();
  });

  it("US-QS-22 · P-09 an empty list says what to do next: its text names 'Wunsch erfassen', the '+' of the header is the one button", async () => {
    fakeServer(
      list([], { text: "Keine offenen Kandidaten.", nextAction: "Erfasse einen Wunsch." }),
    );
    view(<WishlistPage api="http://api" token={token} />);
    await screen.findByRole("heading", { name: "Keine offenen Kandidaten" });
    expect(screen.getByText(/Erfasse einen Wunsch\./)).toBeTruthy();
    expect(screen.getByText(/„Wunsch erfassen“/)).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Wunsch erfassen" })).toHaveLength(1);
  });

  it("US-QS-22 a layer mounts its content only while it is open", async () => {
    fakeServer(many(1));
    view(<WishlistPage api="http://api" token={token} />);
    await screen.findByRole("button", { name: /^1\. Wunsch 1\b/ });
    expect(screen.queryByLabelText("Art suchen")).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
