// @vitest-environment jsdom
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { LeafLogView, LeafRow } from "@pflanzendex/core";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FeaturesProvider } from "@/shared/data";
import { expectWholeParts } from "@/shared/testing/meta-parts";
import { plain } from "@/shared/testing/plain-text";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import { expectInactiveOffline, goOffline, goOnline } from "@/shared/testing/network-state";
import { filledIn, hasOwnBorder, isFilled, isTinted } from "@/shared/ui/button.roles";
import { LayerScope } from "@/shared/ui/layer-scope";
import { PlantLeaves } from "./plant-leaves";
import { expectOneLoadingStatus } from "@/shared/ui/skeleton.loading-contract";
import table from "./plant-leaves.de.json";
import { LeafLogSkeleton } from "./plant-leaves.skeleton";

const json = (status: number, body: unknown) => Response.json(body, { status });
const TOKEN = async () => "tok";
const API = "http://api";

const leaf = (n: number, extra: Partial<LeafRow> = {}): LeafRow => ({
  id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
  specimenId: "e1",
  date: `2026-10-${String(n).padStart(2, "0")}`,
  lengthMm: null,
  widthMm: null,
  note: null,
  createdAt: `2026-10-${String(n).padStart(2, "0")}T08:00:00.000000Z`,
  ...extra,
});
const view = (leaves: LeafRow[], extra: Partial<LeafLogView> = {}): LeafLogView => ({
  specimenId: "e1",
  keeperOff: false,
  count: leaves.length,
  comparison: null,
  leaves,
  ...extra,
});

type Posts = { path: string; method: string; body: unknown }[];
/** Answers by "METHOD path"; a request without a route answers 404. Every write is recorded. */
function server(routes: Record<string, () => Response>): Posts {
  const posts: Posts = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const u = new URL(String(url));
      const method = init?.method ?? "GET";
      if (method !== "GET")
        posts.push({
          path: u.pathname,
          method,
          body: init?.body ? JSON.parse(String(init.body)) : undefined,
        });
      const make = routes[`${method} ${u.pathname}`];
      return make ? make() : json(404, { error: { code: "specimen.not_found", text: "x" } });
    }),
  );
  return posts;
}

// `inLayer`: the log in a sheet or a dialog is one scrolling list as on a page (US-QS-15, SG-LIST-01, issue 2418).
const show = (on = true, inLayer = false) =>
  render(
    <MemoryRouter>
      <LayerScope.Provider value={inLayer}>
        <FeaturesProvider features={{ leaf_log: on }}>
          <PlantLeaves api={API} token={TOKEN} specimenId="e1" />
        </FeaturesProvider>
      </LayerScope.Provider>
    </MemoryRouter>,
  );

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  setViewportWidth(360);
});

