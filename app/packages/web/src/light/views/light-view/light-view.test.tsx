// @vitest-environment jsdom
import { renderToString as render } from "react-dom/server";
import { cleanup, render as plainRender, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { OctagonAlert } from "lucide-react";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LayerHost } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { swipeSideways } from "@/shared/patterns/elements/side-swipe/side-swipe.test-helpers";
import { plain } from "@/shared/testing/plain-text";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { LightView, type LightActions } from "./light-view";
import { DerivationForm } from "../../zones/derivation-view/derivation-view";
import { LocationForm } from "../../zones/locations-view/locations-view";
import { ZoneForm } from "../../zones/zones-view/zones-view";
import type { LightData } from "../../shared/light-api/light-api";
import { ErrorMessage } from "../../shared/ui/message/message";
import { derivationText } from "../../shared/texts";
import { expectInactiveOffline, goOffline, goOnline } from "@/shared/testing/network-state";
import { installResizeObserver } from "@/shared/testing/resize-observer-mock";

installResizeObserver();

// React separates adjacent text parts with comments in server rendering; for text checks we remove them.
const renderToString = (e: Parameters<typeof render>[0]) => render(e).replaceAll("<!-- -->", "");
const nothing = async () => null;
const actions: LightActions = {
  zoneCreate: nothing,
  zoneUpdate: nothing,
  zoneDelete: nothing,
  zoneRestore: nothing,
  defaults: nothing,
  locationCreate: nothing,
  locationUpdate: nothing,
  locationDelete: nothing,
  locationRestore: nothing,
  locationUsers: async () => ({ ok: true, value: [] }),
  zoneUsers: async () => ({ ok: true, value: [] }),
  zoneDerive: async () => ({ ok: true, value: { kind: "unknown", reason: "no_need" } }),
};
const zone = {
  id: "z1",
  name: "Zone 2",
  luxCeiling: 15000,
  ppfd: 300,
  sortOrder: 2,
  daylight: false,
};
const empty: LightData = { zones: [], locations: [] };
/** The page in the DOM: the layers are portals, which server rendering does not support. */
const html = (data: LightData) => {
  const { container } = plainRender(
    <MemoryRouter>
      <LightView data={data} actions={actions} />
    </MemoryRouter>,
  );
  // Non-breaking spaces come out as entities; the text checks compare the characters.
  const markup = container.innerHTML.replaceAll("&nbsp;", "\u00a0");
  cleanup();
  return markup;
};

let search = "";
function Address() {
  search = useLocation().search;
  return null;
}

/** The text of the markup: the meta line of a row is split in parts (US-QS-15), so a text check reads it without the tags. */
const textOf = (markup: string) =>
  plain(new DOMParser().parseFromString(markup, "text/html").body.textContent);

