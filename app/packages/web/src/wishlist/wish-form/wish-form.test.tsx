// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ZoneStock } from "@pflanzendex/core";
import type { WishInput } from "../wishlist-api";
import { startZoneOf } from "./start-zone/start-zone";
import { WishForm } from "./wish-form";

// US-QS-32 (issues 1947, 1964, F-0171): the species and the target zone are the short part of the form; everything else is
// behind "Mehr Angaben", each field marked "(optional)" (SG-FORM-01, SG-FORM-04).
const ZONE_KEY = "pflanzendex.wish.zone";
const ZONES: ZoneStock[] = [
  { zoneId: "z2", name: "Zone 2", count: 3 },
  { zoneId: "z3", name: "Zone 3", count: 0 },
  { zoneId: "z4", name: "Zone 4", count: 1 },
];
const HIT = { id: "sp1", latinName: "Ficus lyrata", germanName: "Geigenfeige" };

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function searchServer(species: unknown[]) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify({ species, more: false }), { status: 200 })),
  );
}

function renderForm(over: Partial<Parameters<typeof WishForm>[0]> = {}) {
  const onSend = vi.fn<(input: WishInput) => Promise<boolean>>(async () => true);
  render(
    <WishForm
      access={{ api: "http://localhost", token: async () => "tok" }}
      zones={ZONES}
      running={false}
      message={null}
      error={null}
      onSend={onSend}
      {...over}
    />,
  );
  return { onSend };
}

const zoneSelect = () => screen.getByLabelText("Ziel-Lichtzone (optional)") as HTMLSelectElement;
const save = () => userEvent.click(screen.getByRole("button", { name: "Wunsch sichern" }));
const pickHit = async () => {
  searchServer([HIT]);
  await userEvent.type(screen.getByLabelText("Art suchen"), "Ficus");
  await userEvent.click(await screen.findByRole("button", { name: /Ficus lyrata/ }));
};

describe("US-QS-32 · SG-FORM-04 the short part of the wish form is the species and the zone", () => {
  it("US-QS-32 · F-0171 'Art suchen' and 'Ziel-Lichtzone' are in the visible part; no free name field shows while no species is picked", () => {
    renderForm();
    expect(screen.getByLabelText("Art suchen").closest("details")).toBeNull();
    expect(zoneSelect().closest("details")).toBeNull();
    expect(screen.queryByLabelText(/^Name/)).toBeNull();
    expect(screen.queryByLabelText("Eigener Name")).toBeNull();
    expect(screen.getByText("Mehr Angaben").closest("details")?.open).toBe(false);
  });

  it("US-QS-32 · SG-FORM-01 the zone and every field behind Mehr Angaben say '(optional)'", () => {
    renderForm();
    const details = screen.getByText("Mehr Angaben").closest("details");
    expect(details).not.toBeNull();
    for (const label of [
      "Deutscher Name (optional)",
      "Schwierigkeit (optional)",
      "Begründung (optional)",
      "Bild-Adresse (optional)",
      "Bildquelle (optional)",
    ])
      expect(details?.contains(screen.getByLabelText(label))).toBe(true);
    expect(zoneSelect()).toBeTruthy();
  });

  it("US-QS-32 · F-0171 the picture address says that the picture opens only on a tap; the pair rule is no standing text", () => {
    renderForm();
    expect(screen.getByText("Das Bild wird erst auf dein Tippen geöffnet.")).toBeTruthy();
    expect(screen.queryByText(/gehört/)).toBeNull();
    expect(screen.queryByText(/zusammen/)).toBeNull();
  });

  it("US-QS-32 · F-0171 the pair rule shows only as error text, at the field that is missing", async () => {
    renderForm();
    await pickHit();
    await userEvent.type(
      screen.getByLabelText("Bild-Adresse (optional)"),
      "https://example.com/a.jpg",
    );
    await save();
    expect(await screen.findByText(/Gib die Quelle an/)).toBeTruthy();
  });
});