describe("US-WAC-07 the new-leaf log of a plant", () => {
  it('US-WAC-07 one tap on "Blatt festhalten" records a leaf of today without a size, and the list shows it', async () => {
    let leaves: LeafRow[] = [];
    const posts = server({
      "GET /specimens/e1/leaves": () => json(200, view(leaves)),
      "POST /specimens/e1/leaves": () => {
        leaves = [leaf(3)];
        return json(201, leaves[0]);
      },
    });
    const user = userEvent.setup();
    show();
    expect(await screen.findByText("Noch kein Blatt erfasst.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Blatt festhalten" }));
    expect(await screen.findByText("1 Blatt")).toBeTruthy();
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({ method: "POST", path: "/specimens/e1/leaves" });
    expect(posts[0]?.body).not.toHaveProperty("lengthMm");
    expect(posts[0]?.body).toHaveProperty("timeZone");
  });

  it("US-QS-32 · SG-STATE-01 · issue 2233 an empty log is one line: Blatt festhalten and Mit Details above are its steps", async () => {
    server({ "GET /specimens/e1/leaves": () => json(200, view([])) });
    const user = userEvent.setup();
    show();
    expect(await screen.findByText("Noch kein Blatt erfasst.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Blatt erfassen" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Mit Details" }));
    expect(await screen.findByText("Neues Blatt festhalten")).toBeTruthy();
  });

  it("US-WAC-07 the count and the leaves are listed newest first in one scrolling list, with unknown sizes shown as unbekannt (P-08)", async () => {
    // A layer never pages (US-QS-15, SG-LIST-01, issue 2418): both leaves are on the list.
    setViewportWidth(1024);
    server({
      "GET /specimens/e1/leaves": () =>
        json(
          200,
          view([
            leaf(9, { lengthMm: 40, widthMm: 12, note: "Fensterung" }),
            leaf(2, { lengthMm: null, widthMm: null }),
          ]),
        ),
    });
    show(true, true);
    expect(await screen.findByText("2 Blätter")).toBeTruthy();
    const list = screen.getByRole("grid", { name: "Neue Blätter" });
    const rows = within(list).getAllByRole("row");
    expect(rows).toHaveLength(2);
    expect(rows[0]?.textContent).toContain("09.10.2026");
    expect(plain(rows[0]?.textContent)).toContain("Länge 40 mm · Breite 12 mm");
    expect(rows[0]?.textContent).toContain("Fensterung");
    expect(plain(rows[1]?.textContent)).toContain("Länge unbekannt · Breite unbekannt");
    expect(screen.queryByText(/^Seite \d+ von \d+$/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Weiter" })).toBeNull();
  });

  it("US-QS-15 · SG-LIST-01 on a page the leaves are one scrolling list at a tablet width too: every leaf, no pages", async () => {
    setViewportWidth(1024);
    server({ "GET /specimens/e1/leaves": () => json(200, view([leaf(9), leaf(2)])) });
    show();
    expect(await screen.findByText("2 Blätter")).toBeTruthy();
    const list = screen.getByRole("grid", { name: "Neue Blätter" });
    expect(within(list).getAllByRole("row")).toHaveLength(2);
    expect(screen.queryByText(/^Seite \d+ von \d+$/)).toBeNull();
  });

  it("US-WAC-07 the two buttons of the log share one row of two equal columns, so they do not wrap on a phone", async () => {
    server({ "GET /specimens/e1/leaves": () => json(200, view([])) });
    show();
    const quick = await screen.findByRole("button", { name: "Blatt festhalten" });
    const details = screen.getByRole("button", { name: "Mit Details" });
    expect(quick.parentElement).toBe(details.parentElement);
    expect(quick.parentElement?.className).toContain("grid-cols-2");
  });

  it("US-QS-15 · US-QS-32 · SG-BTN-02 'Blatt festhalten' is tinted, 'Mit Details' beside it is plain: the plant layer keeps its one filled action elsewhere", async () => {
    server({ "GET /specimens/e1/leaves": () => json(200, view([])) });
    const { container } = show();
    const quick = await screen.findByRole("button", { name: "Blatt festhalten" });
    const details = screen.getByRole("button", { name: "Mit Details" });
    expect(isTinted(quick)).toBe(true);
    expect(isFilled(details)).toBe(false);
    expect(hasOwnBorder(details)).toBe(false);
    expect(filledIn(container)).toEqual([]);
  });

  it("US-QS-32 · SG-BTN-03 the removal of a leaf is a red plain button named 'Blatt entfernen'", async () => {
    server({
      "GET /specimens/e1/leaves": () =>
        json(200, view([leaf(9, { lengthMm: 40, widthMm: 12, note: null })])),
    });
    show();
    const row = within(await screen.findByRole("grid", { name: "Neue Blätter" })).getByRole("row");
    const remove = within(row).getByRole("button", { name: "Blatt entfernen: 09.10.2026" });
    expect(remove.textContent).toBe("Blatt entfernen");
    // The accessible name starts with the visible label (WCAG 2.5.3, axe label-content-name-mismatch, issue 1853).
    expect(remove.getAttribute("aria-label")?.startsWith("Blatt entfernen")).toBe(true);
    expect(remove.className.split(/\s+/)).toContain("text-destructive");
    expect(remove.className.split(/\s+/).some((c) => /^bg-/.test(c))).toBe(false);
  });

  it("US-WAC-07 a leaf row keeps its date and sizes with Blatt entfernen on one line, and the note below them", async () => {
    server({
      "GET /specimens/e1/leaves": () =>
        json(200, view([leaf(9, { lengthMm: 40, widthMm: 12, note: "Fensterung" })])),
    });
    show();
    const row = within(await screen.findByRole("grid", { name: "Neue Blätter" })).getByRole("row");
    const remove = within(row).getByRole("button", { name: "Blatt entfernen: 09.10.2026" });
    // The button sits in the top line with the date and the sizes; the note is a line of its own below it.
    const line = remove.parentElement;
    expect(line?.textContent).toContain("09.10.2026");
    expect(plain(line?.textContent)).toContain("Länge 40 mm · Breite 12 mm");
    expect(line?.textContent).not.toContain("Fensterung");
    expect(row.textContent?.indexOf("Fensterung")).toBeGreaterThan(
      row.textContent?.indexOf("Länge 40 mm") ?? Number.POSITIVE_INFINITY,
    );
  });

  const compared = (
    comparison: LeafLogView["comparison"],
    leaves = [leaf(9, { lengthMm: 40 }), leaf(2, { lengthMm: 30 })],
  ) => server({ "GET /specimens/e1/leaves": () => json(200, view(leaves, { comparison })) });
  const larger: LeafLogView["comparison"] = {
    measure: "length",
    direction: "larger",
    differenceMm: 10,
    againstDate: "2026-10-02",
  };

  it("US-QS-32 · #1973 F-0203 the comparison is the meta line of the newest leaf's row: a full sentence with the difference in mm and the date of the leaf it compares with", async () => {
    compared(larger);
    show();
    const line = await screen.findByText("10 mm länger als das Blatt vom 02.10.2026.");
    const row = line.closest("li") as HTMLElement;
    expect(row.textContent).toContain("09.10.2026");
    expect(line.className).toContain("text-muted-foreground");
    // The number keeps its unit (SG-FMT-02): a no-break space joins them.
    expect(line.textContent).toContain("10\u00a0mm");
  });

  it("US-QS-32 · #1973 F-0203 no fragment stands above the list any more", async () => {
    compared(larger);
    show();
    await screen.findByText("2 Blätter");
    expect(screen.queryByText(/Größer als das letzte Blatt/)).toBeNull();
    const list = screen.getByRole("grid", { name: "Neue Blätter" });
    // The count is the one line above the list: nothing stands between them.
    expect(screen.getByText("2 Blätter").nextElementSibling?.contains(list)).toBe(true);
  });

  it.each([
    [
      { measure: "length", direction: "smaller", differenceMm: 3, againstDate: "2026-10-02" },
      "3 mm kürzer als das Blatt vom 02.10.2026.",
    ],
    [
      { measure: "length", direction: "same", differenceMm: 0, againstDate: "2026-10-02" },
      "Gleich lang wie das Blatt vom 02.10.2026.",
    ],
    [
      { measure: "width", direction: "larger", differenceMm: 4, againstDate: "2026-10-02" },
      "4 mm breiter als das Blatt vom 02.10.2026.",
    ],
    [
      { measure: "width", direction: "smaller", differenceMm: 1, againstDate: "2026-10-02" },
      "1 mm schmaler als das Blatt vom 02.10.2026.",
    ],
    [
      { measure: "width", direction: "same", differenceMm: 0, againstDate: "2026-10-02" },
      "Gleich breit wie das Blatt vom 02.10.2026.",
    ],
  ] as const)(
    "US-QS-32 · #1973 the sentence for %j reads as one full sentence ending with a full stop",
    async (comparison, sentence) => {
      compared(comparison);
      show();
      const line = await screen.findByText((text) => text.replaceAll("\u00a0", " ") === sentence);
      expect(line).toBeTruthy();
    },
  );

  it("US-QS-32 · #1973 the line stands on the newest leaf only, not on the older ones", async () => {
    compared(larger, [
      leaf(9, { lengthMm: 40 }),
      leaf(5, { lengthMm: 35 }),
      leaf(2, { lengthMm: 30 }),
    ]);
    show();
    await screen.findByText("3 Blätter");
    expect(screen.getAllByText(/als das Blatt vom/)).toHaveLength(1);
  });

  it("US-WAC-07 without a pair of sizes no comparison is shown, not even a guess (P-08)", async () => {
    server({ "GET /specimens/e1/leaves": () => json(200, view([leaf(9), leaf(2)])) });
    show();
    expect(await screen.findByText("2 Blätter")).toBeTruthy();
    expect(
      screen.queryByText(/als das Blatt vom|Gleich (lang|breit)|Größer als|Kleiner als/),
    ).toBeNull();
  });

  it("US-QS-32 · #1973 with only one measured leaf no comparison line shows", async () => {
    server({
      "GET /specimens/e1/leaves": () => json(200, view([leaf(9, { lengthMm: 40 })])),
    });
    show();
    expect(await screen.findByText("1 Blatt")).toBeTruthy();
    expect(screen.queryByText(/als das Blatt vom/)).toBeNull();
  });

  it("US-ONB-09 US-WAC-07 with the keeper switch off the logged leaves stay readable, without writes (P-12)", async () => {
    const posts = server({ "GET /specimens/e1/leaves": () => json(200, view([leaf(9)])) });
    show(false);
    expect(await screen.findByText("1 Blatt")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Blatt festhalten" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Mit Details" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Blatt entfernen/ })).toBeNull();
    expect(posts).toHaveLength(0);
  });

  it('US-WAC-07 the "Blatt festhalten" button is reachable and usable with the keyboard', async () => {
    const posts = server({
      "GET /specimens/e1/leaves": () => json(200, view([])),
      "POST /specimens/e1/leaves": () => json(201, leaf(3)),
    });
    const user = userEvent.setup();
    show();
    const button = await screen.findByRole("button", { name: "Blatt festhalten" });
    expect(button.tabIndex).toBeGreaterThanOrEqual(0);
    button.focus();
    expect(document.activeElement).toBe(button);
    await user.keyboard("{Enter}");
    expect(posts).toHaveLength(1);
  });

  it("US-WAC-07 the details form sends the sizes in millimetres and the note", async () => {
    const posts = server({
      "GET /specimens/e1/leaves": () => json(200, view([])),
      "POST /specimens/e1/leaves": () =>
        json(201, leaf(3, { lengthMm: 42, widthMm: 11, note: "Fenster" })),
    });
    setViewportWidth(1024);
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole("button", { name: "Mit Details" }));
    await screen.findByRole("dialog");
    await user.type(screen.getByLabelText("Länge (optional)"), "42");
    await user.type(screen.getByLabelText("Breite (optional)"), "11");
    await user.type(screen.getByLabelText("Notiz (optional)"), "Fenster");
    await user.click(screen.getByRole("button", { name: "Blatt sichern" }));
    await vi.waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]?.body).toMatchObject({ lengthMm: 42, widthMm: 11, note: "Fenster" });
  });

  it("US-WAC-07 · SG-FMT-02 · issue 1961 a length with thousands reads as whole millimetres, a decimal one is refused", async () => {
    const posts = server({
      "GET /specimens/e1/leaves": () => json(200, view([])),
      "POST /specimens/e1/leaves": () => json(201, leaf(3, { lengthMm: 1500 })),
    });
    setViewportWidth(1024);
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole("button", { name: "Mit Details" }));
    await screen.findByRole("dialog");
    const length = screen.getByLabelText<HTMLInputElement>("Länge (optional)");
    await user.type(length, "1,5");
    await user.click(screen.getByRole("button", { name: "Blatt sichern" }));
    expect(await screen.findByText(/ganze Zahl von 1 bis 5\.000 mm/)).toBeTruthy();
    expect(posts).toHaveLength(0);
    await user.clear(length);
    await user.type(length, "1500");
    await user.tab();
    expect(length.value).toBe("1.500");
    await user.click(screen.getByRole("button", { name: "Blatt sichern" }));
    await vi.waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]?.body).toMatchObject({ lengthMm: 1500 });
  });
});

