// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider } from "@tanstack/react-query";
import {
  MemoryRouter,
  useLocation,
  useNavigate,
  useNavigationType,
  type InitialEntry,
} from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "../../../shared/data";
import { AnnouncerProvider } from "../../../shared/platform/announcer/announcer";
import { setViewportWidth } from "@/shared/testing/viewport-mock";
import {
  finger,
  setReducedMotion,
  sizeRows,
} from "@/shared/patterns/elements/swipe-row/swipe-row.test-helpers";
import { hasOwnBorder, isTinted } from "@/shared/ui/button.roles";
import {
  LayerHost,
  LayerOpener,
  LayerSheet,
} from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { WateringList } from "./watering-list";

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const token = async () => "tok";
/** The result line on the page; the announcer's copy is hidden (`sr-only`) and is not matched. */
const resultLine = (text: string) => screen.getByText(text, { ignore: ".sr-only" });
/** What the announcer says (its polite live region, `sr-only`). */
const announced = () =>
  document.querySelector<HTMLElement>('.sr-only[aria-live="polite"]')?.textContent ?? "";
const ficus = {
  specimenId: "s1",
  name: "Ficus",
  intervalDays: 7,
  lastWateredOn: "2026-10-03",
  daysSince: 7,
};
const aloe = {
  specimenId: "s2",
  name: "Aloe",
  intervalDays: 14,
  lastWateredOn: null,
  daysSince: 14,
};

function fakeServer(initial: unknown[]) {
  let due = initial;
  const posts: { specimenIds: string[]; timeZone: string }[] = [];
  const undos: string[][] = [];
  const idOf = (d: unknown) => (d as { specimenId: string }).specimenId;
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url, init) => {
      const path = new URL(String(url)).pathname;
      const body = init?.body
        ? (JSON.parse(String(init.body)) as { specimenIds: string[]; timeZone: string })
        : null;
      if (path === "/watering" && init?.method === "POST" && body) {
        posts.push(body);
        due = due.filter((d) => !body.specimenIds.includes(idOf(d)));
        return response(200, { date: "2026-10-10", created: body.specimenIds.length });
      }
      if (path === "/watering/unwater" && body) {
        undos.push(body.specimenIds);
        const back = initial.filter(
          (d) => body.specimenIds.includes(idOf(d)) && !due.some((x) => idOf(x) === idOf(d)),
        );
        due = [...due, ...back];
        return response(200, { date: "2026-10-10", specimens: body.specimenIds, removed: 1 });
      }
      return path === "/watering/due" ? response(200, { due }) : response(404, {});
    }),
  );
  return Object.assign(posts, { undos });
}

/**
 * The address and the way the router got there, and a Back button: the layer "Gießen" sits at `?sheet=watering`. Both are
 * `hidden`, so the queries of the tests by role do not see them.
 */
function Probe() {
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <span hidden data-testid="where">{`${useNavigationType()} ${location.search}`}</span>
      <span hidden data-testid="path">
        {location.pathname}
      </span>
      <span hidden data-testid="state">
        {JSON.stringify(location.state)}
      </span>
      <button hidden data-testid="back" type="button" onClick={() => void navigate(-1)} />
    </>
  );
}
const back = () => fireEvent.click(screen.getByTestId("back"));
const where = () => screen.getByTestId("where").textContent;
const path = () => screen.getByTestId("path").textContent;
const stateText = () => screen.getByTestId("state").textContent ?? "";

// The app shell mounts the announcer above the page; the result line is said through it (US-QS-32).
const show = (entries: InitialEntry[] = ["/heute?sheet=watering"]) =>
  render(
    <AnnouncerProvider>
      <QueryClientProvider client={createQueryClient()}>
        <MemoryRouter initialEntries={entries}>
          <WateringList api="http://api" token={token} />
          <Probe />
        </MemoryRouter>
      </QueryClientProvider>
    </AnnouncerProvider>,
  );
// jsdom has no layout and the global setup answers "reduce motion" with yes: the swipe tests set both themselves.
beforeEach(() => {
  sizeRows(300);
  setReducedMotion(false);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  window.history.replaceState(null, "");
  setViewportWidth(360);
});