describe("US-QS-32 · F-0171 the zone menu lists the zones and 'unbekannt'", () => {
  it("US-QS-32 the options are 'unbekannt' and each zone with its plants", () => {
    renderForm();
    const labels = Array.from(zoneSelect().options).map((o) => o.textContent);
    expect(labels).toEqual([
      "unbekannt",
      "Zone 2 — 3 Pflanzen",
      "Zone 3 — 0 Pflanzen",
      "Zone 4 — 1 Pflanze",
    ]);
  });

  it("US-QS-32 · F-0171 the first wish starts with the emptiest zone", () => {
    renderForm();
    expect(zoneSelect().value).toBe("z3");
  });

  it("US-QS-32 · F-0171 a later wish starts with the zone of the last one", () => {
    localStorage.setItem(ZONE_KEY, "z4");
    renderForm();
    expect(zoneSelect().value).toBe("z4");
  });

  it("US-QS-32 · F-0171 'unbekannt' of the last wish stays: no zone is forced on the keeper", () => {
    localStorage.setItem(ZONE_KEY, "");
    renderForm();
    expect(zoneSelect().value).toBe("");
  });

  it("US-QS-32 · F-0171 the zone of a shortage, passed to the form, beats the last one", () => {
    localStorage.setItem(ZONE_KEY, "z4");
    renderForm({ startZoneId: "z2" });
    expect(zoneSelect().value).toBe("z2");
  });

  it("US-QS-32 · P-08 a zone that is gone is never preselected: the emptiest one takes over", () => {
    localStorage.setItem(ZONE_KEY, "gone");
    renderForm({ startZoneId: "also-gone" });
    expect(zoneSelect().value).toBe("z3");
  });

  it("US-QS-32 without zones the menu has only 'unbekannt'", () => {
    renderForm({ zones: [] });
    expect(Array.from(zoneSelect().options).map((o) => o.textContent)).toEqual(["unbekannt"]);
    expect(zoneSelect().value).toBe("");
  });

  it("US-QS-32 · F-0171 startZoneOf: first of equals in the order of the zones", () => {
    expect(
      startZoneOf([
        { zoneId: "a", name: "Zone 2", count: 1 },
        { zoneId: "b", name: "Zone 3", count: 1 },
      ]),
    ).toBe("a");
    expect(startZoneOf([], "x")).toBe("");
  });

  it("US-QS-32 · F-0171 a sent wish keeps its zone for the next form, and the form starts empty with that zone again", async () => {
    const { onSend } = renderForm();
    await pickHit();
    await userEvent.selectOptions(zoneSelect(), "z4");
    await save();
    await waitFor(() => expect(onSend).toHaveBeenCalledTimes(1));
    expect(onSend).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Ficus lyrata", german: "Geigenfeige", targetZoneId: "z4" }),
      expect.anything(),
    );
    await waitFor(() => expect(localStorage.getItem(ZONE_KEY)).toBe("z4"));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Art ändern" })).toBeNull());
    expect(screen.getByLabelText("Art suchen")).toBeTruthy();
    expect(zoneSelect().value).toBe("z4");
  });

  it("US-QS-32 · P-08 a wish sent with 'unbekannt' sends no zone and the next form starts with 'unbekannt'", async () => {
    const { onSend } = renderForm();
    await pickHit();
    await userEvent.selectOptions(zoneSelect(), "");
    await save();
    await waitFor(() => expect(onSend).toHaveBeenCalledTimes(1));
    expect(onSend.mock.calls[0]?.[0]).not.toHaveProperty("targetZoneId");
    await waitFor(() => expect(localStorage.getItem(ZONE_KEY)).toBe(""));
  });
});

describe("US-QS-32 · SG-FORM-03 an empty send is said at 'Art suchen'", () => {
  it("US-QS-32 the error stands at 'Art suchen' with the focus there, Mehr Angaben stays closed and nothing is sent", async () => {
    const { onSend } = renderForm();
    await save();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("Wähle eine Art oder gib einen eigenen Namen ein.");
    const search = screen.getByLabelText("Art suchen");
    expect(search.getAttribute("aria-describedby")).toBe(alert.id);
    await waitFor(() => expect(document.activeElement).toBe(search));
    expect(screen.getByText("Mehr Angaben").closest("details")?.open).toBe(false);
    expect(onSend).not.toHaveBeenCalled();
  });

  it("US-QS-32 a second empty send moves the focus back to the search field", async () => {
    renderForm();
    await save();
    const search = screen.getByLabelText("Art suchen");
    await waitFor(() => expect(document.activeElement).toBe(search));
    (document.activeElement as HTMLElement).blur();
    await save();
    await waitFor(() => expect(document.activeElement).toBe(search));
  });

  it("US-QS-32 the error goes away when a species is picked", async () => {
    renderForm();
    await save();
    await screen.findByRole("alert");
    await pickHit();
    expect(screen.queryByText("Wähle eine Art oder gib einen eigenen Namen ein.")).toBeNull();
  });
});

