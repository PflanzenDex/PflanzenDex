// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "../../../shared/data";
import { AnnouncerProvider } from "../../../shared/platform/announcer/announcer";
import { WateringList } from "./watering-list";
import { firstHeld, membersOf } from "./use-due-write";
import { hasErrorMark } from "@/shared/testing/refusal-mark";

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const token = async () => "tok";
/** What the announcer says (its polite live region, `sr-only`). */
const announced = () =>
  document.querySelector<HTMLElement>('.sr-only[aria-live="polite"]')?.textContent ?? "";

const plant = (over: Record<string, unknown>) => ({
  specimenId: "s1",
  name: "Ficus",
  marker: null,
  speciesName: "Ficus",
  photo: null,
  intervalDays: 7,
  lastWateredOn: "2026-10-03",
  daysSince: 7,
  inDays: 0,
  ...over,
});
const overdue = plant({ specimenId: "s1", name: "Ficus", daysSince: 9, inDays: -2 });
const today = plant({
  specimenId: "s2",
  name: "Aloe",
  intervalDays: 14,
  lastWateredOn: null,
  daysSince: 14,
  inDays: 0,
});
const later = plant({
  specimenId: "s3",
  name: "Zamie",
  intervalDays: 7,
  lastWateredOn: "2026-10-09",
  daysSince: 1,
  inDays: 6,
});
const named = plant({
  specimenId: "s4",
  name: "Monstera",
  marker: "Monty",
  speciesName: "Monstera",
  intervalDays: 14,
  lastWateredOn: "2026-09-24",
  daysSince: 16,
  inDays: -2,
});

type Row = Record<string, unknown>;
const idOf = (d: Row) => d["specimenId"] as string;

/** The days ahead the API lists (WL-2): a plant that is further out is not in the answer. */
const AHEAD = 7;

/**
 * The server: the plan up to 7 days ahead like `GET /watering/plan` (WL-2), the write (a watered plant is a whole interval away)
 * and the undo (it is as before). `made` names the plants whose entry the write newly made (all by default); `stored` answers
 * like an answer stored before the field `createdSpecimenIds` existed, with the count only.
 */
function fakeServer(
  initial: Row[],
  opts: { made?: string[]; stored?: number; removed?: number } = {},
) {
  let rows = initial;
  const posts: { specimenIds: string[]; timeZone: string }[] = [];
  const undos: { specimenIds: string[]; date?: string }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const path = new URL(String(url)).pathname;
      const body = init?.body ? (JSON.parse(String(init.body)) as never) : null;
      if (path === "/watering" && init?.method === "POST" && body) {
        const sent = body as { specimenIds: string[]; timeZone: string };
        posts.push(sent);
        rows = rows.map((d) =>
          sent.specimenIds.includes(idOf(d))
            ? { ...d, lastWateredOn: "2026-10-10", daysSince: 0, inDays: d["intervalDays"] }
            : d,
        );
        const made = opts.made ?? sent.specimenIds;
        const answer =
          opts.stored === undefined
            ? { created: made.length, createdSpecimenIds: made }
            : { created: opts.stored };
        return response(200, { date: "2026-10-10", ...answer });
      }
      if (path === "/watering/unwater" && body) {
        const sent = body as { specimenIds: string[]; date?: string };
        undos.push(sent);
        rows = initial;
        return response(200, {
          date: "2026-10-10",
          specimens: sent.specimenIds,
          removed: opts.removed ?? sent.specimenIds.length,
        });
      }
      // The light list of the plants due now: the count of a tile and of the app icon reads this, not the plan (US-QS-18).
      if (path === "/watering/due")
        return response(200, { due: rows.filter((d) => (d["inDays"] as number) <= 0) });
      return path === "/watering/plan"
        ? response(200, { rows: rows.filter((d) => (d["inDays"] as number) <= AHEAD) })
        : response(404, {});
    }),
  );
  return Object.assign(posts, { undos });
}