describe("US-LIC-05 view locations and light zones", () => {
  it("empty account: says what to do (P-09), and offers the default", () => {
    const h = textOf(html(empty));
    expect(h).toContain(
      "Übernimm die vier Standard-Lichtzonen oder lege eine eigene Lichtzone an.",
    );
    expect(h).toContain("Standard-Lichtzonen übernehmen");
    expect(h).toContain("Lichtzone anlegen");
    expect(h).toContain("ordne ihm eine Lichtzone zu.");
    expect(h).toContain("Standort anlegen");
  });

  it("US-QS-19 shows each zone as a compact row with its lux ceiling", () => {
    const h = html({ ...empty, zones: [zone, { ...zone, id: "z2", name: "Zone 9", ppfd: null }] });
    expect(h).toContain("bis 15.000\u00a0Lux");
    expect(h).toContain("Zone 9");
    expect(h).toContain("Lichtzonen (2)");
  });

  it("shows location with zone name and kind (outdoor/indoor)", () => {
    const h = html({
      ...empty,
      zones: [zone],
      locations: [{ id: "s1", name: "Balkon", lightZoneId: "z1", kind: "outdoor" }],
    });
    expect(h).toContain("Balkon");
    expect(textOf(h)).toContain("Zone 2 · außen");
  });

  it("US-QS-32 a location names its cutting light in brackets; a location without zone reads 'Lichtzone fehlt' first in its meta", () => {
    const cutting = {
      id: "z0",
      name: "Zone 1 · Stecklingslicht",
      luxCeiling: 1500,
      ppfd: 36,
      sortOrder: 1,
      daylight: false,
    };
    const h = html({
      ...empty,
      zones: [cutting],
      locations: [
        { id: "s1", name: "Fensterbank", lightZoneId: "z0", kind: "indoor" },
        { id: "s2", name: "Regal", lightZoneId: null, kind: "indoor" },
      ],
    });
    expect(textOf(h)).toContain("Zone 1 (Stecklingslicht) · innen");
    expect(textOf(h)).not.toContain("Zone 1 · Stecklingslicht · innen");
    expect(textOf(h)).toContain("Lichtzone fehlt · innen");
    expect(textOf(h)).not.toContain("Keine Lichtzone · innen");
  });

  it("US-QS-15 SG-TYPE-05 the zone and the kind of a location are one part each, so the zone name never breaks inside (issue 2640)", () => {
    const h = html({
      ...empty,
      zones: [zone],
      locations: [{ id: "s1", name: "Balkon", lightZoneId: "z1", kind: "outdoor" }],
    });
    const parts = [
      ...h.matchAll(/<span data-meta-part="[^"]*" class="[^"]*">([^<]*)<\/span>/g),
    ].map((m) => plain(m[1]));
    expect(parts).toEqual(expect.arrayContaining(["Zone 2 ·", "außen"]));
  });

  it("US-QS-15 no box around the two lists may shrink below its rows, so nothing collapses under them at 200 % text (issue 2691)", () => {
    const { container } = plainRender(
      <MemoryRouter>
        <LightView data={{ ...empty, zones: [zone] }} actions={actions} />
      </MemoryRouter>,
    );
    const boxes: string[] = [];
    for (const section of container.querySelectorAll("section"))
      for (let box = section.parentElement; box && box !== container; box = box.parentElement)
        boxes.push(...box.className.split(" "));
    cleanup();
    expect(boxes.length).toBeGreaterThan(0);
    expect(boxes).not.toContain("min-h-0");
  });

  it("US-QS-32 · US-BES-08 a location without zone says so in its row and comes first, and there is no 'Hinweise' button (Q-110)", () => {
    const h = html({
      zones: [zone],
      locations: [
        { id: "s1", name: "Balkon", lightZoneId: "z1", kind: "outdoor" },
        { id: "s2", name: "Regal", lightZoneId: null, kind: "indoor" },
        { id: "s3", name: "Bad", lightZoneId: "z1", kind: "indoor" },
        { id: "s4", name: "Flur", lightZoneId: null, kind: "indoor" },
      ],
    });
    expect(textOf(h)).toContain("Lichtzone fehlt · innen");
    expect(textOf(h)).not.toContain("Hinweise");
    // Those without a zone first, every other row in the order it came in.
    const places = ["Regal", "Flur", "Balkon", "Bad"].map((name) => textOf(h).indexOf(name));
    expect(places).toEqual([...places].sort((a, b) => a - b));
    expect(places[0]).toBeGreaterThan(-1);
  });

  it("US-QS-32 · US-LIC-06 'Lichtbedarf und Einstufung' is a row that opens its page, not a layer (SG-NAV-04)", () => {
    const { container } = plainRender(
      <MemoryRouter>
        <LightView data={{ ...empty, zones: [zone] }} actions={actions} />
      </MemoryRouter>,
    );
    const link = container.querySelector("#row-light-reference");
    expect(link?.getAttribute("href")).toBe("/collection/light-reference");
    expect(link?.textContent).toContain("Lichtbedarf und Einstufung");
    expect(link?.getAttribute("aria-haspopup")).toBeNull();
    cleanup();
  });

  it("forms carry visible labels and input aids for numbers", () => {
    const h = renderToString(<ZoneForm onSave={nothing} />);
    expect(h).toContain("Lux-Obergrenze");
    expect(h).toContain('inputMode="numeric"');
    expect(renderToString(<LocationForm zones={[zone]} onSave={nothing} />)).toContain(
      "Keine Lichtzone",
    );
  });
});

