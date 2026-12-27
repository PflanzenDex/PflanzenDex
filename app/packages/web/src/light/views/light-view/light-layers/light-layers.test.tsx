// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { LayerHost } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { LightView, type LightActions } from "../light-view";

beforeAll(() => {
  // jsdom has no layout: the lists of the view measure themselves with a ResizeObserver.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  Element.prototype.setPointerCapture ??= () => undefined;
  Element.prototype.releasePointerCapture ??= () => undefined;
});

afterEach(cleanup);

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
const location = { id: "s1", name: "Balkon", lightZoneId: "z1", kind: "outdoor" as const };

let search = "";
function Probe() {
  search = useLocation().search;
  return null;
}

/** The four sheets of the zones and locations with a form: how each opens and what its field holds. */
const SHEETS = [
  { what: "new zone", list: "zones", opener: /Neue Lichtzone/, title: "Lichtzone", typed: "" },
  { what: "edit zone", list: "zones", opener: /Zone 2/, title: "Lichtzone", typed: "Zone 2" },
  {
    what: "new location",
    list: "locations",
    opener: /Neuer Standort/,
    title: "Neuer Standort",
    typed: "",
  },
  {
    what: "edit location",
    list: "locations",
    opener: /Balkon/,
    title: "Standort",
    typed: "Balkon",
  },
] as const;

const QUESTION = { name: "Eingabe verwerfen?" };

async function open(sheet: (typeof SHEETS)[number]) {
  setViewportWidth(360);
  render(
    <MemoryRouter initialEntries={[`/light?list=${sheet.list}`]}>
      <Probe />
      <LayerHost>
        <LightView data={{ zones: [zone], locations: [location] }} actions={actions} />
      </LayerHost>
    </MemoryRouter>,
  );
  await userEvent.click(screen.getAllByRole("button", { name: sheet.opener })[0] as HTMLElement);
  const dialog = await screen.findByRole("dialog", { name: sheet.title });
  const name = within(dialog).getByLabelText(/^Name/) as HTMLInputElement;
  return { dialog, name };
}

const press = (dialog: HTMLElement, name: string) =>
  userEvent.click(within(dialog).getByRole("button", { name }));

describe("US-QS-32 · SG-FORM-06 Abbrechen of the zone and location sheets asks before typed input is dropped", () => {
  it.each(SHEETS)(
    "US-QS-32 · SG-FORM-06 $what: typed input and Abbrechen ask Eingabe verwerfen?, Weiter bearbeiten keeps the input",
    async (sheet) => {
      const { dialog, name } = await open(sheet);
      await userEvent.type(name, "x");
      await press(dialog, "Abbrechen");
      const question = await screen.findByRole("dialog", QUESTION);
      expect(search).toContain("sheet=");
      await press(question, "Weiter bearbeiten");
      await waitFor(() => expect(screen.queryByRole("dialog", QUESTION)).toBeNull());
      expect(name.isConnected).toBe(true);
      expect(name.value).toBe(`${sheet.typed}x`);
      await waitFor(() => expect(document.activeElement).toBe(name));
    },
  );

  it.each(SHEETS)(
    "US-QS-32 · SG-FORM-06 $what: Eingabe verwerfen closes the sheet",
    async (sheet) => {
      const { dialog, name } = await open(sheet);
      await userEvent.type(name, "x");
      await press(dialog, "Abbrechen");
      await press(await screen.findByRole("dialog", QUESTION), "Eingabe verwerfen");
      await waitFor(() => expect(screen.queryByRole("dialog", { name: sheet.title })).toBeNull());
      expect(screen.queryByRole("dialog", QUESTION)).toBeNull();
      expect(search).not.toContain("sheet=");
    },
  );

  it.each(SHEETS)(
    "US-QS-32 · SG-FORM-06 $what: unchanged input and Abbrechen close at once and ask nothing",
    async (sheet) => {
      const { dialog } = await open(sheet);
      await press(dialog, "Abbrechen");
      await waitFor(() => expect(screen.queryByRole("dialog", { name: sheet.title })).toBeNull());
      expect(screen.queryByRole("dialog", QUESTION)).toBeNull();
      expect(search).not.toContain("sheet=");
    },
  );
});