const back = vi.fn();
/** The address, so that a test sees where a step led. */
function Where() {
  return (
    <span hidden data-testid="where">{`${useLocation().pathname}${useLocation().search}`}</span>
  );
}
const show = (framed = false) =>
  render(
    <AnnouncerProvider>
      <QueryClientProvider client={createQueryClient()}>
        <MemoryRouter initialEntries={["/today/watering"]}>
          <WateringList
            api="http://api"
            token={token}
            {...(framed
              ? { frame: { title: "Gießen", back: { label: "Zurück zu Heute", onBack: back } } }
              : {})}
          />
          <Where />
        </MemoryRouter>
      </QueryClientProvider>
    </AnnouncerProvider>,
  );
/** The text of a heading with its no-break spaces as plain ones (SG-TYPE-07). */
const plain = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\u00a0/g, " ");
const button = (name: string | RegExp) => screen.findByRole("button", { name });
const rowOf = (title: string) =>
  screen.getByText(title, { selector: "p, span, h3" }).closest("[data-object-row]") as HTMLElement;

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  back.mockReset();
});

describe("US-MON-05 WL-2 the groups of the page Gießen", () => {
  it("US-MON-05 WL-2 shows Überfällig, Heute and Später in this order, each with its plants and a count", async () => {
    fakeServer([later, today, overdue]);
    show();
    await screen.findByText("Ficus");
    const headings = screen.getAllByRole("heading", { level: 2 }).map(plain);
    expect(headings).toEqual(["Überfällig · 1 Pflanze", "Heute · 1 Pflanze", "Später · 1 Pflanze"]);
    const lists = screen.getAllByRole("grid", { name: "Pflanzen mit Gießintervall" });
    expect(lists.map((l) => within(l).getAllByRole("row").length)).toEqual([1, 1, 1]);
    expect(within(lists[0] as HTMLElement).getByText("Ficus")).toBeTruthy();
    expect(within(lists[1] as HTMLElement).getByText("Aloe")).toBeTruthy();
    expect(within(lists[2] as HTMLElement).getByText("Zamie")).toBeTruthy();
  });

  it("US-MON-05 WL-2 a group without a plant is not shown", async () => {
    fakeServer([plant({ specimenId: "soon", name: "Kaktus", intervalDays: 7, inDays: 3 })]);
    show();
    await screen.findByText("Kaktus");
    expect(screen.getAllByRole("heading", { level: 2 }).map(plain)).toEqual(["Später · 1 Pflanze"]);
  });

  it("US-MON-05 WL-2 Später lists the plants of the next 7 days; a plant that is further out is not in the page", async () => {
    const days = (id: string, name: string, inDays: number) =>
      plant({ specimenId: id, name, intervalDays: 14, inDays });
    fakeServer([days("a", "Aloe", 1), days("b", "Efeu", 7), days("c", "Kaktus", 8)]);
    show();
    await screen.findByText("Aloe");
    expect(screen.getAllByRole("heading", { level: 2 }).map(plain)).toEqual([
      "Später · 2 Pflanzen",
    ]);
    expect(screen.getByText("Efeu")).toBeTruthy();
    expect(screen.queryByText("Kaktus")).toBeNull();
  });

  it("US-MON-05 WL-2 P-10 a plant with a long interval leaves the list when its result is gone, and the write was announced", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    fakeServer([overdue, today]);
    show();
    fireEvent.click(await button("Gießen eintragen bei Aloe"));
    await button("Rückgängig: Gießen bei Aloe");
    expect(announced()).toBe("Aloe als gegossen eingetragen.");
    act(() => vi.advanceTimersByTime(8000));
    await vi.waitFor(() => expect(screen.queryByText("Aloe")).toBeNull());
    const headings = (await screen.findAllByRole("heading", { level: 2 })).map(plain);
    expect(headings).toEqual(["Überfällig · 1 Pflanze"]);
  });
});

