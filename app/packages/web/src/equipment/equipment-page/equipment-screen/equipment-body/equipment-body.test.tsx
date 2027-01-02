// @vitest-environment jsdom
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { plain } from "@/shared/testing/plain-text";
import {
  changeServer,
  row,
  showEquipment,
} from "../device-page/change-server/change-server.test-helpers";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const OWNED = [row({ id: "o1", type: "Other", name: "Gießkanne" })];
const WISHES = {
  open: [
    {
      id: "w1",
      name: "Wachstumslampe",
      equipmentType: "Lamp",
      productId: null,
      priceEur: null,
      status: "open",
    },
  ],
  bought: [],
  discarded: [],
};
/** The text of a row that opens a page. */
const tileText = (name: RegExp) => plain(screen.getAllByRole("link", { name })[0]?.textContent);

describe("US-QS-32 · issue 1911 a keeper without a device (Q-74, P-08, P-09)", () => {
  it("US-QS-32 the page is its empty state: what the part holds, one action, and no tiles", async () => {
    changeServer([]);
    showEquipment("/");
    expect(await screen.findByText("Noch kein Gerät erfasst")).toBeTruthy();
    expect(screen.getByText("Lampen, Töpfe, Dünger und mehr.")).toBeTruthy();
    // Substrate is no device; its page is reached from the empty equipment too (US-SUB-01).
    expect(screen.getByRole("link", { name: /^Substrat/ })).toBeTruthy();
    expect(screen.queryByRole("link", { name: /^Kosten/ })).toBeNull();
    expect(screen.queryByRole("link", { name: /^Bedarf/ })).toBeNull();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Gerät erfassen" }));
    const form = await screen.findByRole("dialog", { name: "Neues Gerät" });
    expect((within(form).getByLabelText("Art") as HTMLSelectElement).value).toBe("");
  });

  it("US-QS-32 · P-08 the need reads 'unbekannt' in its row and on its page, not 'nichts fehlt', and the page offers the first device", async () => {
    changeServer([], { wishes: WISHES });
    const user = userEvent.setup();
    showEquipment("/");
    await screen.findByRole("link", { name: /^Bedarf/ });
    expect(tileText(/^Bedarf/)).toContain("unbekannt");
    expect(tileText(/^Bedarf/)).not.toContain("nichts fehlt");
    expect(tileText(/^Geräte-Wünsche/)).toContain("1 offen");
    await user.click(screen.getAllByRole("link", { name: /^Bedarf/ })[0] as HTMLElement);
    const layer = await screen.findByRole("region", { name: "Bedarf" });
    expect(
      within(layer).getByText("Der Bedarf ist unbekannt, solange keine Geräte erfasst sind."),
    ).toBeTruthy();
    expect(within(layer).queryByText(/fehlt nichts/)).toBeNull();
    await user.click(within(layer).getByRole("button", { name: "Gerät erfassen" }));
    expect(await screen.findByRole("dialog", { name: "Neues Gerät" })).toBeTruthy();
  });

  it("US-QS-32 from the first device on the need reads 'nichts fehlt' when nothing is missing and the tiles show", async () => {
    changeServer(OWNED);
    showEquipment("/");
    await screen.findByRole("link", { name: /^Bedarf/ });
    expect(tileText(/^Bedarf/)).toContain("nichts fehlt");
    // "Geräte" is a list of its own page, so its row is a link (SG-NAV-04, issue 3104).
    expect(plain(screen.getByRole("link", { name: /^Geräte \d/ }).textContent)).toContain(
      "1 Gerät",
    );
  });
});

describe("US-QS-32 · P-08 · issue 1911 devices alone do not make the need known", () => {
  it("US-QS-32 without a lamp the row reads 'unbekannt' and the page offers the form of a lamp", async () => {
    changeServer(OWNED, { missingBasis: "lamp" });
    const user = userEvent.setup();
    showEquipment("/");
    await screen.findByRole("link", { name: /^Bedarf/ });
    expect(tileText(/^Bedarf/)).toContain("unbekannt");
    await user.click(screen.getByRole("link", { name: "Bedarf unbekannt" }));
    const layer = await screen.findByRole("region", { name: "Bedarf" });
    expect(within(layer).queryByText(/fehlt nichts/)).toBeNull();
    await user.click(within(layer).getByRole("button", { name: "Lampe erfassen" }));
    const form = await screen.findByRole("dialog", { name: "Neues Gerät" });
    expect((within(form).getByLabelText("Art") as HTMLSelectElement).value).toBe("Lamp");
  });
});

