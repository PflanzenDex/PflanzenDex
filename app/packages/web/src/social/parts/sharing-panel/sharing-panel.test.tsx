// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { filledIn, hasOwnBorder, isFilled, isPlain } from "@/shared/ui/button.roles";
import type { PlantFacts } from "../../api/plant-photos-api";
import table from "../../social.de.json";
import { plantsLine } from "../shared-fields/shared-fields";
import { SharingPanel, hasSwitches, sharingChoice } from "./sharing-panel";

afterEach(cleanup);

describe("US-QS-32 sharing panel copy", () => {
  it("US-QS-32 with no plant it says so in one line and offers Pflanze anlegen", () => {
    render(
      <SharingPanel
        specimens={[]}
        shared={[]}
        busy={false}
        onSet={vi.fn()}
        onSetPhotos={vi.fn()}
        onSetAll={vi.fn()}
      />,
    );
    expect(screen.getByText("Noch keine Pflanze zum Teilen.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Pflanze anlegen" }).getAttribute("href")).toBe(
      "/collection?view=plants&sheet=new-plant",
    );
  });
});

describe("US-SOZ-04 PV-6 whether the panel has a switch to lead to", () => {
  it("US-SOZ-04 PV-6 an active plant or cutting has a switch; none, or only archived ones, has not", () => {
    const row = (status: "plant" | "cutting" | "archived") => ({
      id: status,
      speciesId: "s",
      name: status,
      status,
    });
    expect(hasSwitches([row("plant")])).toBe(true);
    expect(hasSwitches([row("archived"), row("cutting")])).toBe(true);
    expect(hasSwitches([row("archived")])).toBe(false);
    expect(hasSwitches([])).toBe(false);
  });
});

describe("US-QS-32 · US-SOZ-04 one list of shared fields, true to the whitelist (F-0256, F-0249)", () => {
  it("US-SOZ-04 · US-QS-32 the alert of 'Alle teilen' tells the same list as the help, the plants line", async () => {
    const specimens = [{ id: "a", speciesId: "s", name: "Aloe – A", status: "plant" as const }];
    render(
      <MemoryRouter>
        <SharingPanel
          specimens={specimens}
          shared={[]}
          busy={false}
          onSet={vi.fn()}
          onSetPhotos={vi.fn()}
          onSetAll={vi.fn()}
        />
      </MemoryRouter>,
    );
    await userEvent.click(screen.getByRole("button", { name: /Alle teilen/ }));
    const alert = screen.getByRole("dialog", { name: /^1\s+Pflanze mit Freunden teilen\?$/ });
    expect(within(alert).getByText(plantsLine())).toBeTruthy();
  });

  it("US-SOZ-04 the row Was Freunde sehen shows the count in every state, never Alles privat", () => {
    const specimens = [
      { id: "a", speciesId: "s", name: "Aloe – A", status: "plant" as const },
      { id: "b", speciesId: "s", name: "Aloe – B", status: "plant" as const },
    ];
    expect(sharingChoice(specimens, [])).toBe("0 von 2 Pflanzen geteilt");
  });
});