describe("US-MON-05 WL-3 the row of a plant", () => {
  it("US-MON-05 WL-3 one meta line names the last watering and the interval; a never watered plant says so", async () => {
    fakeServer([overdue, today]);
    show();
    await screen.findByText("Ficus");
    expect(plain(rowOf("Ficus"))).toContain("Zuletzt vor 9 Tagen · alle 7 Tage");
    expect(plain(rowOf("Aloe"))).toContain("Noch nie gegossen · alle 14 Tage");
  });

  it("US-MON-05 WL-3 a plant with an own name has it as the title and the species leads the meta line", async () => {
    fakeServer([named]);
    show();
    expect(await screen.findByText("Monty")).toBeTruthy();
    expect(plain(rowOf("Monty"))).toContain("Monstera · Zuletzt vor 16 Tagen · alle 14 Tage");
    expect(screen.getByRole("button", { name: "Gießen eintragen bei Monty" })).toBeTruthy();
  });

  it("US-MON-05 WL-3 issue 1873 the row button reads 'Gießen eintragen' and its name starts with that text", async () => {
    fakeServer([overdue]);
    show();
    const water = await screen.findByRole("button", { name: "Gießen eintragen bei Ficus" });
    expect(water.textContent).toBe("Gießen eintragen");
  });

  it("US-MON-05 WL-3 SG-PHOTO-02 a plant without a photo has the drawn placeholder as its thumbnail", async () => {
    fakeServer([overdue]);
    show();
    await screen.findByText("Ficus");
    const row = rowOf("Ficus");
    expect(row.querySelector("img")).toBeNull();
    expect(row.querySelector("svg")).toBeTruthy();
  });

  it("US-QS-32 · SG-TYPE-06 a species without a German name stands in italics, as the title and on the meta line", async () => {
    const latin = { speciesName: "Aloe arborescens", speciesLatinName: "Aloe arborescens" };
    fakeServer([
      plant({ ...latin, specimenId: "s5", name: "Aloe arborescens" }),
      plant({ ...latin, specimenId: "s6", name: "Aloe arborescens", marker: "Ableger" }),
    ]);
    show();
    await screen.findByText("Ableger");
    const names = screen.getAllByText("Aloe arborescens");
    expect(names.map((n) => n.tagName)).toEqual(["I", "I"]);
  });

  it("US-MON-05 WL-3 F-0076 the row has exactly one button, no checkbox and no disabled instruction", async () => {
    fakeServer([overdue, today]);
    show();
    await screen.findByText("Ficus");
    expect(within(rowOf("Ficus")).getAllByRole("button")).toHaveLength(1);
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByText(/Mehrere markieren/)).toBeNull();
    expect(screen.queryByRole("button", { name: /Auswählen|Mehrere auswählen/ })).toBeNull();
    for (const b of screen.getAllByRole("button"))
      expect(b.getAttribute("aria-disabled")).toBeNull();
  });
});

describe("US-MON-05 WL-4 one plant", () => {
  it("US-MON-05 WL-4 the button writes the watering of that plant at once; the row stays with its result and its undo", async () => {
    const posts = fakeServer([overdue, today]);
    const user = userEvent.setup();
    show();
    await user.click(await button("Gießen eintragen bei Ficus"));
    const undo = await button("Rückgängig: Gießen bei Ficus");
    expect(posts).toHaveLength(1);
    expect(posts[0]?.specimenIds).toEqual(["s1"]);
    expect(posts[0]?.timeZone).toBeTruthy();
    expect(undo.closest("p")?.textContent).toBe("Gegossen · Rückgängig");
    expect(screen.getByText("Ficus")).toBeTruthy();
    expect(announced()).toBe("Ficus als gegossen eingetragen.");
  });

  it("US-MON-05 WL-4 SG-FEED-05 the row keeps its place: its neighbours do not move while the result stands", async () => {
    fakeServer([overdue, today]);
    const user = userEvent.setup();
    show();
    await user.click(await button("Gießen eintragen bei Ficus"));
    await button("Rückgängig: Gießen bei Ficus");
    const items = screen.getAllByRole("row").map((li) => li.textContent);
    expect(items[0]).toContain("Ficus");
    expect(items[1]).toContain("Aloe");
  });

  it("US-MON-05 WL-4 the focus goes to the undo when the button turns into the result", async () => {
    fakeServer([overdue, today]);
    const user = userEvent.setup();
    show();
    await user.click(await button("Gießen eintragen bei Ficus"));
    const undo = await button("Rückgängig: Gießen bei Ficus");
    expect(document.activeElement).toBe(undo);
  });

  it("US-MON-05 WL-7 the result is gone after 8 s and the plant stands under Später; the rows below move up", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    fakeServer([overdue, today]);
    show();
    fireEvent.click(await button("Gießen eintragen bei Ficus"));
    await button("Rückgängig: Gießen bei Ficus");
    act(() => vi.advanceTimersByTime(8000));
    expect(screen.queryByRole("button", { name: /^Rückgängig/ })).toBeNull();
    const headings = (await screen.findAllByRole("heading", { level: 2 })).map(plain);
    expect(headings).toEqual(["Heute · 1 Pflanze", "Später · 1 Pflanze"]);
  });
});

