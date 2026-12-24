// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { plain } from "@/shared/testing/plain-text";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { isFilled } from "@/shared/ui/button.roles";
import { FLAT_ROW, rowShape } from "../exchange-row/row-shape";
import { OfferList } from "./offer-list";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const offer = (extra: Record<string, unknown> = {}) =>
  ({
    id: "o1",
    specimenId: "s1",
    specimenName: "Haworthia",
    type: "cutting",
    mode: "swap",
    wish: "Ableger",
    note: null,
    status: "open",
    createdAt: "2026-10-08T10:00:00.000Z",
    health: { treatmentOpen: false, lastTreated: null },
    phase: null,
    ...extra,
  }) as never;

const access = { api: "http://api", token: async () => "tok" };

/** The cards of the own collection hold the newest photo of each plant (#2050); the stub answers one page of them. */
function cards(list: unknown[] = []) {
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url) => {
      if (new URL(String(url)).pathname.endsWith("/photo"))
        return new Response(new Uint8Array([1]), { status: 200 });
      return new Response(JSON.stringify({ cards: list, next: null }));
    }),
  );
}

const view = (offers: unknown[], onOffer = vi.fn()) =>
  render(
    <MemoryRouter>
      <OfferList offers={offers as never} access={access} onOffer={onOffer} />
    </MemoryRouter>,
  );

describe("US-QS-32 · F-0276 · #2050 an own offer is one flat row", () => {
  it("US-QS-32 · #2050 every row has a picture box, one title, one meta line and one trailing element, the placeholder showing without a photo", () => {
    cards();
    setViewportWidth(360);
    view([offer(), offer({ id: "o2", specimenName: "Aloe", status: "handed_over" })]);
    const rows = document.querySelectorAll("[data-object-row]");
    expect(rows).toHaveLength(2);
    for (const row of rows) expect(rowShape(row)).toEqual(FLAT_ROW);
    expect(document.querySelectorAll("[data-object-row] img")).toHaveLength(0);
  });

  it("US-QS-32 · #2050 the meta line names kind, mode and state, and the row links to the page of the offer", () => {
    cards();
    view([offer({ status: "handed_over" })]);
    const meta = document.querySelector("[data-row-meta]");
    expect(plain(meta?.textContent)).toBe("Steckling · Tauschen · Übergeben");
    expect(screen.getByRole("link").getAttribute("href")).toBe("/friends/exchange/offers/o1");
  });

  it("US-QS-15 SG-TYPE-05 at 360 px the kind, the mode and the state are one part each, and the text of the line is the same (issue 2640)", () => {
    cards();
    setViewportWidth(360);
    view([offer()]);
    const parts = Array.from(document.querySelectorAll<HTMLElement>("[data-meta-part]"));
    expect(parts.map((p) => plain(p.textContent))).toEqual(["Steckling ·", "Tauschen ·", "Offen"]);
    for (const part of parts)
      expect(part.className.split(" ")).toEqual(
        expect.arrayContaining(["inline-block", "max-w-full", "align-top"]),
      );
  });

  it("US-QS-32 · #2004 a long name and a long line never widen the row: they wrap", () => {
    cards();
    view([
      offer({
        specimenName: "Philodendron hederaceum Brasil im grossen Terrakottatopf am Südfenster",
      }),
    ]);
    const row = document.querySelector("[data-object-row]") as HTMLElement;
    expect(row.className).toContain("min-w-0");
    expect(row.className).toContain("flex-wrap");
    const title = row.querySelector("[data-row-name]") as HTMLElement;
    expect(title.className).toContain("[overflow-wrap:anywhere]");
    const meta = row.querySelector("[data-row-meta]") as HTMLElement;
    expect(meta.className).toContain("[overflow-wrap:break-word]");
    expect(meta.className).not.toContain("truncate");
  });

  it("US-QS-32 · #2050 the newest own photo of the plant is the picture of its row, and a plant without one keeps the placeholder", async () => {
    URL.createObjectURL = vi.fn(() => "blob:s1");
    cards([{ id: "s1", name: "Haworthia", photo: { url: "/specimens/s1/photo" } }]);
    view([offer(), offer({ id: "o2", specimenId: "s2", specimenName: "Aloe" })]);
    const pictures = await vi.waitFor(() => {
      const found = document.querySelectorAll("[data-object-row] img");
      if (found.length === 0) throw new Error("no picture yet");
      return found;
    });
    expect(pictures).toHaveLength(1);
    expect(pictures[0]?.getAttribute("src")).toBe("blob:s1");
    expect(pictures[0]?.getAttribute("alt")).toBe("");
  });

  it("US-SOZ-08 US-QS-32 · #2012 · SG-STATE-01 without offers the empty state has its mark, its title, one line on what to do and the filled 'Angebot anlegen' as its one step (P-09)", async () => {
    cards();
    const onOffer = vi.fn();
    view([], onOffer);
    expect(screen.getByRole("heading", { level: 3, name: "Noch kein Angebot" })).toBeTruthy();
    expect(screen.getByText("Tausche oder verschenke eine Pflanze.")).toBeTruthy();
    // The motif of friends and swapping (SG-ILLU-01), decorative.
    expect(document.querySelector("svg.lucide-users[aria-hidden='true']")).not.toBeNull();
    const button = screen.getByRole("button", { name: "Angebot anlegen" });
    // The "+" of the view is hidden while the list is empty, so the step is the filled add action (SG-LIST-02).
    expect(isFilled(button)).toBe(true);
    await userEvent.click(button);
    expect(onOffer).toHaveBeenCalledWith(button);
    expect(within(document.body).queryByRole("list")).toBeNull();
  });
});