describe("US-QS-32 · issue 2302 each tile holds its value once, in one element", () => {
  it("US-QS-32 the name of a tile is its title and its value, each once, in the visible order (WCAG 2.5.3)", async () => {
    changeServer(OWNED, { wishes: WISHES });
    showEquipment("/");
    expect(await screen.findByRole("link", { name: "Geräte 1\u00a0Gerät" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Bedarf nichts fehlt" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Geräte-Wünsche 1 offen" })).toBeTruthy();
  });

  it("US-QS-32 the value is one element: there is no copy of it that a width hides", async () => {
    changeServer(OWNED);
    showEquipment("/");
    const tile = await screen.findByRole("link", { name: "Geräte 1\u00a0Gerät" });
    expect(within(tile).getAllByText("1 Gerät")).toHaveLength(1);
    expect(tile.querySelectorAll(".hidden, [class*='@min-[18rem]:hidden']")).toHaveLength(0);
    expect(tile.querySelector("[data-row-meta]")).toBeNull();
  });
});

describe("US-QS-32 · issues 1942, 1939 an empty part offers its one next step with the kind set (SG-STATE-01)", () => {
  it("US-QS-32 the empty sensors say so in one line, and 'Sensor erfassen' opens 'Neues Gerät' with the kind Sensor", async () => {
    changeServer(OWNED);
    const user = userEvent.setup();
    showEquipment("/collection/sensors");
    const layer = await screen.findByRole("region", { name: "Sensoren" });
    expect(await within(layer).findByText("Noch kein Sensor erfasst.")).toBeTruthy();
    await user.click(within(layer).getByRole("button", { name: "Sensor erfassen" }));
    const form = await screen.findByRole("dialog", { name: "Neues Gerät" });
    expect((within(form).getByLabelText("Art") as HTMLSelectElement).value).toBe("Sensor");
    expect((within(form).getByLabelText("Name") as HTMLInputElement).value).toBe("");
  });

  it("US-QS-32 an empty zone opens 'Neues Gerät' with the kind Lampe and that zone set", async () => {
    changeServer(OWNED);
    const user = userEvent.setup();
    showEquipment("/collection/lamps");
    const layer = await screen.findByRole("region", { name: "Lampen und Zonen" });
    expect(await within(layer).findByText("Noch keine Lampe in dieser Zone.")).toBeTruthy();
    await user.click(within(layer).getByRole("button", { name: "Lampe erfassen" }));
    const form = await screen.findByRole("dialog", { name: "Neues Gerät" });
    expect((within(form).getByLabelText("Art") as HTMLSelectElement).value).toBe("Lamp");
    await waitFor(() =>
      expect((within(form).getByLabelText("Lichtzone") as HTMLSelectElement).value).toBe("z2"),
    );
  });

  it("US-QS-32 a form that a preset opened and the keeper closed does not leak its kind into the next blank form", async () => {
    changeServer(OWNED);
    const user = userEvent.setup();
    showEquipment("/collection/sensors");
    const layer = await screen.findByRole("region", { name: "Sensoren" });
    await user.click(await within(layer).findByRole("button", { name: "Sensor erfassen" }));
    await screen.findByRole("dialog", { name: "Neues Gerät" });
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Neues Gerät" })).toBeNull());
    await user.click(screen.getByRole("button", { name: "Zurück zur Sammlung" }));
    await user.click(await screen.findByRole("button", { name: "Gerät erfassen" }));
    const form = await screen.findByRole("dialog", { name: "Neues Gerät" });
    expect((within(form).getByLabelText("Art") as HTMLSelectElement).value).toBe("");
  });

  it("US-QS-32 the costs of an account without a device say what is missing and offer 'Gerät erfassen'", async () => {
    changeServer([]);
    const user = userEvent.setup();
    showEquipment("/collection/costs");
    const layer = await screen.findByRole("region", { name: "Kosten" });
    await user.click(await within(layer).findByRole("button", { name: "Gerät erfassen" }));
    expect(await screen.findByRole("dialog", { name: "Neues Gerät" })).toBeTruthy();
  });
});