describe("US-MON-05 watering list", () => {
  it("US-MON-05 lists the due plants with the last watering, the interval and 'noch nie' without an entry", async () => {
    fakeServer([ficus, aloe]);
    show();
    expect(
      await screen.findByText(/zuletzt vor 7 Tagen gegossen, Intervall alle 7 Tage/),
    ).toBeTruthy();
    expect(
      screen.getByText(/noch nie als gegossen eingetragen, Intervall alle 14 Tage/),
    ).toBeTruthy();
  });

  it("US-MON-05 · US-QS-32 · issue 2240 the empty list is its line only, with no link or button", async () => {
    fakeServer([]);
    show();
    expect(await screen.findByText(/^Heute nichts zu gießen\.$/)).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("US-QS-32 · US-QS-18 the bulk button shows only from two marks and reads '2 eintragen'; below two the hint is text, not a button", async () => {
    fakeServer([ficus, aloe]);
    const user = userEvent.setup();
    show();
    const bulk = () => screen.queryByRole("button", { name: /^\d+ eintragen$/ });
    const hint = "Mehrere markieren, dann gemeinsam eintragen";
    await user.click(await screen.findByRole("button", { name: "Mehrere auswählen" }));
    expect(screen.queryByRole("button", { name: /als gegossen eintragen/ })).toBeNull();
    expect(bulk()).toBeNull();
    expect(screen.getByText(hint).tagName).toBe("P");
    await user.click(screen.getByRole("checkbox", { name: /Ficus/ }));
    expect(bulk()).toBeNull();
    expect(screen.getByText(hint)).toBeTruthy();
    await user.click(screen.getByRole("checkbox", { name: /Aloe/ }));
    expect(screen.getByRole("button", { name: "2 eintragen" })).toBeTruthy();
    expect(screen.queryByText(hint)).toBeNull();
  });

  it("US-MON-05 'Gegossen' writes today's entry for that plant; the row stays in its place with its undo", async () => {
    const posts = fakeServer([ficus, aloe]);
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole("button", { name: "Ficus als gegossen eintragen" }));
    await screen.findByRole("button", { name: "Rückgängig: Ficus" });
    expect(posts).toHaveLength(1);
    expect(posts[0]?.specimenIds).toEqual(["s1"]);
    expect(posts[0]?.timeZone).toBeTruthy();
    expect(screen.getByText("Ficus")).toBeTruthy();
    expect(announced()).toBe("Gegossen");
  });

  it("US-QS-32 'Rückgängig' takes the plant back with one request to the undo route; the plant is due again", async () => {
    const posts = fakeServer([ficus, aloe]);
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole("button", { name: "Ficus als gegossen eintragen" }));
    await user.click(await screen.findByRole("button", { name: "Rückgängig: Ficus" }));
    await screen.findByRole("button", { name: "Ficus als gegossen eintragen" });
    expect(posts.undos).toEqual([["s1"]]);
    expect(announced()).toBe("Rückgängig gemacht.");
  });

  it("US-QS-32 the held row is gone after 8 s without a tap; the list then shows its empty line", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      fakeServer([ficus]);
      show();
      fireEvent.click(await screen.findByRole("button", { name: "Ficus als gegossen eintragen" }));
      await screen.findByRole("button", { name: "Rückgängig: Ficus" });
      act(() => vi.advanceTimersByTime(8000));
      expect(screen.queryByRole("button", { name: "Rückgängig: Ficus" })).toBeNull();
      await screen.findByText(/^Heute nichts zu gießen\./);
    } finally {
      vi.useRealTimers();
    }
  });

  it("US-QS-32 · F-0075 after the last plant is marked, its held row stays in place: no empty line while it is held", async () => {
    fakeServer([ficus]);
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole("button", { name: "Ficus als gegossen eintragen" }));
    await screen.findByRole("button", { name: "Rückgängig: Ficus" });
    expect(screen.queryByText(/^Heute nichts zu gießen\./)).toBeNull();
  });

  it("US-QS-32 several plants marked at once: one undo below the list takes all of them back, the rows keep their place", async () => {
    const posts = fakeServer([ficus, aloe]);
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole("button", { name: "Mehrere auswählen" }));
    await user.click(await screen.findByRole("checkbox", { name: /Ficus/ }));
    await user.click(screen.getByRole("checkbox", { name: /Aloe/ }));
    await user.click(screen.getByRole("button", { name: "2 eintragen" }));
    const undo = await screen.findByRole("button", { name: "Rückgängig: 2 Pflanzen" });
    expect(undo.closest("p")?.textContent).toBe("2 Pflanzen gegossen · Rückgängig");
    expect(screen.getByText("Ficus")).toBeTruthy();
    expect(screen.getByText("Aloe")).toBeTruthy();
    expect(posts[0]?.specimenIds).toEqual(["s1", "s2"]);
    await user.click(undo);
    await screen.findByRole("button", { name: "Ficus als gegossen eintragen" });
    expect(posts.undos).toEqual([["s1", "s2"]]);
  });

  it("US-QS-32 · F-0075 a plant that was entered earlier today has nothing to undo: the result stays a line above the list", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (url, init) => {
        const path = new URL(String(url)).pathname;
        if (path === "/watering" && init?.method === "POST")
          return response(200, { date: "2026-10-10", created: 0 });
        return response(200, { due: [ficus, aloe] });
      }),
    );
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole("button", { name: "Ficus als gegossen eintragen" }));
    await vi.waitFor(() => expect(resultLine("Als gegossen eingetragen.")).toBeTruthy());
    expect(screen.queryByRole("button", { name: /^Rückgängig/ })).toBeNull();
    expect(announced()).toBe("Als gegossen eingetragen.");
  });

  it("US-QS-32 · F-0075 while rows remain the held row stays in its place above the other rows", async () => {
    fakeServer([ficus, aloe]);
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole("button", { name: "Ficus als gegossen eintragen" }));
    const undo = await screen.findByRole("button", { name: "Rückgängig: Ficus" });
    const remaining = await screen.findByText("Aloe");
    expect(undo.compareDocumentPosition(remaining) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("US-MON-05 shows a refusal of the server and keeps the list (P-10)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (url, init) =>
        init?.method === "POST"
          ? response(404, {
              error: { code: "specimen.not_found", text: "Diese Pflanze gibt es nicht." },
            })
          : response(200, { due: [ficus] }),
      ),
    );
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole("button", { name: "Ficus als gegossen eintragen" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Diese Pflanze gibt es nicht.");
    expect(screen.getByText("Ficus")).toBeTruthy();
  });
});

