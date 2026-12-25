// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { plain } from "@/shared/testing/plain-text";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { FLAT_ROW, rowShape } from "../exchange-row/row-shape";
import { SwapHistory, outcomeLine } from "./swap-history";
import { expectOneLoadingStatus } from "@/shared/ui/skeleton.loading-contract";
import table from "../../swap.de.json";
import { SwapHistorySkeleton } from "./swap-history.skeleton";

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const token = async () => "tok";
const entry = (extra: Record<string, unknown> = {}) => ({
  swapId: "s1",
  date: "2026-10-10T10:00:00.000Z",
  friend: "Ben",
  direction: "given",
  species: "Echte Aloe",
  speciesLatin: "Aloe vera",
  speciesGerman: "Echte Aloe",
  type: "cutting",
  mode: "swap",
  status: "handed_over",
  reason: null,
  cause: null,
  specimenId: "g1",
  ...extra,
});
const server = (entries: unknown[]) =>
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url) =>
      new URL(String(url)).pathname === "/swaps/history"
        ? response(200, { entries })
        : response(404, {}),
    ),
  );
const show = () =>
  render(
    <MemoryRouter>
      <SwapHistory api="http://api" token={token} />
    </MemoryRouter>,
  );

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-SOZ-13 swap history", () => {
  it("US-SOZ-13 · #2050 lists completed and ended swaps as flat rows: the species, and one line with the outcome, the friend and the day", async () => {
    server([
      entry(),
      entry({
        swapId: "s2",
        direction: "received",
        friend: "Cleo",
        species: "Haworthie",
        mode: "give_away",
        type: "plant",
      }),
      entry({
        swapId: "s3",
        status: "declined",
        reason: "Zu klein",
        species: "Aloe",
        friend: "Dora",
      }),
      entry({
        swapId: "s4",
        status: "canceled",
        cause: "friendship_ended",
        species: null,
        speciesLatin: null,
        speciesGerman: null,
        friend: null,
      }),
    ]);
    show();
    const list = await screen.findByRole("grid", { name: "Tauschverlauf" });
    const rows = Array.from(list.querySelectorAll("[data-object-row]"));
    // On a phone all four entries are in the one list, in order (US-QS-32).
    expect(rows).toHaveLength(4);
    const title = (row: Element) => row.querySelector("[data-row-name]")?.textContent;
    const meta = (row: Element) => plain(row.querySelector("[data-row-meta]")?.textContent);
    expect(title(rows[0] as Element)).toBe("Echte Aloe");
    expect(meta(rows[0] as Element)).toBe("Aloe vera · Übergeben an Ben · 10.10.2026");
    // US-QS-32 · SG-TYPE-08: the German name leads, the scientific name is italic on the meta line.
    expect(rows[0]?.querySelector("[data-row-meta] i")?.textContent).toBe("Aloe vera");
    expect(meta(rows[1] as Element)).toBe("Aloe vera · Erhalten von Cleo · 10.10.2026");
    expect(meta(rows[2] as Element)).toBe("Aloe vera · Anfrage von Dora abgelehnt · 10.10.2026");
    expect(title(rows[3] as Element)).toBe("Art unbekannt");
    expect(meta(rows[3] as Element)).toBe("Tausch mit einem Freund abgebrochen · 10.10.2026");
    for (const row of rows.slice(2))
      expect(meta(row)).not.toMatch(/Gegeben an|Erhalten von|Übergeben/);
    // The reason and the cause are on the page of the swap, not in the list.
    expect(list.textContent).not.toContain("Zu klein");
    expect(list.textContent).not.toContain("nicht mehr befreundet");
  });

  it("US-QS-32 · #2050 every row has a picture box, one title, one meta line and one trailing element, and opens the page of its swap", async () => {
    server([entry(), entry({ swapId: "s2", status: "declined" })]);
    show();
    const list = await screen.findByRole("grid", { name: "Tauschverlauf" });
    const rows = Array.from(list.querySelectorAll("[data-object-row]"));
    expect(rows).toHaveLength(2);
    for (const row of rows) expect(rowShape(row)).toEqual(FLAT_ROW);
    expect(
      within(list)
        .getAllByRole("link")
        .map((a) => a.getAttribute("href")),
    ).toEqual(["/friends/exchange/requests/s1", "/friends/exchange/requests/s2"]);
  });

  it("without any finished swap it says what happens here and what to do next (P-09)", async () => {
    server([]);
    show();
    expect(await screen.findByText(/Noch kein Tausch abgeschlossen/)).toBeTruthy();
  });

  it("is readable on its own, without the page: a heading and text, the status is a word not a colour", async () => {
    server([entry()]);
    show();
    expect(await screen.findByText(/^Übergeben an Ben/)).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Tauschverlauf" })).toBeTruthy();
  });

  it("US-QS-32 the outcome stands once: no status badge repeats the line (SG-LIST-07, F-0366)", async () => {
    server([entry()]);
    show();
    await screen.findByText(/^Übergeben an Ben/);
    expect(screen.queryByText("Übergeben")).toBeNull();
  });
});

describe("US-QS-14 issue 1697 · the swap history show their shaped skeleton once", () => {
  it("US-QS-14 issue 1697 · a slow load shows one status with the loading text, and nothing before the delay", () =>
    expectOneLoadingStatus(
      <SwapHistorySkeleton label={table["history.loading"]} />,
      table["history.loading"],
    ));
});

describe("US-SOZ-13 · US-QS-32 the history line follows the outcome (F-0366)", () => {
  it("US-SOZ-13 a declined, a withdrawn and a canceled swap never read Gegeben an or Erhalten von; a handed-over swap does", () => {
    const line = (status: string, direction: "given" | "received") =>
      outcomeLine({ status: status as never, direction }, "Ben");
    expect(line("handed_over", "given")).toBe("Übergeben an Ben");
    expect(line("handed_over", "received")).toBe("Erhalten von Ben");
    expect(line("declined", "given")).toBe("Anfrage von Ben abgelehnt");
    expect(line("declined", "received")).toBe("Anfrage an Ben abgelehnt");
    expect(line("withdrawn", "given")).toBe("Anfrage von Ben zurückgezogen");
    expect(line("withdrawn", "received")).toBe("Anfrage an Ben zurückgezogen");
    expect(line("canceled", "received")).toBe("Tausch mit Ben abgebrochen");
    for (const status of ["declined", "withdrawn", "canceled"])
      for (const d of ["given", "received"] as const)
        expect(line(status, d)).not.toMatch(/Gegeben an|Erhalten von|Übergeben/);
  });
});

describe("US-QS-15 SG-TYPE-05 the line of a history entry breaks only between its parts (issue 2640)", () => {
  it("US-QS-15 at 360 px the outcome and the day are one part each, and the text of the line is the same", async () => {
    setViewportWidth(360);
    server([entry()]);
    show();
    const list = await screen.findByRole("grid", { name: "Tauschverlauf" });
    const parts = Array.from(list.querySelectorAll<HTMLElement>("[data-meta-part]"));
    expect(parts.map((p) => plain(p.textContent))).toEqual([
      "Aloe vera ·",
      "Übergeben an Ben ·",
      "10.10.2026",
    ]);
    for (const part of parts)
      expect(part.className.split(" ")).toEqual(
        expect.arrayContaining(["inline-block", "max-w-full", "align-top"]),
      );
    expect(plain(parts[0]?.parentElement?.textContent)).toBe(
      "Aloe vera · Übergeben an Ben · 10.10.2026",
    );
  });
});