describe("US-MON-05 WL-5 WL-6 all due plants", () => {
  it("US-MON-05 WL-5 'Alle n eintragen' shows from two due plants and counts Überfällig and Heute, not Später", async () => {
    fakeServer([overdue, today, later]);
    show();
    expect(await button("Alle 2 eintragen")).toBeTruthy();
  });

  it("US-MON-05 WL-5 with fewer than two due plants there is no 'Alle n eintragen'", async () => {
    fakeServer([overdue, later]);
    show();
    await screen.findByText("Ficus");
    expect(screen.queryByRole("button", { name: /^Alle \d+ eintragen$/ })).toBeNull();
  });

  it("US-MON-05 WL-5 one write enters all due plants and not the plants of Später", async () => {
    const posts = fakeServer([overdue, today, later]);
    const user = userEvent.setup();
    show();
    await user.click(await button("Alle 2 eintragen"));
    await screen.findByRole("button", { name: "Rückgängig: Gießen bei 2 Pflanzen" });
    expect(posts).toHaveLength(1);
    expect(posts[0]?.specimenIds).toEqual(["s1", "s2"]);
  });

  it("US-MON-05 WL-6 one result line 'n gegossen · Rückgängig' stands where the first plant stood, and it is announced", async () => {
    fakeServer([overdue, today, later]);
    const user = userEvent.setup();
    show();
    await user.click(await button("Alle 2 eintragen"));
    const undo = await screen.findByRole("button", { name: "Rückgängig: Gießen bei 2 Pflanzen" });
    expect(undo.closest("p")?.textContent).toBe("2 gegossen · Rückgängig");
    expect(announced()).toBe("2 Pflanzen als gegossen eingetragen.");
    // The written plants have no rows of their own while the line stands; the plant of Später stays.
    expect(screen.queryByText("Ficus")).toBeNull();
    expect(screen.getByText("Zamie")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Alle \d+ eintragen$/ })).toBeNull();
  });

  it("US-MON-05 WL-6 the focus goes to the undo of the result line when the action leaves the bar", async () => {
    fakeServer([overdue, today]);
    const user = userEvent.setup();
    show();
    await user.click(await button("Alle 2 eintragen"));
    const undo = await screen.findByRole("button", { name: "Rückgängig: Gießen bei 2 Pflanzen" });
    expect(document.activeElement).toBe(undo);
  });
});