describe("US-QS-14 issue 1697 · the watering list shows its shaped skeleton once", () => {
  it("US-QS-14 issue 1697 · a slow list shows one skeleton with its loading text, then its rows and no status", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((done) => {
      release = done;
    });
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () => {
        await gate;
        return response(200, { due: [ficus] });
      }),
    );
    const { container } = show();
    expect(await screen.findByRole("status")).toBeTruthy();
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(screen.getByRole("status").textContent).toContain("Gießliste wird geladen …");
    // Three rows of blocks stand in for the rows, all decorative (DS-56).
    expect(container.querySelectorAll('[aria-hidden="true"]').length).toBeGreaterThanOrEqual(9);
    release();
    expect(await screen.findByText("Ficus")).toBeTruthy();
    expect(screen.queryByText("Gießliste wird geladen …")).toBeNull();
  });

  it("US-QS-14 issue 1697 · a fast list shows no loading status at all", async () => {
    fakeServer([ficus]);
    show();
    expect(await screen.findByText("Ficus")).toBeTruthy();
    expect(screen.queryByText("Gießliste wird geladen …")).toBeNull();
  });
});

describe("US-QS-32 the sheet's undo takes the day of its write and says when nothing was left", () => {
  it("US-QS-32 the undo sends the date of the write and announces the empty removal honestly", async () => {
    const undone: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async (url, init) => {
        const path = new URL(String(url)).pathname;
        if (path === "/watering" && init?.method === "POST")
          return response(200, { date: "2026-10-10", created: 1 });
        if (path === "/watering/unwater") {
          undone.push(String(init?.body));
          return response(200, { date: "2026-10-10", specimens: ["s1"], removed: 0 });
        }
        return response(200, { due: [ficus] });
      }),
    );
    const user = userEvent.setup();
    show();
    await user.click(await screen.findByRole("button", { name: "Ficus als gegossen eintragen" }));
    await user.click(await screen.findByRole("button", { name: "Rückgängig: Ficus" }));
    await vi.waitFor(() =>
      expect(announced()).toBe("Nichts mehr rückgängig zu machen – der Eintrag ist schon weg."),
    );
    expect(JSON.parse(undone[0] ?? "{}")).toMatchObject({
      specimenIds: ["s1"],
      date: "2026-10-10",
    });
  });
});

