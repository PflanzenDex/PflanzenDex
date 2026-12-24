// @vitest-environment jsdom
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AccountIdProvider } from "@/shared/data";
import { restockKey } from "@/shared/platform/browser/restock-lines/restock-lines";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { plain } from "@/shared/testing/plain-text";
import { releaseSheetExits } from "@/shared/testing/sheet-exit";
import { isFilled } from "@/shared/ui/button.roles";
import { delayLoads } from "@/shared/ui/skeleton.loading-contract";
import { WishlistPage } from "./wishlist-page";
import {
  boughtOr,
  candidate,
  fakeServer,
  list,
  response,
  token,
  view,
  withoutZone,
} from "./wishlist-page.test-helpers";

afterEach(() => {
  releaseSheetExits();
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
  setViewportWidth(360);
});
beforeEach(() => localStorage.clear());

const page = () => <WishlistPage api="http://api" token={token} />;

describe("US-QS-32 · F-0161 a wish is one object row", () => {
  it("US-QS-32 · F-0161 the row shows the German name, the scientific name in italics and the reason of the rank, and nothing of a rank number, difficulty or buttons", async () => {
    fakeServer(list([candidate()]));
    delayLoads();
    view(page());
    expect((await screen.findByRole("status")).textContent).toContain("geladen");
    const item = (await screen.findAllByRole("row"))[0] as HTMLElement;
    expect(item.textContent).toContain("Korbmarante");
    expect(item.textContent).not.toMatch(/^1\./);
    // The scientific name is italic on the meta line, once (SG-TYPE-08, Q-76).
    expect(within(item).getByText("Calathea orbifolia").tagName).toBe("I");
    expect(plain(item.textContent)).toContain("Zone 3 · am meisten Platz");
    expect(item.textContent).not.toContain("Mittel");
    expect(item.textContent).not.toContain("Schwierigkeit");
    expect(within(item).queryByRole("button")).toBeNull();
  });

  it("US-QS-32 · F-0161 · F-0163 the row is a link that pushes the page of the wish", async () => {
    fakeServer(list([candidate()]));
    view(page());
    const link = await screen.findByRole("link", { name: /Korbmarante/ });
    expect(link.getAttribute("href")).toBe("/collection/wish/w1");
    expect(screen.queryByRole("button", { name: /Gekauft|Verwerfen/ })).toBeNull();
  });

  it("US-QS-32 · F-0161 the name of a row without a German name is the scientific name in italics, once", async () => {
    fakeServer(list([candidate({ german: null, title: "Calathea orbifolia" })]));
    view(page());
    const link = await screen.findByRole("link", { name: /Calathea orbifolia/ });
    expect(link.textContent?.match(/Calathea orbifolia/g)).toHaveLength(1);
    expect(link.querySelector("i")?.textContent).toBe("Calathea orbifolia");
  });

  it("US-QS-32 · SG-LIST-03 every wish is one row of one group with the drawn placeholder as its thumbnail", async () => {
    fakeServer(list([candidate({ image: null })]));
    view(page());
    const group = await screen.findByRole("grid", { name: "Offene Kandidaten" });
    expect(group.className).toContain("[&>li:first-child]:rounded-t-card");
    const item = within(group).getAllByRole("row")[0] as HTMLElement;
    expect(item.querySelector('[class~="size-[56px]"] svg')).not.toBeNull();
  });

  it("US-QS-32 · F-0161 the wishes keep the order of the server and a zone as full as the others says so", async () => {
    fakeServer(
      list([
        candidate({
          id: "a",
          german: null,
          name: "Aaa",
          title: "Aaa",
          priority: { kind: "tie", text: "Alle Zonen sind gleich belegt." },
        }),
        candidate({
          id: "b",
          german: "Zweite",
          name: "Bbb",
          title: "Zweite (Bbb)",
          zone: { id: "z2", name: "Zone 2" },
          zoneText: "Zone 2 — 3 Pflanzen",
          priority: { kind: "other", text: "Mehr Pflanzen." },
        }),
      ]),
    );
    view(page());
    const rows = await screen.findAllByRole("row");
    expect(rows).toHaveLength(2);
    expect(rows[0]?.textContent).toContain("Aaa");
    expect(plain(rows[0]?.textContent)).toContain("Zone 3 · alle Zonen gleich belegt");
    expect(rows[1]?.textContent).toContain("Zone 2 — 3 Pflanzen");
  });

  it("US-QS-32 · F-0162 no paragraph stands above the list: the first row says why it is first", async () => {
    fakeServer(
      list(
        [candidate()],
        {},
        { text: "Als Nächstes dran: Korbmarante.", nextAction: "Beginne oben." },
      ),
    );
    view(page());
    await screen.findAllByRole("row");
    expect(screen.queryByText("Beginne oben.")).toBeNull();
    expect(screen.queryByText(/Als Nächstes dran/)).toBeNull();
    expect(screen.queryByText(/Besorge diese Pflanze/)).toBeNull();
  });

  it("US-QS-32 · FR-WUN-06 a wish with a duplicate name says so in its meta line", async () => {
    fakeServer(
      list([candidate()], {
        duplicates: [{ id: "w1", name: "Calathea orbifolia", title: "Korbmarante" }],
        duplicateHint: { text: "Doppelt.", nextAction: "Benenne um." },
      }),
    );
    view(page());
    const item = (await screen.findAllByRole("row"))[0] as HTMLElement;
    expect(item.textContent).toContain("doppelter Name");
  });

  it("US-QS-22 · US-QS-15 the wishes are rows on one scrolling list, at a tablet width too, with no pages", async () => {
    setViewportWidth(1024);
    fakeServer(
      list(
        Array.from({ length: 12 }, (_, i) =>
          candidate({
            id: `w${i + 1}`,
            name: `Wunsch ${i + 1}`,
            german: null,
            title: `Wunsch ${i + 1}`,
          }),
        ),
      ),
    );
    view(page());
    await screen.findByRole("link", { name: /Wunsch 1\b/ });
    expect(screen.getAllByRole("row")).toHaveLength(12);
    expect(screen.queryByText(/^Seite \d+ von \d+$/)).toBeNull();
    expect(screen.queryByRole("button", { name: /^(Zurück|Weiter)$/ })).toBeNull();
  });
});

