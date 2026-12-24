// @vitest-environment jsdom
import { cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  barButtons,
  barNames,
  loadModes,
  renderAt,
  stubServer,
} from "./sammlung-account.test-helpers";

// The one add action of every view of the Sammlung stands last in the top bar, at the same place (US-QS-32, SG-HEAD-05,
// owner decision for issue 3070), and the real modes report it against a fake server.

const VIEWS = [
  { view: "Pflanzen", address: "/collection?view=plants", menu: "Ansicht", add: "Pflanze anlegen" },
  { view: "Arten", address: "/collection?view=species", menu: "Ansicht", add: "Pflanze anlegen" },
  {
    view: "Arten by difficulty",
    address: "/collection?view=species&sort=difficulty",
    menu: "Ansicht",
    add: "Pflanze anlegen",
  },
  { view: "Wünsche", address: "/collection?view=wishlist", menu: "Mehr", add: "Wunsch erfassen" },
  { view: "Geräte", address: "/collection?view=equipment", menu: null, add: "Gerät erfassen" },
] as const;

/** The expected buttons of the bar: the menu where the view has one and the "+" after it. */
const barOf = (menu: string | null, add: string | null) => [menu, add].filter((n) => n !== null);

const disabled = (button: HTMLElement | undefined) =>
  button?.hasAttribute("disabled") === true || button?.getAttribute("aria-disabled") === "true";

beforeAll(async () => {
  await loadModes();
}, 30_000);

beforeEach(() => window.localStorage.clear());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("US-QS-32 · SG-HEAD-05 one add action, last in the top bar (issue 3070)", () => {
  it.each(VIEWS)('US-QS-32 $view: the loaded bar ends with its "+"', async (c) => {
    stubServer(true);
    renderAt(c.address);
    await waitFor(() => expect(disabled(barButtons().at(-1))).toBe(false));
    await waitFor(() => expect(barNames()).toEqual(barOf(c.menu, c.add)));
  });

  it.each(VIEWS)(
    'US-QS-32 · SG-BTN-05 $view: while the list loads, the "+" is in its place and does nothing',
    (c) => {
      stubServer(true);
      renderAt(c.address);
      expect(barNames()).toEqual(barOf(c.menu, c.add));
      expect(disabled(barButtons().at(-1))).toBe(true);
    },
  );

  it.each(VIEWS)(
    'US-QS-32 · SG-STATE-01 $view: an empty list has no "+", its empty state holds the action',
    async (c) => {
      stubServer(false);
      renderAt(c.address);
      await waitFor(() => expect(barNames()).toEqual(barOf(c.menu, null)));
      expect(screen.getAllByRole("heading").length).toBeGreaterThan(0);
    },
  );

  it.each(VIEWS)('US-QS-32 · P-10 $view: a failed load keeps the inactive "+"', async (c) => {
    const server = stubServer(true);
    server.down = true;
    renderAt(c.address);
    await screen.findByRole("button", { name: "Erneut versuchen" });
    expect(barNames()).toEqual(barOf(c.menu, c.add));
    expect(disabled(barButtons().at(-1))).toBe(true);
  });

  it.each([VIEWS[0], VIEWS[1], VIEWS[2]])(
    'US-QS-32 $view: the "+" opens the way to a new plant',
    async (c) => {
      stubServer(true);
      const onAdd = vi.fn();
      renderAt(c.address, onAdd);
      await waitFor(() => expect(disabled(barButtons().at(-1))).toBe(false));
      await userEvent.click(screen.getByRole("button", { name: c.add }));
      expect(onAdd).toHaveBeenCalledTimes(1);
    },
  );

  it('US-QS-32 · US-EQU-01 Geräte: the "+" opens the layer for a new device', async () => {
    stubServer(true);
    renderAt("/collection?view=equipment");
    await waitFor(() => expect(disabled(barButtons().at(-1))).toBe(false));
    await userEvent.click(screen.getByRole("button", { name: "Gerät erfassen" }));
    expect(await screen.findByRole("dialog", { name: "Neues Gerät" })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Gerät erfassen", hidden: true })).toHaveLength(1);
  });
});