describe("US-QS-32 WL-6 UW-8 a bulk write where some plants had an entry already", () => {
  const undoName = /^Rückgängig/;
  const bulk = async (user: ReturnType<typeof userEvent.setup>, count: number) => {
    show();
    await user.click(await button(`Alle ${count} eintragen`));
  };

  it("US-QS-32 the line counts the new entries only, and its undo takes back exactly those", async () => {
    const posts = fakeServer([overdue, named, today], { made: ["s2", "s4"] });
    const user = userEvent.setup();
    await bulk(user, 3);
    const undo = await screen.findByRole("button", { name: "Rückgängig: Gießen bei 2 Pflanzen" });
    expect(undo.closest("p")?.textContent).toBe("2 gegossen · Rückgängig");
    expect(announced()).toBe("2 Pflanzen als gegossen eingetragen.");
    // Ficus had its entry already: it is not held, and the reloaded list shows it as watered (under Später).
    expect(await screen.findByText("Ficus")).toBeTruthy();
    await user.click(undo);
    await vi.waitFor(() => expect(posts.undos).toHaveLength(1));
    expect([...(posts.undos[0]?.specimenIds ?? [])].sort()).toEqual(["s2", "s4"]);
  });

  it("US-QS-32 exactly one new entry reads as one plant: its row with 'Gegossen' and its undo alone", async () => {
    const posts = fakeServer([overdue, today], { made: ["s2"] });
    const user = userEvent.setup();
    await bulk(user, 2);
    const undo = await screen.findByRole("button", { name: "Rückgängig: Gießen bei Aloe" });
    expect(undo.closest("p")?.textContent).toBe("Gegossen · Rückgängig");
    expect(announced()).toBe("Aloe als gegossen eingetragen.");
    await user.click(undo);
    await vi.waitFor(() => expect(posts.undos.map((u) => u.specimenIds)).toEqual([["s2"]]));
  });

  it("US-QS-32 no new entry: the write is announced and there is nothing to undo", async () => {
    fakeServer([overdue, today], { made: [] });
    await bulk(userEvent.setup(), 2);
    await vi.waitFor(() => expect(announced()).toBe("Als gegossen eingetragen."));
    expect(screen.queryByRole("button", { name: undoName })).toBeNull();
  });

  it("US-QS-32 a stored answer without the list offers the undo only when it made every entry", async () => {
    fakeServer([overdue, today], { stored: 1 });
    await bulk(userEvent.setup(), 2);
    await vi.waitFor(() => expect(announced()).toBe("Als gegossen eingetragen."));
    expect(screen.queryByRole("button", { name: undoName })).toBeNull();
  });

  it("US-QS-32 a stored answer without the list and every entry new: the undo takes all of them", async () => {
    const posts = fakeServer([overdue, today], { stored: 2 });
    const user = userEvent.setup();
    await bulk(user, 2);
    await user.click(
      await screen.findByRole("button", { name: "Rückgängig: Gießen bei 2 Pflanzen" }),
    );
    await vi.waitFor(() => expect(posts.undos.map((u) => u.specimenIds)).toEqual([["s1", "s2"]]));
  });
});