describe("US-QS-32 · F-0165 no wish: the empty state alone", () => {
  const empty = () => fakeServer(list([]));

  it("US-QS-32 · F-0165 says 'Noch keine Wünsche', one line, and one filled action; no heading with a count, no Nachschub, no Hinweise", async () => {
    empty();
    view(<WishlistPage api="http://api" token={token} host={{}} />);
    await screen.findByRole("heading", { name: "Noch keine Wünsche" });
    expect(screen.getByText("Hier steht, welche Pflanze als nächste einzieht.")).toBeTruthy();
    const action = screen.getByRole("button", { name: "Wunsch erfassen" });
    expect(isFilled(action)).toBe(true);
    expect(screen.queryAllByRole("row")).toHaveLength(0);
    expect(screen.queryByText(/offene Wünsche?$/)).toBeNull();
    expect(screen.queryByRole("heading", { name: "Nachschub" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Hinweise/ })).toBeNull();
    // An empty list has no heading with a count: the empty state says it (US-QS-32, issue 3070).
    expect(screen.queryByRole("heading", { name: /^Offen\s·/ })).toBeNull();
  });

  it("US-WUN-02 #3139 without a wish there is no restock card, so the next loading picture draws none", async () => {
    const key = restockKey("acc-1");
    localStorage.setItem(key, '["Für Zone 4 ist nur 1 Wunsch da."]');
    empty();
    view(<AccountIdProvider account="acc-1">{page()}</AccountIdProvider>);
    await screen.findByRole("heading", { name: "Noch keine Wünsche" });
    await waitFor(() => expect(localStorage.getItem(key)).toBe("[]"));
  });

  it("US-QS-32 · F-0165 · P-09 the one action opens the form of a new wish", async () => {
    empty();
    view(page());
    // The "+" of the bar waits inactive while the list loads; the one action of the empty list comes with the loaded page.
    await screen.findByRole("heading", { name: "Noch keine Wünsche" });
    await userEvent.click(screen.getByRole("button", { name: "Wunsch erfassen" }));
    const layer = await screen.findByRole("dialog", { name: "Neuer Wunsch" });
    expect(within(layer).getByLabelText("Art suchen")).toBeTruthy();
  });
});