describe("US-QS-32 · SG-BTN-01 the bulk actions of the sharing page are plain, its alert has one filled button", () => {
  const specimens = [
    { id: "a", speciesId: "s", name: "Aloe – A", status: "plant" as const },
    { id: "b", speciesId: "s", name: "Aloe – B", status: "plant" as const },
  ];
  const show = (onSetAll = vi.fn()) => {
    render(
      <MemoryRouter>
        <SharingPanel
          specimens={specimens}
          shared={[{ specimenId: "a", photos: false }]}
          busy={false}
          onSet={vi.fn()}
          onSetPhotos={vi.fn()}
          onSetAll={onSetAll}
        />
      </MemoryRouter>,
    );
    return onSetAll;
  };

  it("US-QS-32 · SG-BTN-01 'Alle teilen' and 'Alle zurückziehen' are plain buttons without a border", () => {
    show();
    for (const name of ["Alle teilen", "Alle zurückziehen"]) {
      const b = screen.getByRole("button", { name });
      expect(isPlain(b), name).toBe(true);
      expect(hasOwnBorder(b), name).toBe(false);
    }
    expect(filledIn(document.body)).toHaveLength(0);
  });

  it("US-QS-32 · SG-BTN-02 the alert holds one filled verb button, '2 Pflanzen teilen', and a tinted 'Abbrechen' that has the focus", async () => {
    show();
    await userEvent.click(screen.getByRole("button", { name: "Alle teilen" }));
    const verb = screen.getByRole("button", { name: /^2\s+Pflanzen teilen$/ });
    expect(isFilled(verb)).toBe(true);
    const cancel = screen.getByRole("button", { name: "Abbrechen" });
    expect(isPlain(cancel)).toBe(false);
    expect(filledIn(document.body)).toHaveLength(1);
    await waitFor(() => expect(document.activeElement).toBe(cancel));
  });

  it("US-QS-32 · SG-SHEET-05 no button reads Ja, and 'Abbrechen' leaves the sharing as it is", async () => {
    const onSetAll = show();
    await userEvent.click(screen.getByRole("button", { name: "Alle teilen" }));
    expect(screen.queryByRole("button", { name: /^Ja/ })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Abbrechen" }));
    expect(onSetAll).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("US-QS-32 · F-0259 the verb button shares at once and 'Alle zurückziehen' asks nothing", async () => {
    const onSetAll = show();
    await userEvent.click(screen.getByRole("button", { name: "Alle zurückziehen" }));
    expect(onSetAll).toHaveBeenCalledExactlyOnceWith(false);
    expect(screen.queryByRole("dialog")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Alle teilen" }));
    await userEvent.click(screen.getByRole("button", { name: /^2\s+Pflanzen teilen$/ }));
    expect(onSetAll).toHaveBeenLastCalledWith(true);
  });

  it("US-QS-32 · P-09 an action that would change nothing is not offered: no 'Alle zurückziehen' while nothing is shared, no 'Alle teilen' once all are", () => {
    const { unmount } = render(
      <MemoryRouter>
        <SharingPanel
          specimens={specimens}
          shared={[]}
          busy={false}
          onSet={vi.fn()}
          onSetPhotos={vi.fn()}
          onSetAll={vi.fn()}
        />
      </MemoryRouter>,
    );
    expect(screen.queryByRole("button", { name: "Alle zurückziehen" })).toBeNull();
    unmount();
    render(
      <MemoryRouter>
        <SharingPanel
          specimens={specimens}
          shared={specimens.map((r) => ({ specimenId: r.id, photos: false }))}
          busy={false}
          onSet={vi.fn()}
          onSetPhotos={vi.fn()}
          onSetAll={vi.fn()}
        />
      </MemoryRouter>,
    );
    expect(screen.queryByRole("button", { name: "Alle teilen" })).toBeNull();
  });
});

describe("US-QS-32 · Q-147 the rows of the plants: own name, species and place, count in the heading (F-0261, F-0310)", () => {
  const specimens = [
    { id: "a", speciesId: "s", name: "Aloe – A", status: "plant" as const },
    { id: "b", speciesId: "t", name: "Farn", status: "plant" as const },
  ];
  const photos = {
    access: { api: "http://api", token: async () => "tok" },
    byPlant: {},
    facts: {
      a: { speciesName: "Aloe vera", location: "Fensterbank" },
      b: { speciesName: null, location: null },
    } as Record<string, PlantFacts>,
  };
  const show = (paused = false, facts: Record<string, PlantFacts> = {}) =>
    render(
      <MemoryRouter>
        <SharingPanel
          specimens={specimens}
          shared={[{ specimenId: "a", photos: false }]}
          busy={false}
          paused={paused}
          photos={{ ...photos, facts: { ...photos.facts, ...facts } }}
          onSet={vi.fn()}
          onSetPhotos={vi.fn()}
          onSetAll={vi.fn()}
        />
      </MemoryRouter>,
    );

  it("US-QS-32 · F-0261 the section 'Pflanzen' counts the shared plants as '1 von 2'", () => {
    show();
    const heading = screen.getByRole("heading", { name: /Pflanzen/ });
    expect(heading.textContent).toContain("1 von 2");
  });

  it("US-QS-32 · F-0310 a row shows the plant's own name, then its species and place, and its switch is named '<Name> mit Freunden teilen'", () => {
    show();
    const share = screen.getByRole("switch", { name: "Aloe – A mit Freunden teilen" });
    expect(share.getAttribute("aria-checked")).toBe("true");
    const meta = screen.getByText("Aloe vera · Fensterbank");
    expect(share.getAttribute("aria-describedby")).toContain(meta.id);
    // What is not known reads "unbekannt", never a guess (P-08).
    expect(screen.getByText(/Standort unbekannt/).textContent).toMatch(/unbekannt/);
  });

  it("US-QS-32 · SG-TYPE-06 a species without a German name stands in italics, in the name and on the second line", () => {
    const farn = { speciesName: "Farn", speciesLatinName: "Farn", location: "Bad" };
    show(false, { b: farn });
    expect(screen.getAllByText("Farn").map((e) => e.tagName)).toEqual(["I", "I"]);
  });

  it("US-QS-32 · F-0373 while Alles privat is on the thumbnails are dimmed and every switch still works", () => {
    const { container } = show(true);
    expect(container.querySelectorAll(".opacity-50").length).toBeGreaterThan(0);
    expect(
      screen
        .getByRole("switch", { name: "Farn mit Freunden teilen" })
        .getAttribute("aria-disabled"),
    ).toBeNull();
  });
});

describe("US-SOZ-14 the photo switch of a plant in the sharing panel", () => {
  const specimens = [
    { id: "a", speciesId: "s", name: "Aloe – A", status: "plant" as const },
    { id: "b", speciesId: "s", name: "Aloe – B", status: "plant" as const },
  ];
  const photoName = (name: string) => `Foto von ${name} teilen`;
  const show = (
    shared: { specimenId: string; photos: boolean }[],
    callbacks: { onSet?: () => void; onSetPhotos?: () => void; busy?: boolean } = {},
  ) => {
    const onSet = callbacks.onSet ?? vi.fn();
    const onSetPhotos = callbacks.onSetPhotos ?? vi.fn();
    render(
      <MemoryRouter>
        <SharingPanel
          specimens={specimens}
          shared={shared}
          busy={callbacks.busy ?? false}
          onSet={onSet}
          onSetPhotos={onSetPhotos}
          onSetAll={vi.fn()}
        />
      </MemoryRouter>,
    );
    return { onSet, onSetPhotos };
  };

  it("US-SOZ-14 SP-3 a plant that is not shared shows its photo switch inactive, with one short line that names the reason", async () => {
    const { onSetPhotos } = show([{ specimenId: "b", photos: false }]);
    const photo = screen.getByRole("switch", { name: photoName("Aloe – A") });
    expect(photo.getAttribute("aria-checked")).toBe("false");
    expect(photo.getAttribute("aria-disabled")).toBe("true");
    const reason = screen.getByText(table["sharing.photoNeedsShare"]);
    expect(reason.id).not.toBe("");
    expect(photo.getAttribute("aria-describedby")).toContain(reason.id);
    // Only the plant that is not shared says it: the shared one has no reason line (one short line, SG-COPY-05).
    expect(screen.getAllByText(table["sharing.photoNeedsShare"])).toHaveLength(1);
    await userEvent.click(photo);
    photo.focus();
    await userEvent.keyboard(" ");
    expect(onSetPhotos).not.toHaveBeenCalled();
  });

  it("US-SOZ-14 SP-3 the inactive switch is not a dead end for the keyboard: it keeps the focus, so the reason is read with it", async () => {
    show([]);
    const share = screen.getByRole("switch", { name: "Aloe – A mit Freunden teilen" });
    share.focus();
    await userEvent.tab();
    const photo = screen.getByRole("switch", { name: photoName("Aloe – A") });
    expect(document.activeElement).toBe(photo);
    expect(photo.hasAttribute("disabled")).toBe(false);
  });

  it("US-SOZ-14 SP-2 a shared plant has an active photo switch that shows the stored choice, one plant at a time", () => {
    show([
      { specimenId: "a", photos: true },
      { specimenId: "b", photos: false },
    ]);
    const a = screen.getByRole("switch", { name: photoName("Aloe – A") });
    const b = screen.getByRole("switch", { name: photoName("Aloe – B") });
    expect(a.getAttribute("aria-checked")).toBe("true");
    expect(b.getAttribute("aria-checked")).toBe("false");
    expect(a.getAttribute("aria-disabled")).toBeNull();
    expect(b.getAttribute("aria-disabled")).toBeNull();
    expect(screen.queryByText(table["sharing.photoNeedsShare"])).toBeNull();
  });

  it("US-SOZ-14 SP-2 turning the photo switch asks for that plant's photo choice and leaves its share alone", async () => {
    const { onSet, onSetPhotos } = show([{ specimenId: "a", photos: false }]);
    await userEvent.click(screen.getByRole("switch", { name: photoName("Aloe – A") }));
    expect(onSetPhotos).toHaveBeenCalledExactlyOnceWith("a", true);
    expect(onSet).not.toHaveBeenCalled();
  });

  it("US-SOZ-14 SP-2 the keyboard path: Tab from the share switch reaches the photo switch and Space turns it, with the focus kept", async () => {
    const { onSetPhotos } = show([{ specimenId: "a", photos: true }]);
    screen.getByRole("switch", { name: "Aloe – A mit Freunden teilen" }).focus();
    await userEvent.tab();
    const photo = screen.getByRole("switch", { name: photoName("Aloe – A") });
    expect(document.activeElement).toBe(photo);
    await userEvent.keyboard(" ");
    expect(onSetPhotos).toHaveBeenCalledExactlyOnceWith("a", false);
    expect(document.activeElement).toBe(photo);
  });

  it("US-SOZ-14 SP-2 while a save runs, a press on the photo switch is dropped like on the share switch", async () => {
    const { onSetPhotos } = show([{ specimenId: "a", photos: false }], { busy: true });
    await userEvent.click(screen.getByRole("switch", { name: photoName("Aloe – A") }));
    expect(onSetPhotos).not.toHaveBeenCalled();
  });

  it("US-SOZ-14 SP-3 the photo switch of a plant is named with the plant, so two plants never share a name", () => {
    show([]);
    const names = screen.getAllByRole("switch").map((el) => el.getAttribute("aria-labelledby"));
    expect(new Set(names).size).toBe(4);
    expect(screen.getByRole("switch", { name: photoName("Aloe – A") })).toBeTruthy();
    expect(screen.getByRole("switch", { name: photoName("Aloe – B") })).toBeTruthy();
  });
});