describe("US-MON-05 WL-7 UW-1 UW-8 the undo in place", () => {
  it("US-MON-05 WL-7 'Rückgängig' takes one plant back through the undo route, with the day of the write; the plant is due again", async () => {
    const posts = fakeServer([overdue, today]);
    const user = userEvent.setup();
    show();
    await user.click(await button("Gießen eintragen bei Ficus"));
    await user.click(await button("Rückgängig: Gießen bei Ficus"));
    await button("Gießen eintragen bei Ficus");
    expect(posts.undos).toEqual([
      { specimenIds: ["s1"], date: "2026-10-10", timeZone: expect.any(String) },
    ]);
    expect(announced()).toBe("Rückgängig gemacht.");
    expect(screen.getAllByRole("heading", { level: 2 })[0]).toSatisfy(
      (h: Element) => plain(h) === "Überfällig · 1 Pflanze",
    );
  });

  it("US-MON-05 WL-7 UW-1 'Rückgängig' of the result line takes all written plants back in one request", async () => {
    const posts = fakeServer([overdue, today, later]);
    const user = userEvent.setup();
    show();
    await user.click(await button("Alle 2 eintragen"));
    await user.click(
      await screen.findByRole("button", { name: "Rückgängig: Gießen bei 2 Pflanzen" }),
    );
    await button("Alle 2 eintragen");
    expect(posts.undos.map((u) => u.specimenIds)).toEqual([["s1", "s2"]]);
  });

  it("US-MON-05 WL-7 after the undo the first plant that is due again takes the focus", async () => {
    fakeServer([overdue, today]);
    const user = userEvent.setup();
    show();
    await user.click(await button("Gießen eintragen bei Ficus"));
    await user.click(await button("Rückgängig: Gießen bei Ficus"));
    const again = await button("Gießen eintragen bei Ficus");
    await vi.waitFor(() => expect(document.activeElement).toBe(again));
  });

  it("US-MON-05 WL-7 the focus waits for the reloaded list and lands on the plant when its row is due again", async () => {
    fakeServer([overdue, today]);
    const base = globalThis.fetch;
    let undone = false;
    let open: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      open = resolve;
    });
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (url, init) => {
        const path = new URL(String(url)).pathname;
        const r = await base(url, init);
        if (path === "/watering/unwater") undone = true;
        else if (path === "/watering/plan" && undone) await gate;
        return r;
      }),
    );
    const user = userEvent.setup();
    show();
    await user.click(await button("Gießen eintragen bei Ficus"));
    await user.click(await button("Rückgängig: Gießen bei Ficus"));
    await vi.waitFor(() => expect(undone).toBe(true));
    // The list still shows the watered plant under Später: no row to focus yet.
    expect(document.activeElement).not.toBe(
      screen.getByRole("button", { name: "Gießen eintragen bei Ficus" }),
    );
    open();
    await vi.waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole("button", { name: "Gießen eintragen bei Ficus" }),
      ),
    );
  });

  it("US-MON-05 WL-7 the first plant of an undone group is the one with the lowest list index, whatever the order of the hold", () => {
    const held = (key: string, index: number) =>
      ({
        key,
        group: "bulk:1",
        item: overdue,
        index,
        result: "Gegossen",
        undoable: false,
      }) as const;
    expect(firstHeld([held("s3", 2), held("s1", 0), held("s2", 1)])?.key).toBe("s1");
    expect(firstHeld([held("s2", 1)])?.key).toBe("s2");
    expect(firstHeld([])).toBeUndefined();
    expect(membersOf([held("s3", 2), held("s1", 0), held("s2", 1)], "bulk:1")).toEqual({
      specimenIds: ["s3", "s1", "s2"],
      first: "s1",
    });
    expect(membersOf([held("s1", 0)], "bulk:2")).toEqual({ specimenIds: [], first: undefined });
  });

  it("US-MON-05 WL-7 UW-8 a plant that was entered before has no undo: its entry is never removed", async () => {
    fakeServer([overdue, today], { made: [] });
    const user = userEvent.setup();
    show();
    await user.click(await button("Gießen eintragen bei Ficus"));
    await vi.waitFor(() => expect(announced()).toBe("Als gegossen eingetragen."));
    expect(screen.queryByRole("button", { name: /^Rückgängig/ })).toBeNull();
  });

  it("US-MON-05 WL-7 the undo says honestly when nothing was left to remove", async () => {
    fakeServer([overdue, today], { removed: 0 });
    const user = userEvent.setup();
    show();
    await user.click(await button("Gießen eintragen bei Ficus"));
    await user.click(await button("Rückgängig: Gießen bei Ficus"));
    await vi.waitFor(() =>
      expect(announced()).toBe("Nichts mehr rückgängig zu machen – der Eintrag ist schon weg."),
    );
  });

  it("US-MON-05 WL-7 P-10 a refused undo shows its German text at the page and keeps the line", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (url, init) => {
        const path = new URL(String(url)).pathname;
        if (path === "/watering" && init?.method === "POST")
          return response(200, { date: "2026-10-10", created: 1 });
        if (path === "/watering/unwater")
          return response(404, {
            error: { code: "specimen.not_found", text: "Diese Pflanze gibt es nicht." },
          });
        return response(200, { rows: [overdue, today] });
      }),
    );
    const user = userEvent.setup();
    show();
    await user.click(await button("Gießen eintragen bei Ficus"));
    await user.click(await button("Rückgängig: Gießen bei Ficus"));
    expect((await screen.findByRole("alert")).textContent).toBe("Diese Pflanze gibt es nicht.");
    expect(screen.getByRole("button", { name: "Rückgängig: Gießen bei Ficus" })).toBeTruthy();
  });

  it("US-MON-05 · US-QS-32 · SG-STATE-03 · P-10 a refused write shows the error card with its mark and keeps the list", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (_url, init) =>
        init?.method === "POST"
          ? response(404, {
              error: { code: "specimen.not_found", text: "Diese Pflanze gibt es nicht." },
            })
          : response(200, { rows: [overdue] }),
      ),
    );
    const user = userEvent.setup();
    show();
    await user.click(await button("Gießen eintragen bei Ficus"));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("Diese Pflanze gibt es nicht.");
    expect(hasErrorMark(alert)).toBe(true);
    expect(screen.getByText("Ficus")).toBeTruthy();
  });
});