const LEAF_ID = "00000000-0000-4000-8000-000000000009";
const REMOVE_ROUTE = `DELETE /specimens/e1/leaves/${LEAF_ID}`;

/** A server that keeps the leaves: DELETE takes one away, POST records a leaf under a new id (what the undo sends). */
function leafServer(start: LeafRow[], extra: Record<string, () => Response> = {}) {
  let leaves = [...start];
  let created = 0;
  return server({
    "GET /specimens/e1/leaves": () => json(200, view(leaves)),
    [REMOVE_ROUTE]: () => {
      leaves = leaves.filter((l) => l.id !== LEAF_ID);
      return json(200, { id: LEAF_ID });
    },
    "POST /specimens/e1/leaves": () => {
      const again = leaf(40 + created++, {
        date: "2026-10-09",
        lengthMm: 40,
        widthMm: 12,
        note: "Fensterung",
      });
      leaves = [again, ...leaves].sort((a, b) => b.date.localeCompare(a.date));
      return json(201, again);
    },
    ...extra,
  });
}
const nine = () => leaf(9, { lengthMm: 40, widthMm: 12, note: "Fensterung" });
const removeNine = (user: ReturnType<typeof userEvent.setup>) =>
  user.click(screen.getByRole("button", { name: "Blatt entfernen: 09.10.2026" }));