describe("US-QS-19 zones and locations are one page with two sections (Q-121, issue 2212)", () => {
  const filled: LightData = {
    zones: [zone],
    locations: [{ id: "s1", name: "Balkon", lightZoneId: "z1", kind: "outdoor" }],
  };
  const page = (data: LightData = filled) =>
    plainRender(
      <MemoryRouter>
        <Address />
        <LayerHost>
          <LightView data={data} actions={actions} />
        </LayerHost>
      </MemoryRouter>,
    );
  const section = (name: string) => screen.getByRole("region", { name });
  const names = (name: string) =>
    within(section(name))
      .getAllByRole("button")
      .map((button) => button.textContent);

  afterEach(() => {
    cleanup();
    setViewportWidth(1024);
  });

  it("US-QS-19 both sections are on the page of a phone, 'Lichtzonen (n)' first, each under its own heading", () => {
    setViewportWidth(360);
    page();
    const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual(["Lichtzonen (1)", "Standorte (1)"]);
    expect(names("Lichtzonen (1)")[0]).toContain("Zone 2");
    expect(names("Standorte (1)")[0]).toContain("Balkon");
  });

  it("US-QS-19 · SG-HEAD-05 each section ends with the plain row that creates its kind; there is no view switch and no '+' button", () => {
    setViewportWidth(360);
    page();
    for (const [name, title, layer] of [
      ["Lichtzonen (1)", "Lichtzone anlegen", "new-zone"],
      ["Standorte (1)", "Standort anlegen", "new-location"],
    ] as const) {
      const rows = within(section(name)).getAllByRole("button");
      const last = rows[rows.length - 1];
      expect(last?.textContent).toBe(title);
      expect(last?.id).toBe(`${layer}-opener`);
      expect(last?.getAttribute("aria-haspopup")).toBe("dialog");
      expect(last?.className).not.toContain("bg-accent");
    }
    expect(screen.queryByRole("group")).toBeNull();
    expect(
      screen.queryByRole("button", {
        name: /^(Neue Lichtzone|Neuer Standort|Lichtzone|Standort)$/,
      }),
    ).toBeNull();
  });

  it.each([
    ["Lichtzone anlegen", "Lichtzone", "new-zone"],
    ["Standort anlegen", "Standort", "new-location"],
  ])(
    "US-QS-19 · US-QS-15 '%s' opens the sheet '%s' from the address and gets the focus back",
    async (row, title, layer) => {
      setViewportWidth(360);
      page();
      await userEvent.click(screen.getByRole("button", { name: row }));
      const dialog = await screen.findByRole("dialog", { name: title });
      expect(search).toBe(`?sheet=${layer}`);
      await userEvent.click(within(dialog).getByRole("button", { name: "Abbrechen" }));
      await waitFor(() => expect(screen.queryByRole("dialog", { name: title })).toBeNull());
      await waitFor(() =>
        expect(document.activeElement).toBe(screen.getByRole("button", { name: row })),
      );
    },
  );

  it.each([
    [767, false],
    [768, true],
  ])(
    "US-QS-19 at %i px the sections stand side by side: %s (one under the other below 768 px)",
    (width, side) => {
      setViewportWidth(width);
      page();
      const box = section("Lichtzonen (1)").parentElement;
      expect(box?.contains(section("Standorte (1)"))).toBe(true);
      expect(box?.className.split(" ").includes("flex-col")).toBe(!side);
    },
  );

  it("US-QS-34 a sideways swipe changes nothing: the page has no sections to switch between", () => {
    setViewportWidth(360);
    page();
    swipeSideways(section("Lichtzonen (1)"));
    expect(search).toBe("");
    expect(section("Standorte (1)")).toBeTruthy();
  });

  it("US-QS-32 · SG-STATE-01 an empty section is one line with at most one tinted step, and its create row stays", () => {
    setViewportWidth(360);
    page(empty);
    expect(names("Lichtzonen (0)")).toEqual([
      "Standard-Lichtzonen übernehmen",
      "Lichtzone anlegen",
    ]);
    expect(names("Standorte (0)")).toEqual(["Standort anlegen"]);
    expect(document.querySelectorAll("button.bg-accent")).toHaveLength(1);
    expect(screen.queryByRole("heading", { level: 3 })).toBeNull();
  });
});