describe("US-MON-05 WL-8 F-0025 the empty page", () => {
  it("US-MON-05 WL-8 F-0025 with no plant in the next 7 days or without an interval the page shows the empty state with its title, its line and the way to enter an interval", async () => {
    fakeServer([]);
    const user = userEvent.setup();
    show();
    const title = await screen.findByRole("heading", {
      level: 2,
      name: "7 Tage lang nichts fällig",
    });
    expect(title).toBeTruthy();
    expect(screen.getByText("Pflanzen ohne Gießintervall fehlen hier.")).toBeTruthy();
    expect(screen.queryByText(/In den nächsten 7 Tagen/)).toBeNull();
    await user.click(screen.getByRole("button", { name: "Gießintervall eintragen" }));
    expect(screen.getByTestId("where").textContent).toBe("/collection?view=species");
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("US-MON-05 WL-8 the framed empty page keeps the title Gießen as its one h1 and draws the state below it as an h2", async () => {
    fakeServer([]);
    show(true);
    expect((await screen.findByRole("heading", { level: 2 })).textContent).toBe(
      "7 Tage lang nichts fällig",
    );
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Gießen");
  });
});

describe("US-MON-05 WL-1 WL-5 the frame of the page", () => {
  it("US-MON-05 WL-1 the framed page has the title as its one h1 and the chevron to Heute", async () => {
    fakeServer([overdue]);
    const user = userEvent.setup();
    show(true);
    expect((await screen.findByRole("heading", { level: 1 })).textContent).toBe("Gießen");
    await user.click(screen.getByRole("button", { name: /Zurück zu Heute/ }));
    expect(back).toHaveBeenCalledTimes(1);
  });

  it("US-MON-05 WL-5 the action 'Alle n eintragen' stands in the header of the page, beside the title", async () => {
    fakeServer([overdue, today]);
    show(true);
    const action = await button("Alle 2 eintragen");
    const header = screen.getByRole("heading", { level: 1 }).closest("[data-page-header]");
    expect(header?.contains(action)).toBe(true);
  });
});

describe("US-QS-14 issue 1697 · the page shows its shaped skeleton once", () => {
  it("US-QS-14 a slow page shows one status with its loading text, then its rows", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((done) => {
      release = done;
    });
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () => {
        await gate;
        return response(200, { rows: [overdue] });
      }),
    );
    show();
    expect(await screen.findByRole("status")).toBeTruthy();
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(screen.getByRole("status").textContent).toContain("Gießliste wird geladen …");
    release();
    expect(await screen.findByText("Ficus")).toBeTruthy();
    expect(screen.queryByText("Gießliste wird geladen …")).toBeNull();
  });

  it("US-QS-14 a failed load says so with a retry (P-10)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () =>
        response(500, { error: { code: "internal", text: "Das hat nicht geklappt." } }),
      ),
    );
    show();
    expect(await screen.findByText(/Das hat nicht geklappt/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Erneut versuchen/ })).toBeTruthy();
  });
});

describe("US-QS-18 the due count of the plan", () => {
  it("US-QS-18 the count of a tile is the number of plants due now, not the plants of Später", async () => {
    fakeServer([overdue, today, later]);
    const seen: (number | undefined)[] = [];
    render(
      <QueryClientProvider client={createQueryClient()}>
        <WateringList
          api="http://api"
          token={token}
          count={(due) => {
            seen.push(due.count);
            return <span>{`${due.count ?? "?"} fällig`}</span>;
          }}
        />
      </QueryClientProvider>,
    );
    expect(await screen.findByText("2 fällig")).toBeTruthy();
    const paths = vi.mocked(fetch).mock.calls.map(([url]) => new URL(String(url)).pathname);
    expect(paths).toContain("/watering/due");
    expect(paths).not.toContain("/watering/plan");
  });
});