describe("US-QS-32 · F-0171 the picked species is the value of its field", () => {
  it("US-QS-32 · Q-76 a pick shows 'Geigenfeige' over 'Ficus lyrata' with 'Art ändern' and the search field is gone", async () => {
    renderForm();
    await pickHit();
    expect(screen.getByText("Geigenfeige").nextElementSibling?.textContent).toBe("Ficus lyrata");
    expect(screen.getByRole("button", { name: "Art ändern" })).toBeTruthy();
    expect(screen.queryByLabelText("Art suchen")).toBeNull();
    expect(screen.queryByLabelText(/Name/)?.closest("details")).not.toBeNull();
  });

  it("US-QS-32 'Art ändern' drops the pick, brings the search back with the focus and empties the names", async () => {
    const { onSend } = renderForm();
    await pickHit();
    await userEvent.click(screen.getByRole("button", { name: "Art ändern" }));
    const search = await screen.findByLabelText("Art suchen");
    await waitFor(() => expect(document.activeElement).toBe(search));
    await save();
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(onSend).not.toHaveBeenCalled();
  });

  it("US-QS-32 the German name of the pick is not asked twice: the German field stays closed after a pick", async () => {
    renderForm();
    await pickHit();
    expect(screen.getByText("Mehr Angaben").closest("details")?.open).toBe(false);
  });

  it("US-QS-32 · SG-FORM-03 a server refusal of the name stands at the pick, not in a second place", async () => {
    const { rerender } = (() => {
      const onSend = vi.fn<(input: WishInput) => Promise<boolean>>(async () => true);
      const view = render(
        <WishForm
          access={{ api: "http://localhost", token: async () => "tok" }}
          zones={ZONES}
          running={false}
          message={null}
          error={null}
          onSend={onSend}
        />,
      );
      return view;
    })();
    await pickHit();
    rerender(
      <WishForm
        access={{ api: "http://localhost", token: async () => "tok" }}
        zones={ZONES}
        running={false}
        message={null}
        error={{ code: "wish.name_taken", text: "raw" }}
        onSend={vi.fn(async () => true)}
      />,
    );
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/Einen Wunsch mit diesem Namen gibt es schon/);
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(
      screen.getByRole("button", { name: "Art ändern" }).getAttribute("aria-describedby"),
    ).toBe(alert.id);
  });
});

describe("US-QS-32 · issue 1964 the own name of a search without a hit", () => {
  it("US-QS-32 · issue 1964 'Als eigenen Wunsch übernehmen' puts the searched text into 'Eigener Name' and focuses it", async () => {
    searchServer([]);
    renderForm();
    await userEvent.type(screen.getByLabelText("Art suchen"), "Zzz Pflanze");
    await userEvent.click(
      await screen.findByRole("button", { name: "Als eigenen Wunsch übernehmen" }),
    );
    const name = screen.getByLabelText("Eigener Name") as HTMLInputElement;
    expect(name.value).toBe("Zzz Pflanze");
    expect(name.closest("details")).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(name));
    expect(screen.queryByLabelText("Art suchen")).toBeNull();
  });

  it("US-QS-32 an own name is sent as the name, with no German name from a species", async () => {
    searchServer([]);
    const { onSend } = renderForm();
    await userEvent.type(screen.getByLabelText("Art suchen"), "Zzz Pflanze");
    await userEvent.click(
      await screen.findByRole("button", { name: "Als eigenen Wunsch übernehmen" }),
    );
    await save();
    await waitFor(() => expect(onSend).toHaveBeenCalledTimes(1));
    expect(onSend.mock.calls[0]?.[0]).toEqual(expect.objectContaining({ name: "Zzz Pflanze" }));
    expect(onSend.mock.calls[0]?.[0]).not.toHaveProperty("german");
  });

  it("US-QS-32 an own name that is emptied is refused at its own field, with the text of the rule", async () => {
    searchServer([]);
    const { onSend } = renderForm();
    await userEvent.type(screen.getByLabelText("Art suchen"), "Zzz");
    await userEvent.click(
      await screen.findByRole("button", { name: "Als eigenen Wunsch übernehmen" }),
    );
    await userEvent.clear(screen.getByLabelText("Eigener Name"));
    await save();
    expect(await screen.findByText("Gib einen Namen ein.")).toBeTruthy();
    expect(onSend).not.toHaveBeenCalled();
  });

  it("US-QS-32 'Art ändern' at the own name goes back to the search", async () => {
    searchServer([]);
    renderForm();
    await userEvent.type(screen.getByLabelText("Art suchen"), "Zzz");
    await userEvent.click(
      await screen.findByRole("button", { name: "Als eigenen Wunsch übernehmen" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Art ändern" }));
    expect(await screen.findByLabelText("Art suchen")).toBeTruthy();
    expect(screen.queryByLabelText("Eigener Name")).toBeNull();
  });
});

describe("US-QS-32 the form says what it saves", () => {
  it("US-QS-32 the saving state shows while a write runs", () => {
    renderForm({ running: true });
    const bar = screen.getByRole("button", { name: /Sichert/ });
    expect(
      (bar as HTMLButtonElement).disabled || bar.getAttribute("aria-disabled") === "true",
    ).toBe(true);
    expect(within(document.body).queryByRole("button", { name: "Wunsch sichern" })).toBeNull();
  });
});