describe("US-LIC-05 error message when deleting a used zone", () => {
  it("names the using locations, specimens and species (P-10)", () => {
    const h = renderToString(
      <ErrorMessage
        error={{
          code: "light_zone.in_use",
          text: "Diese Lichtzone wird noch genutzt und kann nicht gelöscht werden.",
          data: [
            { kind: "location", id: "s1", name: "Regal" },
            { kind: "specimen", id: "e1", name: "Monstera Nr. 1" },
            { kind: "species", id: "a1", name: "Echinopsis" },
            { kind: "care_profile", id: "a2", name: "Bogenhanf" },
          ],
        }}
      />,
    );
    expect(h).toContain('role="alert"');
    expect(h).toContain("Standort: Regal");
    expect(h).toContain("Pflanze: Monstera Nr. 1");
    expect(h).toContain("Art: Echinopsis");
    expect(h).toContain("Pflegeprofil der Art: Bogenhanf"); // US-BES-09: the zone override of a care profile
  });

  it("US-QS-32 · SG-COLOR-04 a refused zone deletion is drawn in the error tone: red border, error mark, no warning token, the users stay listed", () => {
    const h = renderToString(
      <ErrorMessage
        error={{
          code: "light_zone.in_use",
          text: "",
          data: [{ kind: "location", id: "s1", name: "Regal" }],
        }}
      />,
    );
    const mark = renderToString(<OctagonAlert />).match(/<svg[^>]*>(.*)<\/svg>/)?.[1] ?? "";
    expect(mark).not.toBe("");
    expect(h).toContain("border-destructive");
    expect(h).not.toContain("bg-warning");
    expect(h).not.toContain("border-warning-border");
    expect(h).toContain(mark);
    expect(h).toContain("Standort: Regal");
  });

  it("translates complained-about fields into words", () => {
    const h = renderToString(
      <ErrorMessage
        error={{
          code: "input.invalid",
          text: "Die Eingabe ist ungültig.",
          details: [{ field: "luxCeiling", code: "input.invalid" }],
        }}
      />,
    );
    expect(h).toContain("Prüfe: Lux-Obergrenze.");
  });
});

describe("US-LIC-01 view: derive the zone of a species", () => {
  it("offers lux need, default level and the C3 hint and explains why", () => {
    const h = renderToString(<DerivationForm onDerive={actions.zoneDerive} />);
    expect(h).toContain("Lichtbedarf der Art");
    expect(h).toContain("Zone 4");
    expect(h).toContain("Sonnenliebende C3-Pflanze mit weichem Blatt");
  });

  it("US-LIC-01 the C3 checkbox is the design-system box in one row with its label (#261)", () => {
    const h = renderToString(<DerivationForm onDerive={actions.zoneDerive} />);
    // The label row that holds the soft-leaf checkbox and its text, as the Checkbox primitive renders it.
    const row = h.match(
      /<label class="([^"]*)"><input([^>]*)\/><span>Sonnenliebende C3-Pflanze mit weichem Blatt<\/span><\/label>/,
    );
    expect(row).not.toBeNull();
    const [, rowClass = "", input = ""] = row ?? [];
    // Box and text side by side, vertically centred, the row is the 44 px target (DS-15).
    expect(rowClass.split(" ")).toEqual(expect.arrayContaining(["flex", "items-center"]));
    expect(rowClass).not.toContain("flex-col");
    expect(input).toContain('type="checkbox"');
    const boxClass = input.match(/class="([^"]*)"/)?.[1] ?? "";
    // Normal 20 px box that never shrinks; no field sizing (width, height, padding) from text inputs.
    expect(boxClass.split(" ")).toEqual(expect.arrayContaining(["size-5", "shrink-0"]));
    expect(boxClass).not.toMatch(/(^| )(w-full|h-11|min-h-|px-|py-)/);
    expect(boxClass).not.toContain("!");
  });

  it("US-LIC-01 result texts: zone with reason, unknown with next action (P-08, P-09)", () => {
    const z = {
      id: "z2",
      name: "Zone 2",
      luxCeiling: 15000,
      ppfd: 300,
      sortOrder: 2,
      daylight: false,
    };
    expect(derivationText({ kind: "zone", zone: z, level: 2, reason: "soft_leaf" })).toEqual({
      title: "Lichtzone: Zone 2",
      reason: expect.stringContaining("nicht automatisch"),
    });
    const u = derivationText({ kind: "unknown", reason: "no_need" });
    expect(u.title).toBe("Lichtzone: unbekannt");
    expect(u.reason).toContain("Trage ihn im Katalog ein");
  });
});

describe("US-QS-30 the standard light zones are written at once (US-LIC-05)", () => {
  afterEach(() => {
    goOnline();
    vi.restoreAllMocks();
    cleanup();
  });

  it("US-QS-30 · offline 'Standard-Lichtzonen übernehmen' says why and sends nothing", async () => {
    const defaults = vi.fn(async () => null);
    plainRender(
      <MemoryRouter>
        <LightView data={empty} actions={{ ...actions, defaults }} />
      </MemoryRouter>,
    );
    const button = screen.getByRole("button", { name: "Standard-Lichtzonen übernehmen" });
    goOffline();
    expectInactiveOffline(button);
    await userEvent.click(button);
    expect(defaults).not.toHaveBeenCalled();
    goOnline();
    await userEvent.click(button);
    expect(defaults).toHaveBeenCalledTimes(1);
  });
});