const rowOf = (name: string) => screen.getByText(name).closest("[data-swipe-row]") as HTMLElement;
const checkOf = (name: string) =>
  screen.findByRole("button", { name: `${name} als gegossen eintragen` });
const classesOf = (el: Element | null | undefined) => (el?.getAttribute("class") ?? "").split(" ");

describe("US-QS-18 the round check at the leading edge of a due plant (issue 2434)", () => {
  it("US-QS-18 · SG-BTN-01 the row has a round check before its text and no tinted button 'Gegossen'", async () => {
    fakeServer([ficus, aloe]);
    show();
    const check = await checkOf("Ficus");
    expect(isTinted(check)).toBe(false);
    expect(hasOwnBorder(check)).toBe(false);
    expect(check.textContent).toBe("");
    expect(screen.queryByRole("button", { name: "Gegossen" })).toBeNull();
    expect(screen.queryByText("Gegossen")).toBeNull();
    const row = rowOf("Ficus");
    expect(row.firstElementChild).toBe(check);
    expect(classesOf(check)).toContain("size-11");
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("US-QS-18 the text beside the check takes the rest of the row without wrapping below it, and a long name breaks at a syllable", async () => {
    fakeServer([ficus]);
    show();
    await checkOf("Ficus");
    const name = screen.getByText("Ficus");
    expect(classesOf(name)).toEqual(expect.arrayContaining(["break-words", "hyphens-auto"]));
    const text = name.parentElement;
    expect(classesOf(text)).toEqual(expect.arrayContaining(["min-w-0", "flex-1"]));
    expect(classesOf(text)).not.toContain("flex-wrap");
    expect(classesOf(rowOf("Ficus"))).not.toContain("flex-wrap");
  });

  it("US-QS-18 a tap on the check writes that plant at once through the same request and holds the row with its undo", async () => {
    const posts = fakeServer([ficus, aloe]);
    const user = userEvent.setup();
    show();
    await user.click(await checkOf("Ficus"));
    expect(await screen.findByRole("button", { name: "Rückgängig: Ficus" })).toBeTruthy();
    expect(posts).toHaveLength(1);
    expect(posts[0]?.specimenIds).toEqual(["s1"]);
    expect(announced()).toBe("Gegossen");
  });

  it("US-QS-18 the check answers Enter and Space from the keyboard", async () => {
    const posts = fakeServer([ficus, aloe]);
    const user = userEvent.setup();
    show();
    (await checkOf("Ficus")).focus();
    await user.keyboard("{Enter}");
    await screen.findByRole("button", { name: "Rückgängig: Ficus" });
    (await checkOf("Aloe")).focus();
    await user.keyboard(" ");
    await screen.findByRole("button", { name: "Rückgängig: Aloe" });
    expect(posts.map((p) => p.specimenIds)).toEqual([["s1"], ["s2"]]);
  });

  it("US-QS-18 a tap on the row outside the check writes nothing", async () => {
    const posts = fakeServer([ficus, aloe]);
    const user = userEvent.setup();
    show();
    await checkOf("Ficus");
    await user.click(screen.getByText("Ficus"));
    await user.click(screen.getByText(/zuletzt vor 7 Tagen gegossen/));
    expect(posts).toHaveLength(0);
    expect(screen.queryByRole("button", { name: /^Rückgängig/ })).toBeNull();
  });

  it("US-QS-18 a swipe past 40 % of the row writes the same: one request, the held row with its undo, the same announcement", async () => {
    const posts = fakeServer([ficus, aloe]);
    show();
    await checkOf("Ficus");
    finger.swipe(rowOf("Ficus"), 60, 220);
    expect(await screen.findByRole("button", { name: "Rückgängig: Ficus" })).toBeTruthy();
    expect(posts).toHaveLength(1);
    expect(posts[0]?.specimenIds).toEqual(["s1"]);
    expect(announced()).toBe("Gegossen");
  });

  it("US-QS-18 a swipe under the threshold, a vertical one and one from the edge of the screen write nothing", async () => {
    const posts = fakeServer([ficus, aloe]);
    show();
    await checkOf("Ficus");
    finger.swipe(rowOf("Ficus"), 60, 150);
    finger.press(rowOf("Ficus"), 100, 100);
    finger.move(rowOf("Ficus"), 130, 250);
    finger.lift(rowOf("Ficus"), 250, 400);
    finger.swipe(rowOf("Ficus"), 8, 290);
    await new Promise((r) => setTimeout(r, 20));
    expect(posts).toHaveLength(0);
    expect(screen.queryByRole("button", { name: /^Rückgängig/ })).toBeNull();
  });

  it("US-QS-18 under reduced motion the row does not follow the finger and the swipe writes the same", async () => {
    const posts = fakeServer([ficus, aloe]);
    setReducedMotion(true);
    show();
    await checkOf("Ficus");
    const row = rowOf("Ficus");
    finger.press(row, 60);
    finger.move(row, 160);
    expect(row.style.getPropertyValue("--row-x")).toBe("0px");
    finger.move(row, 220);
    finger.lift(row, 220);
    expect(await screen.findByRole("button", { name: "Rückgängig: Ficus" })).toBeTruthy();
    expect(posts).toHaveLength(1);
  });

  it("US-QS-18 a swipe on a plant while a write runs adds no second write", async () => {
    const posts = fakeServer([ficus, aloe]);
    const user = userEvent.setup();
    show();
    await user.click(await checkOf("Ficus"));
    await screen.findByRole("button", { name: "Rückgängig: Ficus" });
    finger.swipe(rowOf("Aloe"), 60, 220);
    await screen.findByRole("button", { name: "Rückgängig: Aloe" });
    expect(posts.map((p) => p.specimenIds)).toEqual([["s1"], ["s2"]]);
  });
});

describe("US-QS-18 the selection mode of the layer 'Gießen' (issue 2434)", () => {
  const select = () => screen.findByRole("button", { name: "Mehrere auswählen" });

  it("US-QS-18 · SG-BTN-01 'Mehrere auswählen' is a plain button above the list, from two due plants", async () => {
    fakeServer([ficus, aloe]);
    show();
    const button = await select();
    expect(isTinted(button)).toBe(false);
    expect(button.className).toContain("text-primary");
    const list = screen.getByRole("list");
    expect(button.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("US-QS-18 one due plant has no selection mode: no button, no bulk", async () => {
    fakeServer([ficus]);
    show();
    await checkOf("Ficus");
    expect(screen.queryByRole("button", { name: "Mehrere auswählen" })).toBeNull();
    expect(screen.queryByText("Mehrere markieren, dann gemeinsam eintragen")).toBeNull();
  });

  it("US-QS-18 the button enters the mode: square boxes replace the round checks, never side by side", async () => {
    fakeServer([ficus, aloe]);
    const user = userEvent.setup();
    show();
    await user.click(await select());
    expect(screen.getAllByRole("checkbox")).toHaveLength(2);
    expect(screen.queryByRole("button", { name: /als gegossen eintragen/ })).toBeNull();
    expect(screen.getByText("Mehrere markieren, dann gemeinsam eintragen")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Fertig" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Mehrere auswählen" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^\d+ eintragen$/ })).toBeNull();
  });

  it("US-QS-18 the focus stays on the same button when it turns into 'Fertig' and back", async () => {
    fakeServer([ficus, aloe]);
    const user = userEvent.setup();
    show();
    const button = await select();
    await user.click(button);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Fertig" }));
    await user.click(screen.getByRole("button", { name: "Fertig" }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Mehrere auswählen" }));
  });

  it("US-QS-18 a swipe does nothing in the selection mode", async () => {
    const posts = fakeServer([ficus, aloe]);
    const user = userEvent.setup();
    show();
    await user.click(await select());
    finger.swipe(screen.getByText("Ficus"), 60, 250);
    await new Promise((r) => setTimeout(r, 20));
    expect(posts).toHaveLength(0);
    expect((screen.getByRole("checkbox", { name: /Ficus/ }) as HTMLInputElement).checked).toBe(
      false,
    );
  });

  it("US-QS-18 · SG-TOUCH-02 a tap on the row or on its box marks and unmarks the plant", async () => {
    fakeServer([ficus, aloe]);
    const user = userEvent.setup();
    show();
    await user.click(await select());
    const box = screen.getByRole("checkbox", { name: /Ficus/ }) as HTMLInputElement;
    await user.click(screen.getByText("Ficus"));
    expect(box.checked).toBe(true);
    await user.click(box);
    expect(box.checked).toBe(false);
    await user.click(screen.getByText(/zuletzt vor 7 Tagen gegossen/));
    expect(box.checked).toBe(true);
  });

  it("US-QS-18 a long press on a due row enters the mode and marks that row", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const posts = fakeServer([ficus, aloe]);
    show();
    await checkOf("Ficus");
    finger.press(rowOf("Aloe"), 100);
    act(() => vi.advanceTimersByTime(600));
    // The row of the press is gone now (its box took its place): the finger lifts over the new row.
    await screen.findByRole("button", { name: "Fertig" });
    finger.lift(screen.getByText("Aloe"), 100);
    fireEvent.click(screen.getByText("Aloe"));
    expect((screen.getByRole("checkbox", { name: /Aloe/ }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByRole("checkbox", { name: /Ficus/ }) as HTMLInputElement).checked).toBe(
      false,
    );
    expect(posts).toHaveLength(0);
  });

  it("US-QS-18 a short press is no long press: the round check stays", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    fakeServer([ficus, aloe]);
    show();
    await checkOf("Ficus");
    finger.press(rowOf("Aloe"), 100);
    act(() => vi.advanceTimersByTime(200));
    finger.lift(rowOf("Aloe"), 100);
    act(() => vi.advanceTimersByTime(600));
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("US-QS-18 from two marks '2 eintragen' writes both in one request, the mode ends and the bulk undo stands in its place", async () => {
    const posts = fakeServer([ficus, aloe]);
    const user = userEvent.setup();
    show();
    await user.click(await select());
    await user.click(screen.getByText("Ficus"));
    expect(screen.queryByRole("button", { name: "1 eintragen" })).toBeNull();
    await user.click(screen.getByText("Aloe"));
    await user.click(screen.getByRole("button", { name: "2 eintragen" }));
    await screen.findByRole("button", { name: "Rückgängig: 2 Pflanzen" });
    expect(posts).toHaveLength(1);
    expect(posts[0]?.specimenIds).toEqual(["s1", "s2"]);
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByRole("button", { name: "Fertig" })).toBeNull();
    expect(screen.getByText("Ficus")).toBeTruthy();
    expect(where()).toBe("POP ?sheet=watering");
  });

  it("US-QS-18 'Fertig' leaves the mode without a write and drops the marks; the round checks return", async () => {
    const posts = fakeServer([ficus, aloe]);
    const user = userEvent.setup();
    show();
    await user.click(await select());
    await user.click(screen.getByText("Ficus"));
    await user.click(screen.getByText("Aloe"));
    await user.click(screen.getByRole("button", { name: "Fertig" }));
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(await checkOf("Ficus")).toBeTruthy();
    expect(await checkOf("Aloe")).toBeTruthy();
    await user.click(await select());
    expect(screen.getAllByRole("checkbox").every((c) => !(c as HTMLInputElement).checked)).toBe(
      true,
    );
    expect(screen.queryByRole("button", { name: /^\d+ eintragen$/ })).toBeNull();
    expect(posts).toHaveLength(0);
  });

  it("US-QS-18 · SG-NAV-05 Escape leaves the mode and drops the marks, and the layer does not see the key", async () => {
    const posts = fakeServer([ficus, aloe]);
    const user = userEvent.setup();
    show();
    await user.click(await select());
    await user.click(screen.getByText("Ficus"));
    const layerSees = vi.fn();
    document.addEventListener("keydown", layerSees, true);
    try {
      await user.keyboard("{Escape}");
    } finally {
      document.removeEventListener("keydown", layerSees, true);
    }
    expect(layerSees).not.toHaveBeenCalled();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(await checkOf("Ficus")).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Mehrere auswählen" }));
    expect(posts).toHaveLength(0);
  });

  it("US-QS-18 · SG-NAV-05 Back leaves the mode only: the list stays in its layer, without marks and without a write", async () => {
    const posts = fakeServer([ficus, aloe]);
    const user = userEvent.setup();
    show();
    expect(where()).toBe("POP ?sheet=watering");
    await user.click(await select());
    await user.click(screen.getByText("Ficus"));
    expect(where()).toBe("PUSH ?sheet=watering");
    back();
    await checkOf("Ficus");
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(where()).toBe("POP ?sheet=watering");
    await user.click(await select());
    expect(screen.getAllByRole("checkbox").every((c) => !(c as HTMLInputElement).checked)).toBe(
      true,
    );
    expect(posts).toHaveLength(0);
  });

  it("US-QS-18 'Fertig' takes the entry of the mode off the history again (one entry in, one out)", async () => {
    fakeServer([ficus, aloe]);
    const user = userEvent.setup();
    show();
    await user.click(await select());
    expect(where()).toBe("PUSH ?sheet=watering");
    await user.click(screen.getByRole("button", { name: "Fertig" }));
    expect(where()).toBe("POP ?sheet=watering");
  });

  it("US-QS-18 a page that opens on the entry of the mode has no entry below it: 'Fertig' and Escape take the flag off in place, they never go back past the layer", async () => {
    fakeServer([ficus, aloe]);
    // The first entry of a browser session carries react-router's `idx` 0, and here the state of the mode (a restored session).
    window.history.replaceState({ idx: 0 }, "");
    const user = userEvent.setup();
    const opened: InitialEntry = {
      pathname: "/heute",
      search: "?sheet=watering",
      state: { layerFromApp: true, wateringSelect: true },
    };
    show([opened]);
    await screen.findByRole("button", { name: "Fertig" });
    await user.click(screen.getByRole("button", { name: "Fertig" }));
    expect(await checkOf("Ficus")).toBeTruthy();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(where()).toBe("REPLACE ?sheet=watering");
    await user.click(await select());
    expect(where()).toBe("PUSH ?sheet=watering");
    // The push gave the page a second entry: a browser would now say idx 1 (the memory router writes none).
    window.history.replaceState({ idx: 1 }, "");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(where()).toBe("POP ?sheet=watering");
  });

  it("US-QS-18 the state of the layer stays when the mode is left in place, and the focus is kept", async () => {
    fakeServer([ficus, aloe]);
    window.history.replaceState({ idx: 0 }, "");
    const user = userEvent.setup();
    show([
      {
        pathname: "/heute",
        search: "?sheet=watering",
        state: { layerFromApp: true, wateringSelect: true },
      },
    ]);
    await user.click(await screen.findByRole("button", { name: "Fertig" }));
    await user.click(await select());
    expect(where()).toBe("PUSH ?sheet=watering");
    expect(screen.getAllByRole("checkbox")).toHaveLength(2);
  });

  it("US-QS-18 once one of two plants is written, only one is due and the button for the mode goes", async () => {
    fakeServer([ficus, aloe]);
    const user = userEvent.setup();
    show();
    await user.click(await checkOf("Ficus"));
    await screen.findByRole("button", { name: "Rückgängig: Ficus" });
    expect(screen.queryByRole("button", { name: "Mehrere auswählen" })).toBeNull();
  });
});

/**
 * The list in its layer "Gießen", opened from the page "/heute" by its opener, as the app does it: the layer's entry carries
 * the app flag, and the entry below the page is "/vorher" (US-QS-15, US-QS-18, issue 2713).
 */
function showInLayer() {
  setViewportWidth(360);
  return render(
    <AnnouncerProvider>
      <QueryClientProvider client={createQueryClient()}>
        <MemoryRouter initialEntries={["/vorher", "/heute"]} initialIndex={1}>
          <LayerHost>
            <LayerOpener id="watering">Gießen öffnen</LayerOpener>
            <LayerSheet id="watering" title="Gießen">
              <WateringList api="http://api" token={token} />
            </LayerSheet>
          </LayerHost>
          <Probe />
        </MemoryRouter>
      </QueryClientProvider>
    </AnnouncerProvider>,
  );
}

describe("US-QS-18 · US-QS-15 the layer 'Gießen' closes in one action from the selection mode (issue 2713)", () => {
  const layer = () => screen.queryByRole("dialog", { name: "Gießen" });
  const enterMode = async (user: ReturnType<typeof userEvent.setup>) => {
    fakeServer([ficus, aloe]);
    showInLayer();
    await user.click(screen.getByRole("button", { name: "Gießen öffnen" }));
    await user.click(await screen.findByRole("button", { name: "Mehrere auswählen" }));
    await screen.findByRole("button", { name: "Fertig" });
    expect(where()).toBe("PUSH ?sheet=watering");
    // The entry of the mode counts itself above the layer's own entry: the layer's close steps back over it.
    expect(stateText()).toContain('"layerExtraEntries":1');
  };
  /** The layer is gone, the page it was opened from shows, and the next Back reaches the entry below that page. */
  const expectClosedBelow = async () => {
    await waitFor(() => expect(layer()).toBeNull());
    expect(path()).toBe("/heute");
    expect(where()).toBe("POP ");
    back();
    await waitFor(() => expect(path()).toBe("/vorher"));
  };

  it("US-QS-18 · US-QS-15 issue 2713 · the close button of the layer shuts it from the selection mode in one action", async () => {
    const user = userEvent.setup();
    await enterMode(user);
    await user.click(screen.getByText("Ficus"));
    await user.click(screen.getByRole("button", { name: "Schließen" }));
    await expectClosedBelow();
  });

  it("US-QS-18 · US-QS-15 issue 2713 · closing the layer in the mode drops the marks: the next mode starts without marks", async () => {
    const user = userEvent.setup();
    await enterMode(user);
    await user.click(screen.getByText("Ficus"));
    await user.click(screen.getByRole("button", { name: "Schließen" }));
    await waitFor(() => expect(layer()).toBeNull());
    await user.click(screen.getByRole("button", { name: "Gießen öffnen" }));
    await user.click(await screen.findByRole("button", { name: "Mehrere auswählen" }));
    expect(screen.getAllByRole("checkbox").every((c) => !(c as HTMLInputElement).checked)).toBe(
      true,
    );
  });

  it("US-QS-18 · SG-NAV-05 issue 2713 · Escape still leaves the mode only; the layer stays and the next Escape closes it in one step", async () => {
    const user = userEvent.setup();
    await enterMode(user);
    await user.keyboard("{Escape}");
    await screen.findByRole("button", { name: "Mehrere auswählen" });
    expect(layer()).not.toBeNull();
    expect(where()).toBe("POP ?sheet=watering");
    await user.keyboard("{Escape}");
    await expectClosedBelow();
  });

  it("US-QS-18 · SG-NAV-05 issue 2713 · Back still leaves the mode only; the layer stays and the next close is one step", async () => {
    const user = userEvent.setup();
    await enterMode(user);
    back();
    await screen.findByRole("button", { name: "Mehrere auswählen" });
    expect(layer()).not.toBeNull();
    expect(where()).toBe("POP ?sheet=watering");
    await user.click(screen.getByRole("button", { name: "Schließen" }));
    await expectClosedBelow();
  });

  it("US-QS-18 · US-QS-15 issue 2713 · 'Fertig' and the mode again leave no count behind: the close is still one action", async () => {
    const user = userEvent.setup();
    await enterMode(user);
    await user.click(screen.getByRole("button", { name: "Fertig" }));
    await user.click(await screen.findByRole("button", { name: "Mehrere auswählen" }));
    expect(where()).toBe("PUSH ?sheet=watering");
    await user.click(screen.getByRole("button", { name: "Schließen" }));
    await expectClosedBelow();
  });

  it("US-QS-18 · US-QS-15 issue 2713 · leaving the mode takes its count off the state, with the entry or in place", async () => {
    const user = userEvent.setup();
    await enterMode(user);
    await user.click(screen.getByRole("button", { name: "Fertig" }));
    await screen.findByRole("button", { name: "Mehrere auswählen" });
    expect(stateText()).not.toContain("layerExtraEntries");
  });

  it("US-QS-18 · US-QS-15 issue 2713 · a page that opens on the entry of the mode leaves it in place and takes the count off, so the close is one step", async () => {
    fakeServer([ficus, aloe]);
    setViewportWidth(360);
    // The first entry of a browser session carries react-router's `idx` 0: no entry lies below the one of the mode.
    window.history.replaceState({ idx: 0 }, "");
    const user = userEvent.setup();
    render(
      <AnnouncerProvider>
        <QueryClientProvider client={createQueryClient()}>
          <MemoryRouter
            initialEntries={[
              {
                pathname: "/heute",
                search: "?sheet=watering",
                state: { layerFromApp: true, wateringSelect: true, layerExtraEntries: 1 },
              },
            ]}
          >
            <LayerHost>
              <LayerSheet id="watering" title="Gießen">
                <WateringList api="http://api" token={token} />
              </LayerSheet>
            </LayerHost>
            <Probe />
          </MemoryRouter>
        </QueryClientProvider>
      </AnnouncerProvider>,
    );
    await user.click(await screen.findByRole("button", { name: "Fertig" }));
    await screen.findByRole("button", { name: "Mehrere auswählen" });
    expect(where()).toBe("REPLACE ?sheet=watering");
    expect(stateText()).toContain('"layerFromApp":true');
    expect(stateText()).not.toContain("layerExtraEntries");
  });
});