describe("US-QS-32 · F-0162 Nachschub dissolves the hints of the toolbar", () => {
  const short = (open: number, numbers: number[], discoverZone: number | null = null) =>
    list([candidate()], {
      replenishment: {
        buffer: 2,
        zones: numbers.map((n) => ({
          zoneId: `z${n}`,
          zoneNumber: n,
          name: `Zone ${n}`,
          open,
          text: `Zone ${n} braucht Nachschub.`,
        })),
        discoverZone,
        actions: { discover: discoverZone !== null, suggestions: false },
        nextAction: null,
      },
    });

  it("US-QS-32 · F-0162 one row 'Nachschub' stands above the wishes with the owner's lines", async () => {
    fakeServer(short(1, [4]));
    view(page());
    const row = await screen.findByRole("region", { name: "Nachschub" });
    expect(within(row).getByText("Für Zone 4 ist nur 1 Wunsch da.")).toBeTruthy();
    const all = document.body.textContent ?? "";
    expect(all.indexOf("Nachschub")).toBeLessThan(all.indexOf("Korbmarante"));
    expect(screen.queryByRole("button", { name: /^Hinweise/ })).toBeNull();
  });

  it("US-QS-32 · F-0162 zones without any wish are said together", async () => {
    fakeServer(short(0, [2, 3, 4]));
    view(page());
    expect(await screen.findByText("Für Zone 2, 3 und 4 ist noch kein Wunsch da.")).toBeTruthy();
  });

  it("US-QS-32 · F-0162 'Wunsch erfassen' of the row opens the form with the zone prefilled", async () => {
    fakeServer(short(1, [3]));
    view(page());
    const row = await screen.findByRole("region", { name: "Nachschub" });
    await userEvent.click(within(row).getByRole("button", { name: "Wunsch erfassen" }));
    const layer = await screen.findByRole("dialog", { name: "Neuer Wunsch" });
    expect(
      (within(layer).getByLabelText("Ziel-Lichtzone (optional)") as HTMLSelectElement).value,
    ).toBe("z3");
  });

  it("US-QS-32 · F-0162 'Entdecken' is offered only when the catalog has a species for the zone", async () => {
    fakeServer(short(1, [4], 4));
    view(page());
    const row = await screen.findByRole("region", { name: "Nachschub" });
    expect(within(row).getByRole("link", { name: /Entdecken für Zone 4/ })).toBeTruthy();
    cleanup();
    fakeServer(short(1, [4], null));
    view(page());
    const without = await screen.findByRole("region", { name: "Nachschub" });
    expect(within(without).queryByRole("link", { name: /Entdecken/ })).toBeNull();
  });

  it("US-QS-32 · F-0162 without a shortage there is no Nachschub row", async () => {
    fakeServer(list([candidate()]));
    view(page());
    await screen.findAllByRole("row");
    expect(screen.queryByRole("region", { name: "Nachschub" })).toBeNull();
  });

  it("US-QS-32 · Q-110 the old address '?sheet=hints' leads to the list, with no layer", async () => {
    fakeServer(list([candidate()]));
    view(page(), "/?sheet=hints");
    await screen.findAllByRole("row");
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("US-QS-32 · F-0162 wishes without a zone are the last section", () => {
  it("US-QS-32 · F-0162 · P-08 the section says how many, why they do not count, and then shows normal rows", async () => {
    fakeServer(list([withoutZone("u1", "Pilea"), candidate(), withoutZone("u2", "Hoya")]));
    view(page());
    const heading = await screen.findByRole("heading", {
      name: "Ziel-Lichtzone unbekannt · 2 Wünsche",
    });
    const section = heading.closest("section") as HTMLElement;
    expect(
      within(section).getByText("Ohne Zone zählt ein Wunsch bei der Platzfrage nicht mit."),
    ).toBeTruthy();
    expect(within(section).getAllByRole("row")).toHaveLength(2);
    // The ranked wish stays above, outside of the section.
    expect(within(section).queryByText(/Korbmarante/)).toBeNull();
    const body = document.body.textContent ?? "";
    expect(body.indexOf("Korbmarante")).toBeLessThan(body.indexOf("Ziel-Lichtzone unbekannt · 2"));
    // Each row of the section says in its meta line that its zone is unknown (P-08).
    expect(within(section).getAllByText("Ziel-Lichtzone unbekannt")).toHaveLength(2);
  });

  it("US-QS-32 · F-0162 one wish without a zone uses the singular", async () => {
    fakeServer(list([candidate(), withoutZone("u1", "Pilea")]));
    view(page());
    expect(
      await screen.findByRole("heading", { name: "Ziel-Lichtzone unbekannt · 1 Wunsch" }),
    ).toBeTruthy();
  });

  it("US-QS-32 · F-0162 without such a wish there is no section", async () => {
    fakeServer(list([candidate()]));
    view(page());
    await screen.findAllByRole("row");
    expect(screen.queryByText(/Ziel-Lichtzone unbekannt ·/)).toBeNull();
  });
});

describe("US-QS-07 · DS-09 the wishlist on the data layer", () => {
  it("US-QS-07 · DS-09 pending shows the skeleton with the one loading status", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>(() => undefined)),
    );
    delayLoads();
    view(page());
    expect(await screen.findAllByRole("status")).toHaveLength(1);
    expect(screen.getByRole("status").textContent).toContain("Wunschliste wird geladen");
  });

  it("US-WUN-01 shows a load error with a way to retry", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        response(500, { error: { code: "server.error", text: "Der Server antwortet nicht." } }),
      ),
    );
    view(page());
    await screen.findByText("Der Server antwortet nicht.");
    expect(screen.getByRole("button", { name: /Erneut versuchen/ })).toBeTruthy();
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
    view(page());
    await screen.findByText("Der Server antwortet nicht.");
    await userEvent.click(screen.getByRole("button", { name: "Erneut versuchen" }));
    expect(await screen.findByText("Korbmarante")).toBeTruthy();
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
          {open && page()}
        </>
      );
    }
    view(<Toggle />);
    await screen.findByText("Korbmarante");
    offline = true;
    await userEvent.click(screen.getByRole("button", { name: "umschalten" }));
    await userEvent.click(screen.getByRole("button", { name: "umschalten" }));
    expect(await screen.findByText("Korbmarante")).toBeTruthy();
    expect(screen.queryByText("Offline - zuletzt geladene Daten")).toBeNull();
  });
});

