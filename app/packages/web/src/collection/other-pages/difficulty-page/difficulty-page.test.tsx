// @vitest-environment jsdom
import type { ReactElement } from "react";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { plain } from "@/shared/testing/plain-text";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { endSheetExit, holdSheetExit, releaseSheetExits } from "@/shared/testing/sheet-exit";
import { DifficultyPage } from "./difficulty-page";
import { delayLoads } from "@/shared/ui/skeleton.loading-contract";

afterEach(releaseSheetExits);

/** Renders in a router, because layers and pages live in the address (US-QS-22); `url` opens a layer. */
const view = (ui: ReactElement, url = "/") =>
  render(<MemoryRouter initialEntries={[url]}>{ui}</MemoryRouter>);

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const zone = { id: "z2", name: "Zone 2", luxCeiling: 15000, ppfd: 300, sortOrder: 1 };
const row = (extra: Record<string, unknown> = {}) => ({
  speciesId: "sp1",
  speciesName: "Bogenhanf",
  botanicalName: "Dracaena trifasciata",
  zone,
  wateringHint: "alle 10 Tage",
  substrate: "Humus",
  pruning: "selten",
  successCriteria: "Neue Blätter wachsen aufrecht.",
  difficulty: 1,
  ...extra,
});
/** The comparison values of the layer of one species as label and value pairs (US-QS-22). */
const valuesOf = async (name: string) => {
  const layer = await screen.findByRole("dialog", { name });
  const dl = layer.querySelector("dl") as HTMLElement;
  return new Map(
    [...dl.querySelectorAll("dt")].map((dt) => [
      dt.textContent,
      dt.nextElementSibling?.textContent,
    ]),
  );
};
// The layers are dialogs and drawers; jsdom lacks pointer capture, which they use.
Element.prototype.setPointerCapture ??= () => undefined;
Element.prototype.releasePointerCapture ??= () => undefined;
const serverError = { error: { code: "server.error", text: "Der Server antwortet nicht." } };

function fakeServer(rows: () => Promise<Response>) {
  const fetchFn = vi.fn<typeof fetch>(async (url) =>
    new URL(String(url)).pathname === "/specimens/difficulty" ? rows() : response(404, {}),
  );
  vi.stubGlobal("fetch", fetchFn);
  return fetchFn;
}
const token = async () => "tok";