const UNDO = "Rückgängig: Blatt vom 09.10.2026";

describe("US-WAC-07 removing a leaf is at once, with the undo in place of its row (issue 2436, SG-FEED-03, SG-SHEET-06)", () => {
  it('US-WAC-07 "Blatt entfernen" deletes the leaf at once: no question, no confirmation button', async () => {
    const posts = leafServer([nine()]);
    const user = userEvent.setup();
    show();
    await screen.findByRole("button", { name: "Blatt entfernen: 09.10.2026" });
    await removeNine(user);
    await vi.waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]).toEqual({
      method: "DELETE",
      path: `/specimens/e1/leaves/${LEAF_ID}`,
      body: undefined,
    });
    expect(screen.queryByText(/Wirklich entfernen/)).toBeNull();
    expect(screen.queryByRole("button", { name: /^Entfernen/ })).toBeNull();
  });

  it('US-WAC-07 the row turns in place into "Blatt vom 09.10.2026 entfernt · Rückgängig" and the count follows', async () => {
    leafServer([nine(), leaf(2, { lengthMm: 30 })]);
    const user = userEvent.setup();
    show(true, true);
    expect(await screen.findByText("2 Blätter")).toBeTruthy();
    await removeNine(user);
    expect(await screen.findByText("1 Blatt")).toBeTruthy();
    const list = screen.getByRole("grid", { name: "Neue Blätter" });
    const rows = within(list).getAllByRole("row");
    // The undo row keeps the place of the removed leaf, the older leaf stands below it.
    expect(rows).toHaveLength(2);
    expect(plain(rows[0]?.textContent)).toContain("Blatt vom 09.10.2026 entfernt · Rückgängig");
    expect(rows[0]?.textContent).not.toContain("Fensterung");
    expect(rows[1]?.textContent).toContain("02.10.2026");
    expect(screen.queryByRole("button", { name: "Blatt entfernen: 09.10.2026" })).toBeNull();
  });

  it("US-WAC-07 the undo takes the focus when the focused button is gone, and its name starts with its visible word (2.5.3)", async () => {
    leafServer([nine()]);
    const user = userEvent.setup();
    show();
    await screen.findByRole("button", { name: "Blatt entfernen: 09.10.2026" });
    await removeNine(user);
    const undo = await screen.findByRole("button", { name: UNDO });
    expect(undo.textContent).toBe("Rückgängig");
    expect(document.activeElement).toBe(undo);
  });

  it("US-WAC-07 the last leaf removed: the log says there is no leaf, and its undo row stays for the window", async () => {
    leafServer([nine()]);
    const user = userEvent.setup();
    show();
    await screen.findByRole("button", { name: "Blatt entfernen: 09.10.2026" });
    await removeNine(user);
    expect(await screen.findByText("Noch kein Blatt erfasst.")).toBeTruthy();
    expect(screen.getByRole("button", { name: UNDO })).toBeTruthy();
  });

  it("US-WAC-07 · P-03 Rückgängig records the leaf again with the same date, sizes and note, and count and comparison follow", async () => {
    const posts = leafServer([nine(), leaf(2, { lengthMm: 30 })]);
    const user = userEvent.setup();
    show();
    await screen.findByRole("button", { name: "Blatt entfernen: 09.10.2026" });
    await removeNine(user);
    await user.click(await screen.findByRole("button", { name: UNDO }));
    await vi.waitFor(() => expect(posts).toHaveLength(2));
    expect(posts[1]).toMatchObject({
      method: "POST",
      path: "/specimens/e1/leaves",
      body: { date: "2026-10-09", lengthMm: 40, widthMm: 12, note: "Fensterung" },
    });
    // The leaf is a new one (new id), so the row is the leaf again and no undo row is left.
    expect(await screen.findByText("2 Blätter")).toBeTruthy();
    expect(await screen.findByRole("button", { name: "Blatt entfernen: 09.10.2026" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Rückgängig/ })).toBeNull();
  });

  it("US-WAC-07 a leaf without sizes and note is recorded again without them (no invented numbers, P-08)", async () => {
    const posts = leafServer([leaf(9)]);
    const user = userEvent.setup();
    show();
    await screen.findByRole("button", { name: "Blatt entfernen: 09.10.2026" });
    await removeNine(user);
    await user.click(await screen.findByRole("button", { name: UNDO }));
    await vi.waitFor(() => expect(posts).toHaveLength(2));
    expect(posts[1]?.body).toEqual({ date: "2026-10-09", timeZone: expect.any(String) });
  });

  it("US-WAC-07 · P-10 a refused undo shows the German text of its code in the row", async () => {
    const posts = leafServer([nine()], {
      "POST /specimens/e1/leaves": () =>
        json(422, { error: { code: "leaf.date_in_future", text: "raw server text" } }),
    });
    const user = userEvent.setup();
    show();
    await screen.findByRole("button", { name: "Blatt entfernen: 09.10.2026" });
    await removeNine(user);
    await user.click(await screen.findByRole("button", { name: UNDO }));
    await vi.waitFor(() => expect(posts).toHaveLength(2));
    const text = await screen.findByText(/Das Datum des Blatts liegt in der Zukunft/);
    const row = text.closest("li");
    expect(row?.textContent).toContain("Blatt vom 09.10.2026 entfernt");
    expect(row?.textContent).not.toContain("raw server text");
  });

  it("US-WAC-07 · P-10 a refused removal keeps the leaf row, shows the refusal and offers no undo", async () => {
    leafServer([nine()], {
      [REMOVE_ROUTE]: () => json(404, { error: { code: "leaf.not_found", text: "raw" } }),
    });
    const user = userEvent.setup();
    show();
    await screen.findByRole("button", { name: "Blatt entfernen: 09.10.2026" });
    await removeNine(user);
    expect(await screen.findByText(/Dieses Blatt gibt es nicht/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Blatt entfernen: 09.10.2026" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Rückgängig/ })).toBeNull();
  });

  it("US-WAC-07 the undo row stays 8 s (UNDO_MS) and then the leaf is gone for good", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      leafServer([nine(), leaf(2)]);
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      show();
      await screen.findByRole("button", { name: "Blatt entfernen: 09.10.2026" });
      await removeNine(user);
      await screen.findByRole("button", { name: UNDO });
      await act(async () => void vi.advanceTimersByTime(7_000));
      expect(screen.queryByRole("button", { name: /^Rückgängig/ })).not.toBeNull();
      await act(async () => void vi.advanceTimersByTime(1_500));
      expect(screen.queryByRole("button", { name: /^Rückgängig/ })).toBeNull();
      expect(screen.queryByText(/Blatt vom 09.10.2026 entfernt/)).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("US-WAC-07 Rückgängig is reachable and usable with the keyboard", async () => {
    const posts = leafServer([nine()]);
    const user = userEvent.setup();
    show();
    await screen.findByRole("button", { name: "Blatt entfernen: 09.10.2026" });
    await removeNine(user);
    const undo = await screen.findByRole("button", { name: UNDO });
    expect(undo.tabIndex).toBeGreaterThanOrEqual(0);
    await user.keyboard("{Enter}");
    await vi.waitFor(() => expect(posts.at(-1)?.method).toBe("POST"));
  });
});

describe("US-QS-03 · P-10 a key conflict of a new leaf can be dismissed", () => {
  const CONFLICT = () =>
    json(409, { error: { code: "idempotency.key_conflict", text: "raw server text" } });
  const postKeys = () =>
    vi
      .mocked(fetch)
      .mock.calls.filter(([, init]) => init?.method === "POST")
      .map(([, init]) => (init?.headers as Record<string, string>)["Idempotency-Key"]);

  it("US-QS-03 · P-10 the quick leaf: 'Hinweis schließen' clears the notice and frees the key for the next leaf", async () => {
    server({
      "GET /specimens/e1/leaves": () => json(200, view([])),
      "POST /specimens/e1/leaves": CONFLICT,
    });
    const user = userEvent.setup();
    show();
    const newLeaf = await screen.findByRole("button", { name: "Blatt festhalten" });
    await user.click(newLeaf);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Deine erste Eingabe ist gesichert.");
    await user.click(within(alert).getByRole("button", { name: "Hinweis schließen" }));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(document.activeElement).toBe(newLeaf);
    await user.click(newLeaf);
    await screen.findByRole("alert");
    const keys = postKeys();
    expect(keys).toHaveLength(2);
    expect(keys[1]).not.toBe(keys[0]);
  });

  it("US-QS-03 · P-10 the details form: 'Hinweis schließen' clears the notice in the form and keeps the input", async () => {
    server({
      "GET /specimens/e1/leaves": () => json(200, view([])),
      "POST /specimens/e1/leaves": CONFLICT,
    });
    setViewportWidth(1024);
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole("button", { name: "Mit Details" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(screen.getByLabelText("Notiz (optional)"), "Fenster");
    await user.click(screen.getByRole("button", { name: "Blatt sichern" }));
    const alert = await within(dialog).findByRole("alert");
    await user.click(within(alert).getByRole("button", { name: "Hinweis schließen" }));
    expect(within(dialog).queryByRole("alert")).toBeNull();
    expect((screen.getByLabelText("Notiz (optional)") as HTMLInputElement).value).toBe("Fenster");
  });
});

describe("US-QS-14 issue 1697 · the leaf log show their shaped skeleton once", () => {
  it("US-QS-14 issue 1697 · a slow load shows one status with the loading text, and nothing before the delay", () =>
    expectOneLoadingStatus(<LeafLogSkeleton label={table["loading"]} />, table["loading"]));
});

describe("US-QS-15 SG-TYPE-05 the sizes of a leaf break only between their parts (issue 2675)", () => {
  it("US-QS-15 at 360 px the length and the width are one part each, also the unknown ones", async () => {
    setViewportWidth(360);
    server({
      "GET /specimens/e1/leaves": () =>
        json(
          200,
          view([
            leaf(9, { lengthMm: 40, widthMm: 12 }),
            leaf(2, { lengthMm: null, widthMm: null }),
          ]),
        ),
    });
    show(true, true);
    const list = await screen.findByRole("grid", { name: "Neue Blätter" });
    const [first, second] = within(list).getAllByRole("row");
    expectWholeParts(first as HTMLElement, ["Länge 40 mm ·", "Breite 12 mm"]);
    expectWholeParts(second as HTMLElement, ["Länge unbekannt ·", "Breite unbekannt"]);
  });
});

describe("US-QS-30 removing a leaf and its undo need a connection (US-WAC-07)", () => {
  afterEach(() => {
    goOnline();
    vi.restoreAllMocks();
  });

  it("US-QS-30 · offline 'Blatt entfernen' and its 'Rückgängig' say why and send nothing", async () => {
    const posts = leafServer([nine()]);
    const user = userEvent.setup();
    show();
    const remove = await screen.findByRole("button", { name: "Blatt entfernen: 09.10.2026" });
    goOffline();
    expectInactiveOffline(remove);
    await user.click(remove);
    expect(posts).toEqual([]);
    goOnline();
    await user.click(remove);
    const undo = await screen.findByRole("button", { name: UNDO });
    goOffline();
    expectInactiveOffline(undo);
    await user.click(undo);
    expect(posts.map((p) => p.method)).toEqual(["DELETE"]);
  });
});