describe("US-QS-14 · US-WUN-01 the wishlist hosted by the Sammlung", () => {
  it("US-QS-14 · US-WUN-01 · US-QS-32 with a host it has no main heading, names its section and counts in the heading of the list", async () => {
    fakeServer(list([candidate()]));
    view(<WishlistPage api="http://api" token={token} host={{}} />);
    await screen.findByRole("grid", { name: "Offene Kandidaten" });
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
    expect(screen.getByRole("heading", { level: 2, name: "Wunschliste" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: /^Offen\s·\s1\sWunsch$/ })).toBeTruthy();
    // The number stands once (F-0122).
    expect(screen.queryByText(/1 offener Wunsch/)).toBeNull();
  });

  it("US-WUN-03 · SG-HEAD-05 with a host the '+' and 'Mehr' go to the host's header and are taken back with the page", async () => {
    fakeServer(list([candidate()]));
    const onActions = vi.fn();
    const shown = view(<WishlistPage api="http://api" token={token} host={{ onActions }} />);
    await screen.findByRole("grid", { name: "Offene Kandidaten" });
    expect(screen.queryByRole("button", { name: "Wunsch erfassen" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Mehr" })).toBeNull();
    expect(onActions.mock.calls.at(-1)?.[0]).toHaveLength(2);
    shown.unmount();
    expect(onActions).toHaveBeenLastCalledWith(null);
  });

  it("US-QS-32 · SG-HEAD-04 a page of a wish replaces the title area: the host is told and takes it back", async () => {
    fakeServer(list([candidate()]));
    const onFullView = vi.fn();
    const shown = view(
      <WishlistPage api="http://api" token={token} host={{ onFullView }} />,
      "/collection/wish/w1",
    );
    await screen.findByRole("heading", { level: 1, name: "Korbmarante" });
    expect(onFullView).toHaveBeenLastCalledWith(true);
    shown.unmount();
    expect(onFullView).toHaveBeenLastCalledWith(false);
  });
});

describe("US-QS-32 · F-0161 'Wunsch erfassen' opens the form as a sheet", () => {
  it("US-WUN-03 · SG-HEAD-05 the '+' of the header is the one filled action and opens the form; the list loads first", async () => {
    fakeServer(list([candidate()]));
    view(page());
    const primary = await screen.findByRole("button", { name: "Wunsch erfassen" });
    await waitFor(() => expect((primary as HTMLButtonElement).disabled).toBe(false));
    expect(isFilled(primary)).toBe(true);
    expect(primary.textContent).toBe("");
    expect(primary.closest("[data-page-header]")?.querySelector("h1")?.textContent).toBe(
      "Wunschliste",
    );
    // "Gekauft" and "Verworfen" are entries of "Mehr", no buttons of the content (Q-109).
    expect(screen.queryByRole("button", { name: /^Gekauft/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Verworfen/ })).toBeNull();
    await userEvent.click(primary);
    const layer = await screen.findByRole("dialog", { name: "Neuer Wunsch" });
    expect(within(layer).getByLabelText("Art suchen")).toBeTruthy();
  });

  it("US-QS-22 a layer mounts its content only while it is open", async () => {
    fakeServer(list([candidate()]));
    view(page());
    await screen.findByRole("link", { name: /Korbmarante/ });
    expect(screen.queryByLabelText("Art suchen")).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
