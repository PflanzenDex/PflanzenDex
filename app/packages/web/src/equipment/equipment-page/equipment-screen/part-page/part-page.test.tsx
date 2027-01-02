// @vitest-environment jsdom
import { cleanup, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { showEquipment } from "../device-page/change-server/change-server.test-helpers";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const PAGES = [
  ["Kosten", "/collection/costs"],
  ["Bedarf", "/collection/needs"],
  ["Lampen und Zonen", "/collection/lamps"],
  ["Sensoren", "/collection/sensors"],
  ["Geräte-Wünsche", "/collection/equipment-wishes"],
  ["Substrat", "/collection/substrate"],
] as const;

/** The one main heading and the way back, whatever the page shows below them. */
function expectBar(title: string) {
  expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  expect(screen.getByRole("heading", { level: 1, name: title })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Zurück zur Sammlung" })).toBeTruthy();
  expect(screen.queryByRole("dialog")).toBeNull();
}

describe("US-QS-32 · SG-HEAD-04 · SG-STATE-02 the bar of a page of the equipment", () => {
  it.each(PAGES)(
    "US-QS-32 · SG-STATE-02 while '%s' loads, its bar already holds the title and the way back",
    (title, path) => {
      vi.stubGlobal("fetch", () => new Promise<Response>(() => undefined));
      showEquipment(path);
      expectBar(title);
    },
  );

  it.each(PAGES)(
    "US-QS-32 · SG-STATE-02 a failed load of '%s' keeps the title and the way back, under one main heading",
    async (title, path) => {
      vi.stubGlobal("fetch", async () => new Response("{}", { status: 500 }));
      showEquipment(path);
      await screen.findByRole("button", { name: "Erneut versuchen" }, { timeout: 5000 });
      expectBar(title);
    },
  );

  it("US-QS-32 · SG-LIST-02 only the pages of the wishes and the substrate have an add action in their bar while they load", () => {
    vi.stubGlobal("fetch", () => new Promise<Response>(() => undefined));
    showEquipment("/collection/equipment-wishes");
    const add = screen.getByRole("button", { name: "Geräte-Wunsch erfassen" });
    expect(add).toHaveProperty("disabled", true);
    cleanup();
    showEquipment("/collection/substrate");
    expect(screen.getByRole("button", { name: "Komponente hinzufügen" })).toHaveProperty(
      "disabled",
      true,
    );
    cleanup();
    showEquipment("/collection/costs");
    expect(screen.queryByRole("button", { name: /erfassen/ })).toBeNull();
  });
});
