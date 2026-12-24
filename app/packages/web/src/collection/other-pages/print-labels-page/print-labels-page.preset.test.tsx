// @vitest-environment jsdom
// The print page opened for one plant (US-BES-17, owner answer Q-133): that plant is picked, and the way back leads to it.
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SpecimenCard } from "@pflanzendex/core";
import { FeaturesProvider } from "@/shared/data";
import { PrintLabelsPage } from "./print-labels-page";

const API = "http://api";
const TOKEN = async () => "tok";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const card = (id: string, name: string): SpecimenCard => ({
  id,
  name,
  speciesId: "s1",
  marker: null,
  speciesName: "Aloe vera",
  status: "plant",
  location: "Regal Süd",
  lightZone: null,
  lightZoneSource: null,
  lightNeedUnknown: false,
  caughtAt: "2026-09-01",
  photo: null,
  lastMeasurement: null,
  treatment: null,
  moreTreatments: 0,
  provenance: null,
});

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

/** The list holds the first page without the second plant; the read by id knows it, unless it is gone. */
function server(gone = false) {
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url) => {
      const { pathname: path, searchParams } = new URL(String(url));
      if (path === "/specimens/cards") {
        const first = !searchParams.has("after");
        const cards = first ? [card("p1", "Erste")] : [];
        return json(200, { cards, total: 2, next: first ? "p1" : null });
      }
      if (path === "/specimens/p2/card" && !gone) return json(200, card("p2", "Zweite"));
      return json(404, { error: { code: "specimen.not_found", text: "x" } });
    }),
  );
}

function Address() {
  const at = useLocation();
  return <p data-testid="address">{`${at.pathname}${at.search}`}</p>;
}

function show(at: string) {
  return render(
    <MemoryRouter initialEntries={[at]}>
      <FeaturesProvider features={{ pot_labels: true }}>
        <Routes>
          <Route path="/collection/labels" element={<PrintLabelsPage api={API} token={TOKEN} />} />
          <Route path="*" element={<Address />} />
        </Routes>
      </FeaturesProvider>
    </MemoryRouter>,
  );
}

describe("US-BES-17 · Q-133 'Etiketten drucken' opened for one plant", () => {
  it("has that plant picked, even when it is not on the loaded page of the list", async () => {
    server();
    show("/collection/labels?plant=p2");
    expect(await screen.findByRole("button", { name: "1\u00a0Etikett drucken" })).toBeTruthy();
    const sheet = screen.getByRole("region", { name: "Etiketten zum Drucken" });
    expect(sheet.textContent).toContain("Zweite");
  });

  it("leads back to the plant, not to the list", async () => {
    server();
    show("/collection/labels?plant=p2");
    const back = await screen.findByRole("button", { name: "Zurück zur Pflanze" });
    await userEvent.click(back);
    expect(screen.getByTestId("address").textContent).toBe("/collection/plant/p2");
  });

  it("P-10 says so when the plant cannot be read, and lets the keeper choose", async () => {
    server(true);
    show("/collection/labels?plant=p2");
    expect(
      await screen.findByText(
        "Die Pflanze konnte nicht vorausgewählt werden. Wähle sie unten aus.",
      ),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Etiketten drucken" }).hasAttribute("disabled")).toBe(
      true,
    );
  });

  it("without a plant in the address nothing is picked and the way back is the Sammlung", async () => {
    server();
    show("/collection/labels");
    expect(await screen.findByRole("button", { name: "Etiketten drucken" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Zurück zur Sammlung" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Etiketten zum Drucken" })).toBeNull();
  });
});
