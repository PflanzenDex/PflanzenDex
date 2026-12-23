// @vitest-environment jsdom
import { cleanup, render as renderPlain, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Candidate } from "@pflanzendex/core";
import { WishPage } from "./wish-page";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const ACCESS = { api: "http://api", token: async () => "tok" };
// A Commons address has no break opportunity: at 200 % text on a phone it is wider than the card (issue 1903).
const LONG_ADDRESS =
  "https://commons.wikimedia.org/wiki/File:Ficus_lyrata_in_Wohnzimmer_am_Fenster_Aufnahme_2024_hochaufloesend.jpg";
const candidate = (stored: boolean): Candidate => ({
  id: "w1",
  name: "Ficus lyrata",
  german: "Geigenfeige",
  title: "Geigenfeige (Ficus lyrata)",
  stock: 1,
  zoneText: "Lampe 3 – 1 Pflanze",
  zone: { id: "z1", name: "Lampe 3" },
  difficulty: 2,
  reasoning: "Mehr Platz in Lampe 4",
  priority: { kind: "thinnest", text: "Hier steht schon 1 Pflanze." },
  image: {
    url: LONG_ADDRESS,
    source: `Anna Beispiel, ${LONG_ADDRESS}`,
    license: "CC BY-SA 4.0",
    stored,
  },
});

const render = (c: Candidate) =>
  renderPlain(
    <MemoryRouter>
      <WishPage
        c={c}
        rank={1}
        total={3}
        access={ACCESS}
        back={{ label: "Zurück zur Sammlung", onBack: vi.fn() }}
        busy={false}
        onBuy={vi.fn(async () => true)}
        onDiscard={vi.fn(async () => true)}
        onStoreImage={vi.fn()}
        zone={{
          zones: [{ zoneId: "z1", name: "Lampe 3", count: 1 }],
          onPick: vi.fn(async () => true),
        }}
        outcome={null}
        duplicate={null}
      />
    </MemoryRouter>,
  );

const classesOf = (el: Element | null | undefined) => (el?.getAttribute("class") ?? "").split(" ");

// US-QS-15 (issue 1903, SG-TYPE-04) and US-QS-32 (F-0163): at 200 % text on a phone a long picture address stays inside the
// page, the credit breaks inside its card, and the actions wrap instead of running over.
describe("US-QS-15 · US-QS-32 the wish page at 200 % text keeps its picture source inside (issue 1903)", () => {
  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => "blob:wish");
    URL.revokeObjectURL = vi.fn();
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (input) =>
        String(input).includes("/image")
          ? new Response(new Uint8Array([1]))
          : new Response(JSON.stringify({ wishIds: [] }), { status: 200 }),
      ),
    );
  });

  it("US-QS-15 the credit of a picture that is not stored breaks anywhere, so a long address wraps inside the card", () => {
    render(candidate(false));
    const line = screen.getByText(/^Quelle: Anna Beispiel/).parentElement;
    expect(line?.tagName).toBe("P");
    expect(classesOf(line)).toContain("[overflow-wrap:anywhere]");
  });

  it("US-QS-15 the credit under a stored picture breaks anywhere too", async () => {
    render(candidate(true));
    await screen.findByRole("img", { name: "Bild von Geigenfeige (Ficus lyrata)" });
    // The line is split in parts at the dots between the source, the host and the license (US-QS-15, issue 2675).
    const line = screen.getByText(/^Quelle: Anna Beispiel/).parentElement;
    expect(line?.tagName).toBe("P");
    expect(classesOf(line)).toContain("[overflow-wrap:anywhere]");
  });

  it("US-QS-15 the credit and the picture stack: the picture keeps its width and the credit takes the full width under it", async () => {
    render(candidate(true));
    const picture = await screen.findByRole("button", {
      name: "Bild von Geigenfeige (Ficus lyrata) groß anzeigen",
    });
    expect(classesOf(picture)).toContain("shrink-0");
    const stack = picture.parentElement;
    expect(classesOf(stack)).toEqual(expect.arrayContaining(["flex-col", "min-w-0"]));
  });

  it("US-QS-15 the two actions wrap onto the next line when the text is large", () => {
    render(candidate(false));
    const row = screen.getByRole("button", { name: "Gekauft" }).parentElement;
    expect(classesOf(row)).toEqual(expect.arrayContaining(["flex", "flex-wrap"]));
  });
});
