// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import { FeaturesProvider } from "@/shared/data";
import { ViewMenu } from "./view-menu";

afterEach(cleanup);

let seen = { pathname: "", search: "" };
function Probe() {
  const location = useLocation();
  seen = { pathname: location.pathname, search: location.search };
  return null;
}

function setup(entry: string, view: "plants" | "species", potLabels = true, batchActions = true) {
  render(
    <MemoryRouter initialEntries={[entry]}>
      <FeaturesProvider features={{ pot_labels: potLabels, batch_actions: batchActions }}>
        <Probe />
        <ViewMenu view={view} />
      </FeaturesProvider>
    </MemoryRouter>,
  );
  const open = async () => {
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Ansicht" }));
    return { user, menu: screen.getByRole("menu", { name: "Ansicht" }) };
  };
  return { open };
}

describe("US-QS-32 · SG-HEAD-05 the menu Ansicht of the plants", () => {
  it("US-QS-32 the trigger is the word Ansicht and opens a menu; the grouping is a radio group with the current choice checked", async () => {
    const { open } = setup("/collection?view=plants", "plants");
    const trigger = screen.getByRole("button", { name: "Ansicht" });
    expect(trigger.getAttribute("aria-haspopup")).toBe("menu");
    const { menu } = await open();
    expect(
      within(menu).getByRole("menuitemradio", { name: "Alle" }).getAttribute("aria-checked"),
    ).toBe("true");
    expect(
      within(menu)
        .getByRole("menuitemradio", { name: "Nach Pflegephase" })
        .getAttribute("aria-checked"),
    ).toBe("false");
    expect(within(menu).getByRole("menuitemradio", { name: "Nach Standort" })).toBeTruthy();
  });

  it("US-QS-32 the grouping of the address is the one checked", async () => {
    const { open } = setup("/collection?view=plants&group=phase", "plants");
    const { menu } = await open();
    expect(
      within(menu)
        .getByRole("menuitemradio", { name: "Nach Pflegephase" })
        .getAttribute("aria-checked"),
    ).toBe("true");
    expect(
      within(menu).getByRole("menuitemradio", { name: "Alle" }).getAttribute("aria-checked"),
    ).toBe("false");
  });

  it("US-QS-32 choosing a grouping writes it into the address, keeps the mode and closes the menu", async () => {
    const { open } = setup("/collection?view=plants", "plants");
    const { user, menu } = await open();
    await user.click(within(menu).getByRole("menuitemradio", { name: "Nach Standort" }));
    expect(seen.search).toBe("?view=plants&group=location");
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("US-QS-32 after a separator come the secondary lists: the archive, the management, the labels and the log for several plants", async () => {
    const { open } = setup("/collection?view=plants", "plants");
    const { menu } = await open();
    expect(within(menu).getAllByRole("separator")).toHaveLength(1);
    const items = within(menu).getAllByRole("menuitem");
    expect(items.map((i) => i.textContent)).toEqual([
      "Archiv",
      "Standorte und Lichtzonen verwalten",
      "Etiketten drucken",
      "Mehrere eintragen",
    ]);
  });

  it("US-BES-20 Mehrere eintragen leads to the page of the log for several plants", async () => {
    const { open } = setup("/collection?view=plants", "plants");
    const { user, menu } = await open();
    await user.click(within(menu).getByRole("menuitem", { name: "Mehrere eintragen" }));
    expect(seen.pathname).toBe("/collection/batch");
  });

  it("US-BES-20 the menu offers no log for several plants with the keeper switch off (P-12)", async () => {
    const { open } = setup("/collection?view=plants", "plants", true, false);
    const { menu } = await open();
    expect(within(menu).queryByRole("menuitem", { name: "Mehrere eintragen" })).toBeNull();
    expect(within(menu).getByRole("menuitem", { name: "Etiketten drucken" })).toBeTruthy();
  });

  it("US-BES-07 the archive stays in the menu and opens its page (issue 1855)", async () => {
    const { open } = setup("/collection?view=plants&group=location", "plants");
    const { user, menu } = await open();
    await user.click(within(menu).getByRole("menuitem", { name: "Archiv" }));
    expect(seen.pathname).toBe("/collection/archive");
    expect(seen.search).toBe("");
  });

  it("US-BES-07 the care-phase grouping opens the same archive page", async () => {
    const { open } = setup("/collection?view=plants&group=phase", "plants");
    const { user, menu } = await open();
    await user.click(within(menu).getByRole("menuitem", { name: "Archiv" }));
    expect(seen.pathname).toBe("/collection/archive");
  });

  it("US-QS-32 Standorte und Lichtzonen verwalten opens the management view", async () => {
    const { open } = setup("/collection?view=plants&group=location", "plants");
    const { user, menu } = await open();
    await user.click(
      within(menu).getByRole("menuitem", { name: "Standorte und Lichtzonen verwalten" }),
    );
    expect(seen.search).toBe("?view=plants&group=location&manage=locations");
  });

  it("US-PHA-03 beside a species page the management opens on that address (issue 3477)", async () => {
    const { open } = setup("/collection/species/a1?view=plants", "plants");
    const { user, menu } = await open();
    await user.click(
      within(menu).getByRole("menuitem", { name: "Standorte und Lichtzonen verwalten" }),
    );
    expect(seen.pathname).toBe("/collection/species/a1");
    expect(seen.search).toBe("?view=plants&manage=locations");
  });

  it("US-BES-17 Etiketten drucken leads to the print of the pot labels", async () => {
    const { open } = setup("/collection?view=plants", "plants");
    const { user, menu } = await open();
    await user.click(within(menu).getByRole("menuitem", { name: "Etiketten drucken" }));
    expect(seen.pathname).toBe("/collection/labels");
  });

  it("US-BES-17 the menu offers no print with the keeper switch off (P-12)", async () => {
    const { open } = setup("/collection?view=plants", "plants", false);
    const { menu } = await open();
    expect(within(menu).queryByRole("menuitem", { name: "Etiketten drucken" })).toBeNull();
  });
});

describe("US-QS-32 · SG-HEAD-05 the menu Ansicht of the species", () => {
  it("US-QS-32 the order is a radio group with the current choice checked and no secondary list", async () => {
    const { open } = setup("/collection?view=species&sort=difficulty", "species");
    const { menu } = await open();
    expect(
      within(menu)
        .getByRole("menuitemradio", { name: "Schwierigkeit" })
        .getAttribute("aria-checked"),
    ).toBe("true");
    expect(
      within(menu).getByRole("menuitemradio", { name: "Name" }).getAttribute("aria-checked"),
    ).toBe("false");
    expect(within(menu).queryAllByRole("menuitem")).toHaveLength(0);
    expect(within(menu).queryAllByRole("separator")).toHaveLength(0);
  });

  it("US-QS-32 choosing the other order writes it into the address", async () => {
    const { open } = setup("/collection?view=species", "species");
    const { user, menu } = await open();
    await user.click(within(menu).getByRole("menuitemradio", { name: "Schwierigkeit" }));
    expect(seen.search).toBe("?view=species&sort=difficulty");
  });
});