beforeEach(() => setViewportWidth(360));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-BES-05 page of the difficulty overview", () => {
  it("US-BES-05 · US-QS-22 shows one compact entry per species with the difficulty as a word and the zone", async () => {
    fakeServer(() =>
      response(200, {
        rows: [row(), row({ speciesId: "sp2", speciesName: "Gummibaum", difficulty: 3 })],
      }),
    );
    delayLoads();
    view(<DifficultyPage api="http://api" token={token} />);
    expect((await screen.findByRole("status")).textContent).toContain("geladen");
    const list = await screen.findByRole("list", { name: "Artenvergleich" });
    const entries = within(list).getAllByRole("listitem");
    expect(entries).toHaveLength(2);
    expect(entries[0]?.textContent).toContain("Bogenhanf");
    expect(plain(entries[0]?.textContent)).toContain("Schwierigkeit: leicht · Zone 2");
    expect(plain(entries[1]?.textContent)).toContain("Schwierigkeit: schwierig");
  });

  it("US-QS-32 · #1934 no hint stands above the list: neither the order nor the values left out are explained (SG-STATE-06)", async () => {
    fakeServer(() =>
      response(200, { rows: [row({ zone: null }), row({ speciesId: "sp2", zone: null })] }),
    );
    view(<DifficultyPage api="http://api" token={token} />);
    await screen.findByRole("list", { name: "Artenvergleich" });
    expect(screen.queryByText(/die leichtesten zuerst/)).toBeNull();
    expect(screen.queryByText(/Bei keiner Art angegeben/)).toBeNull();
  });

  it("US-QS-32 · SG-ICON-01 every comparison entry ends with a chevron icon, not the glyph ›, and its name stays the visible text", async () => {
    fakeServer(() => response(200, { rows: [row()] }));
    view(<DifficultyPage api="http://api" token={token} />);
    const entry = await screen.findByRole("button", {
      name: /^Vergleichswerte: Bogenhanf Dracaena trifasciata/,
    });
    expect(entry.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    expect(entry.querySelector("svg")?.getAttribute("class")).toContain("size-5");
    expect(entry.textContent).not.toContain("›");
  });

  it("US-QS-32 the entry's label names the German and the scientific name in the order the row shows them (WCAG 2.5.3)", async () => {
    fakeServer(() => response(200, { rows: [row()] }));
    view(<DifficultyPage api="http://api" token={token} />);
    const entry = await screen.findByRole("button", {
      name: /^Vergleichswerte: Bogenhanf Dracaena trifasciata/,
    });
    // The whole visible text, title and meta line, is part of the label (axe label-content-name-mismatch).
    // The no-break space before a dot (US-QS-15) is a space to the label and to a screen reader.
    const parts = Array.from(entry.querySelectorAll(":scope > span > span"), (n) =>
      plain(n.textContent),
    );
    expect(entry.getAttribute("aria-label")).toBe(`Vergleichswerte: ${parts.join(" ")}`);
  });

  it("US-BES-05 · US-QS-22 the layer of a species shows all columns of the comparison", async () => {
    fakeServer(() => response(200, { rows: [row()] }));
    view(<DifficultyPage api="http://api" token={token} />, "/?sheet=compare-sp1");
    const values = await valuesOf("Bogenhanf");
    expect([...values.entries()]).toEqual([
      ["Lateinischer Name", "Dracaena trifasciata"],
      ["Lichtzone", "Zone 2"],
      ["Gießregel", "alle 10 Tage"],
      ["Substrat", "Humus"],
      ["Schnitt", "selten"],
      ["Erfolgskriterien", "Neue Blätter wachsen aufrecht."],
      ["Schwierigkeit", "Leicht"],
    ]);
  });

  it("US-BES-05 · US-QS-24 maps 2 to Mittel and folds the unknown values into one line with the next step (P-08)", async () => {
    fakeServer(() =>
      response(200, {
        rows: [
          row({ difficulty: 2, zone: null, wateringHint: null, substrate: null, pruning: null }),
        ],
      }),
    );
    view(<DifficultyPage api="http://api" token={token} />, "/?sheet=compare-sp1");
    const values = await valuesOf("Bogenhanf");
    expect(values.get("Schwierigkeit")).toBe("Mittel");
    expect(values.has("Lichtzone")).toBe(false);
    expect(values.has("Substrat")).toBe(false);
    const layer = screen.getByRole("dialog", { name: "Bogenhanf" });
    expect(within(layer).getByText("4 Vergleichswerte fehlen")).toBeTruthy();
    expect(within(layer).getByRole("link", { name: "Artprofil öffnen" }).getAttribute("href")).toBe(
      "/collection/species/sp1",
    );
    expect(screen.queryByText(/unbekannt/)).toBeNull();
  });

  it("US-LIC-01 · P-09 an unknown lux need names Lichtbedarf eintragen instead of the profile link", async () => {
    fakeServer(() =>
      response(200, {
        rows: [
          row({
            difficulty: 2,
            zone: null,
            zoneSource: null,
            lightNeedUnknown: true,
            wateringHint: null,
            substrate: null,
            pruning: null,
          }),
        ],
      }),
    );
    view(<DifficultyPage api="http://api" token={token} />, "/?sheet=compare-sp1");
    const layer = await screen.findByRole("dialog", { name: "Bogenhanf" });
    expect(
      within(layer)
        .getByRole("link", { name: "Lichtbedarf eintragen für „Bogenhanf“" })
        .getAttribute("href"),
    ).toBe("/collection/species/sp1?sheet=care&field=lichtbedarf");
    expect(within(layer).queryByRole("link", { name: "Artprofil öffnen" })).toBeNull();
  });

  it("US-BES-05 keeps the order delivered by the server", async () => {
    fakeServer(() =>
      response(200, {
        rows: [
          row({ speciesId: "a", speciesName: "Erste" }),
          row({ speciesId: "b", speciesName: "Zweite" }),
        ],
      }),
    );
    view(<DifficultyPage api="http://api" token={token} />);
    const entries = within(
      await screen.findByRole("list", { name: "Artenvergleich" }),
    ).getAllByRole("listitem");
    expect(entries[0]?.textContent).toContain("Erste");
    expect(entries[1]?.textContent).toContain("Zweite");
  });

  it("US-BES-05 · US-BES-09 shows my care-profile zone and watering and says where they come from (#306)", async () => {
    fakeServer(() =>
      response(200, {
        rows: [
          row({ zoneSource: "profile", ownWatering: { growthDays: 7, dormancyDays: 21 } }),
          row({
            speciesId: "sp2",
            botanicalName: "Aloe vera",
            zoneSource: "species",
            ownWatering: { growthDays: 5, dormancyDays: null },
          }),
        ],
      }),
    );
    view(<DifficultyPage api="http://api" token={token} />, "/?sheet=compare-sp1");
    const values = await valuesOf("Bogenhanf");
    expect(values.get("Lichtzone")).toBe("Zone 2 (dein Pflegeprofil)");
    expect(values.get("Gießregel")).toBe(
      "alle 7\u00a0Tage, in der Ruhe alle 21\u00a0Tage (dein Pflegeprofil)",
    );
  });

  it("US-BES-05 without a care profile the catalog values stand without a note", async () => {
    fakeServer(() => response(200, { rows: [row({ zoneSource: "species", ownWatering: null })] }));
    view(<DifficultyPage api="http://api" token={token} />, "/?sheet=compare-sp1");
    const values = await valuesOf("Bogenhanf");
    expect(values.get("Gießregel")).toBe("alle 10 Tage");
    expect(screen.queryByText(/dein Pflegeprofil/)).toBeNull();
  });

  it("US-BES-05 says what to do without a species (P-09)", async () => {
    fakeServer(() => response(200, { rows: [] }));
    view(<DifficultyPage api="http://api" token={token} />);
    expect((await screen.findByText(/Noch keine Art/)).textContent).toContain("Pflanze");
    expect(screen.queryByRole("list", { name: "Artenvergleich" })).toBeNull();
  });

  it("US-BES-05 · P-10 names the species that are missing because they cannot be read", async () => {
    fakeServer(() => response(200, { rows: [row()], unreadable: 2 }));
    view(<DifficultyPage api="http://api" token={token} />);
    await screen.findByRole("list", { name: "Artenvergleich" });
    expect(screen.getByText(/2 Arten deiner Pflanzen kannst du nicht mehr lesen/)).toBeTruthy();
  });

  it("US-BES-05 · P-10 without readable species the empty state still names the missing ones", async () => {
    fakeServer(() => response(200, { rows: [], unreadable: 1 }));
    view(<DifficultyPage api="http://api" token={token} />);
    expect(
      await screen.findByText(/1 Art deiner Pflanzen kannst du nicht mehr lesen/),
    ).toBeTruthy();
  });

  it("US-BES-05 without unreadable species there is no note", async () => {
    fakeServer(() => response(200, { rows: [row()], unreadable: 0 }));
    view(<DifficultyPage api="http://api" token={token} />);
    await screen.findByRole("list", { name: "Artenvergleich" });
    expect(screen.queryByText(/nicht mehr lesen/)).toBeNull();
  });

  it("US-BES-05 keeps an error visible and reloads on request (P-10)", async () => {
    let attempt = 0;
    fakeServer(() =>
      ++attempt === 1 ? response(500, serverError) : response(200, { rows: [row()] }),
    );
    view(<DifficultyPage api="http://api" token={token} />);
    expect((await screen.findByRole("alert")).textContent).toContain("Der Server antwortet nicht.");
    await userEvent.click(screen.getByRole("button", { name: "Erneut versuchen" }));
    expect(await screen.findByRole("list", { name: "Artenvergleich" })).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("US-BES-05 without sign-in nothing is queried", async () => {
    const fetchFn = fakeServer(() => response(200, { rows: [] }));
    view(<DifficultyPage api="http://api" token={async () => undefined} />);
    expect((await screen.findByRole("alert")).textContent).toContain("Bitte melde dich neu an.");
    expect(fetchFn).not.toHaveBeenCalled();
  });
});

describe("US-QS-24 the comparison folds unknown values", () => {
  it("US-QS-32 · #1934 an entry shows its difficulty on the meta line; without one it says 'Schwierigkeit unbekannt', written out (SG-STATE-06, P-08)", async () => {
    fakeServer(() =>
      response(200, {
        rows: [
          row({ zone: null }),
          row({ speciesId: "sp2", speciesName: "Gummibaum", difficulty: null }),
        ],
      }),
    );
    view(<DifficultyPage api="http://api" token={token} />);
    const entries = within(
      await screen.findByRole("list", { name: "Artenvergleich" }),
    ).getAllByRole("listitem");
    expect(plain(entries[0]?.textContent)).toContain("Schwierigkeit: leicht");
    expect(plain(entries[1]?.textContent)).toContain("Schwierigkeit unbekannt · Zone 2");
    // The unknown light zone is not counted on the row: the layer of the species folds it (US-QS-24).
    expect(plain(entries[0]?.textContent)).not.toContain("fehlt");
  });

  it("US-QS-32 · #1934 a difficulty unknown for every species stays written out on every row, with no hint above the list", async () => {
    fakeServer(() =>
      response(200, {
        rows: [
          row({ zone: null, difficulty: null }),
          row({ speciesId: "sp2", zone: null, difficulty: null }),
        ],
      }),
    );
    view(<DifficultyPage api="http://api" token={token} />);
    const entries = within(
      await screen.findByRole("list", { name: "Artenvergleich" }),
    ).getAllByRole("listitem");
    for (const entry of entries)
      expect(plain(entry.textContent)).toContain("Schwierigkeit unbekannt");
    expect(screen.queryByText(/Bei keiner Art angegeben/)).toBeNull();
  });

  it("US-QS-24 a blank or empty value counts as unknown in the layer (P-08)", async () => {
    fakeServer(() =>
      response(200, { rows: [row({ wateringHint: "  ", substrate: "", zone: null })] }),
    );
    view(<DifficultyPage api="http://api" token={token} />, "/?sheet=compare-sp1");
    const values = await valuesOf("Bogenhanf");
    expect(values.has("Gießregel")).toBe(false);
    expect(values.has("Substrat")).toBe(false);
    expect(values.has("Lichtzone")).toBe(false);
    const layer = screen.getByRole("dialog", { name: "Bogenhanf" });
    expect(within(layer).getByText("3 Vergleichswerte fehlen")).toBeTruthy();
  });

  it("US-QS-24 the layer of a species with nothing unknown shows no fold line", async () => {
    fakeServer(() =>
      response(200, {
        rows: [
          row({
            zone,
            wateringHint: "alle 10 Tage",
            substrate: "Humus",
            pruning: "selten",
          }),
        ],
      }),
    );
    view(<DifficultyPage api="http://api" token={token} />, "/?sheet=compare-sp1");
    await valuesOf("Bogenhanf");
    expect(screen.queryByText(/fehlen|fehlt/)).toBeNull();
  });
});

describe("US-QS-22 the comparison fits one screen", () => {
  const many = (n: number) =>
    Array.from({ length: n }, (_, i) => row({ speciesId: `s${i}`, speciesName: `Art ${i + 1}` }));

  it("US-QS-22 · US-QS-32 the species are one scrolling list on a phone: every entry is in it and no page is turned", async () => {
    setViewportWidth(360);
    fakeServer(() => response(200, { rows: many(6) }));
    view(<DifficultyPage api="http://api" token={token} />);
    const list = await screen.findByRole("list", { name: "Artenvergleich" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(6);
    expect(screen.queryByText(/^Seite \d+ von \d+$/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Weiter" })).toBeNull();
    expect(await screen.findByText("Art 5")).toBeTruthy();
  });

  it("US-QS-15 · F12 the layer of a species keeps its values while it slides out, then removes them", async () => {
    holdSheetExit();
    setViewportWidth(360);
    fakeServer(() => response(200, { rows: [row()] }));
    view(<DifficultyPage api="http://api" token={token} />, "/?sheet=compare-sp1");
    await screen.findByRole("dialog", { name: "Bogenhanf" });
    await userEvent.keyboard("{Escape}");
    expect(document.querySelector("[data-vaul-drawer]")?.textContent).toContain("Zone 2");
    endSheetExit();
    await waitFor(() => expect(document.querySelector("[data-vaul-drawer]")).toBeNull());
  });

  it("US-QS-22 there is no table and no sideways scroll: the values of a species are in its layer", async () => {
    fakeServer(() => response(200, { rows: [row()] }));
    view(<DifficultyPage api="http://api" token={token} />);
    await screen.findByRole("list", { name: "Artenvergleich" });
    expect(screen.queryByRole("table")).toBeNull();
    await userEvent.click(
      screen.getByRole("button", { name: /^Vergleichswerte: Bogenhanf Dracaena trifasciata/ }),
    );
    expect(await screen.findByRole("dialog", { name: "Bogenhanf" })).toBeTruthy();
  });
});

describe("US-QS-14 · US-BES-05 the comparison hosted by the Sammlung", () => {
  it("US-QS-14 · US-BES-05 with a host it has no main heading, names its section and reports the count line", async () => {
    fakeServer(() => response(200, { rows: [row(), row({ speciesId: "sp2", difficulty: 3 })] }));
    const onCaption = vi.fn();
    const shown = view(<DifficultyPage api="http://api" token={token} host={{ onCaption }} />);
    await screen.findByRole("list", { name: "Artenvergleich" });
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
    expect(screen.getByRole("heading", { level: 2, name: "Artenvergleich" })).toBeTruthy();
    expect(onCaption).toHaveBeenLastCalledWith("2 Arten im Vergleich");
    shown.unmount();
    expect(onCaption).toHaveBeenLastCalledWith(null);
  });
});

describe("US-QS-32 the comparison names a species the SG-TYPE-08 way (F-0121)", () => {
  it("US-QS-32 the entry leads with the German name, upright; the botanical name is italic on the meta line before the values", async () => {
    fakeServer(() => response(200, { rows: [row()] }));
    view(<DifficultyPage api="http://api" token={token} />);
    const entry = await screen.findByRole("button", {
      name: /^Vergleichswerte: Bogenhanf Dracaena trifasciata/,
    });
    const german = within(entry).getByText("Bogenhanf");
    expect(german.closest("i")).toBeNull();
    const latin = within(entry).getByText("Dracaena trifasciata");
    expect(latin.tagName).toBe("I");
    // The meta line is split in parts (US-QS-15): the italic name is the first one.
    expect(plain(latin.closest("[data-meta-part]")?.parentElement?.textContent)).toBe(
      "Dracaena trifasciata · Schwierigkeit: leicht · Zone 2",
    );
  });

  it("US-QS-15 SG-TYPE-05 at 360 px the botanical name and each value of an entry are one part, so 'Zone 2' never breaks inside (issue 2640)", async () => {
    fakeServer(() => response(200, { rows: [row()] }));
    view(<DifficultyPage api="http://api" token={token} />);
    const entry = await screen.findByRole("button", {
      name: /^Vergleichswerte: Bogenhanf Dracaena trifasciata/,
    });
    const parts = Array.from(entry.querySelectorAll<HTMLElement>("[data-meta-part]"));
    expect(parts.map((p) => plain(p.textContent))).toEqual([
      "Dracaena trifasciata ·",
      "Schwierigkeit: leicht ·",
      "Zone 2",
    ]);
    for (const part of parts)
      expect(part.className.split(" ")).toEqual(
        expect.arrayContaining(["inline-block", "max-w-full", "align-top"]),
      );
    // The botanical name stays an italic element inside its part, and the label of the button is unchanged.
    expect(parts[0]?.querySelector("i")?.textContent).toBe("Dracaena trifasciata");
    expect(entry.getAttribute("aria-label")).toBe(
      "Vergleichswerte: Bogenhanf Dracaena trifasciata · Schwierigkeit: leicht · Zone 2",
    );
  });

  it("US-QS-32 without a German name the botanical name is the one italic title, not repeated", async () => {
    fakeServer(() =>
      response(200, {
        rows: [row({ speciesName: "Dracaena trifasciata" })],
      }),
    );
    view(<DifficultyPage api="http://api" token={token} />);
    const entry = await screen.findByRole("button", {
      name: /^Vergleichswerte: Dracaena trifasciata/,
    });
    expect(within(entry).getAllByText("Dracaena trifasciata")).toHaveLength(1);
    expect(within(entry).getByText("Dracaena trifasciata").tagName).toBe("I");
  });
});
