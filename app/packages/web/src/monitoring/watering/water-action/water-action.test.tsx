// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hasOwnBorder, isTinted } from "@/shared/ui/button.roles";
import { AnnouncerProvider } from "@/shared/platform/announcer/announcer";
import { Context as AnnouncerContext } from "@/shared/platform/announcer/context";
import { ERROR_TEXTS } from "@pflanzendex/core";
import { WaterAction } from "./water-action";
import { hasErrorMark } from "@/shared/testing/refusal-mark";

afterEach(() => {
  cleanup();
  host.remove();
  overview.remove();
  vi.unstubAllGlobals();
});

/** The place under the row of the quick actions for what the write says (`SlotContext.resultHost`, SG-FEED-05). */
const host = document.createElement("div");
/** The place in "Überblick" beside the photo for "Zuletzt gegossen" (`SlotContext.lastHost`, issue 3110). */
const overview = document.createElement("div");
beforeEach(() => document.body.append(host, overview));

const action = (resultHost: HTMLElement | null, lastHost: HTMLElement | null) => (
  <AnnouncerProvider>
    <WaterAction
      api="http://api"
      token={async () => "tok"}
      specimen={{ id: "e1", name: "Aloe" }}
      resultHost={resultHost}
      lastHost={lastHost}
    />
  </AnnouncerProvider>
);

const show = (resultHost: HTMLElement | null = host, lastHost: HTMLElement | null = overview) => {
  const view = render(action(resultHost, lastHost));
  // The hosts stand after the button in the page, as under the row of the quick actions and in the tab below it.
  document.body.append(host, overview);
  return view;
};

/** What the shared live region says (DS-69). */
const said = () => document.querySelector(".sr-only[aria-live=polite]")?.textContent?.trim() ?? "";

/** The words a sighted keeper reads on the button: the label that is not hidden. */
const visible = (button: HTMLElement) =>
  [...button.querySelectorAll("span > span")]
    .filter((s) => s.getAttribute("aria-hidden") !== "true")
    .map((s) => s.textContent)
    .join("");

const WATER = "Gießen: Aloe";
const UNDO = "Rückgängig: Aloe";
const waterButton = () => screen.getByRole("button", { name: WATER });
const undoButton = () => screen.findByRole("button", { name: UNDO });

/** The read of the plant's latest watering (issue 3124); every other request of these tests is a write. */
const READ = "/specimens/e1/watering";
const pathOf = (url: unknown) => new URL(String(url)).pathname;

/** A server that answers the read with `lastWateredOn` and hands every write to `write`. */
const serving = (write: typeof fetch, lastWateredOn: () => string | null = () => null) =>
  vi.fn<typeof fetch>(async (url, init) =>
    pathOf(url) === READ ? Response.json({ lastWateredOn: lastWateredOn() }) : write(url, init),
  );

/** The writes only, in the order they were sent. */
const writes = (fetchFn: ReturnType<typeof serving>) =>
  fetchFn.mock.calls.filter(([url]) => pathOf(url) !== READ);
const requests = (fetchFn: ReturnType<typeof serving>) =>
  writes(fetchFn).map(([url]) => pathOf(url));

/** A server whose watering made a new entry, so there is something to undo; its read follows its own log. */
const newEntry = (before: string | null = null) => {
  let last = before;
  return serving(
    async (url) => {
      const undo = pathOf(url) === "/watering/unwater";
      last = undo ? before : "2026-11-20";
      const count = undo ? { removed: 1 } : { created: 1 };
      return Response.json({ date: "2026-11-20", specimens: ["e1"], ...count });
    },
    () => last,
  );
};

/** A server that finds the entry of the day already there: the write makes nothing. */
const alreadyThere = (date = "2026-11-20") =>
  serving(
    async () => Response.json({ date, specimens: ["e1"], created: 0 }),
    () => date,
  );

describe("US-QS-23 Gießen of a plant", () => {
  it("US-QS-23 · US-QS-32 enters the watering through the existing operation and says what it found (SG-FEED-01)", async () => {
    const fetchFn = serving(async () => Response.json({ watered: [] }));
    vi.stubGlobal("fetch", fetchFn);
    show();
    await userEvent.click(waterButton());
    await waitFor(() => expect(said()).toBe("Zuletzt gegossen: heute"));
    const [url, init] = writes(fetchFn)[0] ?? [];
    expect(pathOf(url)).toBe("/watering");
    expect(JSON.parse(String(init?.body))).toMatchObject({ specimenIds: ["e1"] });
  });

  it("US-QS-32 · F-0094 while 'Gießen' runs the button is aria-disabled, not disabled, so it keeps the focus", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((done) => {
      release = done;
    });
    const fetchFn = serving(async () => {
      await gate;
      return Response.json({ watered: [] });
    });
    vi.stubGlobal("fetch", fetchFn);
    show();
    const button = waterButton();
    button.focus();
    await userEvent.click(button);
    await vi.waitFor(() => expect(button.getAttribute("aria-disabled")).toBe("true"));
    expect(button.hasAttribute("disabled")).toBe(false);
    expect(document.activeElement).toBe(button);
    // A second tap while the write runs sends no second write.
    await userEvent.click(button);
    expect(writes(fetchFn)).toHaveLength(1);
    release();
    await waitFor(() => expect(said()).toBe("Zuletzt gegossen: heute"));
  });

  it("US-QS-23 · US-QS-32 · P-10 a refusal stays visible under the row with the German text of its code, never as a toast (SG-FEED-01)", async () => {
    vi.stubGlobal(
      "fetch",
      serving(async () =>
        Response.json({ error: { code: "access.not_signed_in", text: "raw" } }, { status: 401 }),
      ),
    );
    show();
    const button = waterButton();
    await userEvent.click(button);
    const alert = await within(host).findByRole("alert");
    expect(alert.textContent).toBe(ERROR_TEXTS["access.not_signed_in"]);
    expect(alert.textContent).not.toContain("raw");
    // It takes height and stands in the flow: it lies over nothing.
    expect(alert.className.split(" ")).not.toContain("absolute");
    // No toast: no assertive region exists, and the button keeps its place and its focus.
    expect(document.querySelector('[aria-live="assertive"]')).toBeNull();
    expect(screen.queryByRole("button", { name: "Meldung schließen" })).toBeNull();
    // The refusal stays at the control: the place in "Überblick" holds the line "Zuletzt gegossen" only.
    expect(overview.childElementCount).toBe(1);
    expect(overview.textContent).toBe("Zuletzt gegossen: unbekannt");
    expect(document.activeElement).toBe(button);
    expect(waterButton()).toBe(button);
  });

  it("US-QS-32 · P-10 a refusal without a result host stands next to the button, so it is never lost", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () =>
        Response.json({ error: { code: "access.not_signed_in", text: "raw" } }, { status: 401 }),
      ),
    );
    show(null);
    await userEvent.click(waterButton());
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(ERROR_TEXTS["access.not_signed_in"]);
    // The refusal of the action is the error notice with its mark, not a red line (SG-STATE-03).
    expect(hasErrorMark(alert)).toBe(true);
  });

  it("US-QS-03 · US-QS-32 a key conflict of the watering is shown in place with 'Hinweis schließen', which frees its key", async () => {
    const keys: string[] = [];
    vi.stubGlobal(
      "fetch",
      serving(async (_url, init) => {
        keys.push((init?.headers as Record<string, string>)["Idempotency-Key"] ?? "");
        return Response.json(
          { error: { code: "idempotency.key_conflict", text: "raw" } },
          { status: 409 },
        );
      }),
    );
    show();
    const user = userEvent.setup();
    await user.click(waterButton());
    const notice = await within(host).findByRole("alert");
    // Only the measurement and the plant create can take the change over: this write stays dismiss-only (#2460, #2461).
    expect(within(notice).queryByRole("button", { name: "Änderung sichern" })).toBeNull();
    // The key is held while the notice stands: the next tap repeats it.
    await user.click(waterButton());
    await vi.waitFor(() => expect(keys).toHaveLength(2));
    expect(keys[1]).toBe(keys[0]);
    await user.click(await within(host).findByRole("button", { name: "Hinweis schließen" }));
    expect(within(host).queryByRole("alert")).toBeNull();
    await user.click(waterButton());
    await vi.waitFor(() => expect(keys).toHaveLength(3));
    expect(keys[2]).not.toBe(keys[0]);
  });
});

/**
 * A key-enforcing server of the watering route: a key is applied once and its repeat gets the stored answer. The first
 * `lost` answers are lost on the way back (the write is applied, the client sees a network error) (US-QS-03).
 */
function wateringServer(lost: number) {
  const seen = new Map<string, string>();
  const keys: string[] = [];
  const records: string[] = [];
  let left = lost;
  const fetchFn = serving(async (_url, init) => {
    const key = (init?.headers as Record<string, string>)["Idempotency-Key"] ?? "";
    const body = String(init?.body ?? "");
    keys.push(key);
    if (seen.has(key)) return Response.json({ watered: [] });
    seen.set(key, body);
    records.push(body);
    if (left > 0) {
      left -= 1;
      throw new TypeError("Failed to fetch");
    }
    return Response.json({ watered: [] });
  });
  return { fetchFn, keys, records };
}

describe("US-QS-03 · a daily watering names its local day in its key", () => {
  it("US-QS-03 a lost watering at 23:50 and a watering the next day are two records: the local day names the action", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      vi.setSystemTime(new Date(2026, 10, 20, 23, 50));
      const server = wateringServer(1);
      vi.stubGlobal("fetch", server.fetchFn);
      show();
      fireEvent.click(waterButton());
      await waitFor(() => expect(server.keys).toHaveLength(1));
      await waitFor(() => expect(waterButton().getAttribute("aria-disabled")).not.toBe("true"));
      vi.setSystemTime(new Date(2026, 10, 21, 8, 0));
      fireEvent.click(waterButton());
      await waitFor(() => expect(server.keys).toHaveLength(2));
      expect(server.keys[1]).not.toBe(server.keys[0]);
      expect(server.records).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("US-QS-32 · US-QS-23 'Gießen' turns into 'Rückgängig' in the same spot (SG-FEED-03, owner decision 2026-12-22)", () => {
  it("US-QS-32 a new entry turns the same button into 'Rückgängig', and nothing is drawn under it or under the row", async () => {
    vi.stubGlobal("fetch", newEntry());
    const { container } = show();
    const button = waterButton();
    expect(visible(button)).toBe("Gießen");
    await userEvent.click(button);
    expect(await undoButton()).toBe(button);
    // WCAG 2.5.3: the name starts with the word the keeper reads.
    expect(visible(button)).toBe("Rückgängig");
    expect(screen.queryByRole("button", { name: WATER })).toBeNull();
    expect(screen.queryAllByRole("button")).toHaveLength(1);
    expect(container.querySelector("p")).toBeNull();
    expect(host.textContent).toBe("");
    expect(isTinted(button)).toBe(true);
  });

  it("US-QS-32 both words lie in one grid cell and the hidden one is invisible, so the button keeps its width", async () => {
    vi.stubGlobal("fetch", newEntry());
    show();
    const button = waterButton();
    const labels = () => [...button.querySelectorAll("span > span")];
    const cells = () =>
      labels().map((s) => [s.textContent, s.classList.contains("invisible")] as const);
    expect(labels().every((s) => s.classList.contains("col-start-1"))).toBe(true);
    expect(labels().every((s) => s.classList.contains("row-start-1"))).toBe(true);
    expect(cells()).toEqual([
      ["Gießen", false],
      ["Rückgängig", true],
    ]);
    await userEvent.click(button);
    await undoButton();
    expect(cells()).toEqual([
      ["Gießen", true],
      ["Rückgängig", false],
    ]);
  });

  it("US-QS-32 'Rückgängig' takes the entry back with one request to the undo route, and the button reads 'Gießen' again", async () => {
    const fetchFn = newEntry();
    vi.stubGlobal("fetch", fetchFn);
    show();
    const button = waterButton();
    await userEvent.click(button);
    await undoButton();
    await userEvent.click(button);
    await waitFor(() => expect(waterButton()).toBe(button));
    expect(requests(fetchFn)).toEqual(["/watering", "/watering/unwater"]);
    expect(JSON.parse(String(writes(fetchFn)[1]?.[1]?.body))).toMatchObject({
      specimenIds: ["e1"],
      date: "2026-11-20",
    });
    expect(said()).toBe("Rückgängig gemacht.");
    expect(host.textContent).toBe("");
  });

  it("US-QS-32 without a tap the button reads 'Gießen' again after 8 s, and nothing else is sent", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const fetchFn = newEntry();
      vi.stubGlobal("fetch", fetchFn);
      show();
      const button = waterButton();
      await userEvent.click(button);
      await undoButton();
      act(() => vi.advanceTimersByTime(7000));
      expect(screen.getByRole("button", { name: UNDO })).toBe(button);
      act(() => vi.advanceTimersByTime(1000));
      expect(waterButton()).toBe(button);
      expect(visible(button)).toBe("Gießen");
      expect(requests(fetchFn)).toEqual(["/watering"]);
      // The result is said once; nothing else follows the window.
      expect(said()).toBe("Gegossen heute. Rückgängig möglich.");
      expect(host.childElementCount).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("US-QS-32 · SG-BASE-01 the focus stays on the button through the change, the undo and the end of the window", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      vi.stubGlobal("fetch", newEntry());
      show();
      const button = waterButton();
      await userEvent.click(button);
      await undoButton();
      expect(document.activeElement).toBe(button);
      await userEvent.click(button);
      await waitFor(() => expect(waterButton()).toBe(button));
      expect(document.activeElement).toBe(button);
      await userEvent.click(button);
      await undoButton();
      act(() => vi.advanceTimersByTime(8000));
      expect(document.activeElement).toBe(button);
    } finally {
      vi.useRealTimers();
    }
  });

  it("US-QS-32 the keyboard path: Enter waters, and Enter again takes it back", async () => {
    const fetchFn = newEntry();
    vi.stubGlobal("fetch", fetchFn);
    show();
    const button = waterButton();
    button.focus();
    await userEvent.keyboard("{Enter}");
    await undoButton();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(waterButton()).toBe(button));
    expect(requests(fetchFn)).toEqual(["/watering", "/watering/unwater"]);
  });

  it("US-QS-23 · US-QS-32 a held Enter writes once and never takes the entry back", async () => {
    const fetchFn = newEntry();
    vi.stubGlobal("fetch", fetchFn);
    show();
    const button = waterButton();
    button.focus();
    // Four keydowns of one press, 50 ms apart: the write has answered before the first repeat.
    await userEvent.setup({ delay: 50 }).keyboard("{Enter>4/}");
    expect(await undoButton()).toBe(button);
    expect(requests(fetchFn)).toEqual(["/watering"]);
    // Only Enter is held back: a held Tab that arrives here still moves on.
    expect(fireEvent.keyDown(button, { key: "Tab", repeat: true })).toBe(true);
  });

  it("US-QS-32 the second tap of a double tap does not undo what the first one entered", async () => {
    const fetchFn = newEntry();
    vi.stubGlobal("fetch", fetchFn);
    show();
    const button = waterButton();
    fireEvent.click(button, { detail: 1 });
    await undoButton();
    fireEvent.click(button, { detail: 2 });
    expect(requests(fetchFn)).toEqual(["/watering"]);
    expect(screen.getByRole("button", { name: UNDO })).toBe(button);
  });

  it("US-QS-32 while the undo runs the button is aria-disabled and a second tap sends nothing more", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((done) => {
      release = done;
    });
    const fetchFn = serving(async (url) => {
      if (pathOf(url) !== "/watering/unwater")
        return Response.json({ date: "2026-11-20", specimens: ["e1"], created: 1 });
      await gate;
      return Response.json({ date: "2026-11-20", specimens: ["e1"], removed: 1 });
    });
    vi.stubGlobal("fetch", fetchFn);
    show();
    const button = waterButton();
    await userEvent.click(button);
    await undoButton();
    await userEvent.click(button);
    await vi.waitFor(() => expect(button.getAttribute("aria-disabled")).toBe("true"));
    await userEvent.click(button);
    expect(requests(fetchFn)).toEqual(["/watering", "/watering/unwater"]);
    release();
    await waitFor(() => expect(waterButton()).toBe(button));
    expect(button.getAttribute("aria-disabled")).toBeNull();
  });

  it("US-QS-15 · SG-FEED-02 · SG-FEED-04 the result is announced once through the shared live region, and the button adds none", async () => {
    vi.stubGlobal("fetch", newEntry());
    const announce = vi.fn();
    render(
      <AnnouncerContext.Provider value={{ announce, buffer: vi.fn(), note: null }}>
        <WaterAction
          api="http://api"
          token={async () => "tok"}
          specimen={{ id: "e1", name: "Aloe" }}
          resultHost={host}
        />
      </AnnouncerContext.Provider>,
    );
    await userEvent.click(waterButton());
    const undo = await undoButton();
    expect(announce).toHaveBeenCalledOnce();
    expect(announce).toHaveBeenCalledWith("Gegossen heute. Rückgängig möglich.");
    // No `aria-live`, no `role="status"` and no `role="alert"` around the button: the announcer is the one channel.
    expect(undo.closest("[aria-live], [role=status], [role=alert]")).toBeNull();
  });

  it("US-QS-32 'Rückgängig' with nothing left to remove says so honestly, not as restored", async () => {
    const fetchFn = serving(async (url) =>
      pathOf(url) === "/watering/unwater"
        ? Response.json({ date: "2026-11-19", specimens: ["e1"], removed: 0 })
        : Response.json({ date: "2026-11-19", specimens: ["e1"], created: 1 }),
    );
    vi.stubGlobal("fetch", fetchFn);
    show();
    const button = waterButton();
    await userEvent.click(button);
    await undoButton();
    await userEvent.click(button);
    await vi.waitFor(() =>
      expect(said()).toBe("Nichts mehr rückgängig zu machen – der Eintrag ist schon weg."),
    );
    expect(JSON.parse(String(writes(fetchFn)[1]?.[1]?.body))).toMatchObject({
      specimenIds: ["e1"],
      date: "2026-11-19",
    });
    expect(waterButton()).toBe(button);
  });
});

describe("US-QS-32 a watering that was already entered today: 'Zuletzt gegossen: heute' (SG-SHAPE-09)", () => {
  it("US-QS-32 · SG-FEED-01 has nothing to undo: the button stays 'Gießen' and the line is announced once, no toast", async () => {
    vi.stubGlobal("fetch", alreadyThere());
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date(2026, 10, 20, 12));
      show();
      const button = waterButton();
      await userEvent.click(button);
      await screen.findByText("Zuletzt gegossen: heute", { selector: "p" });
      expect(waterButton()).toBe(button);
      expect(said()).toBe("Zuletzt gegossen: heute");
      expect(screen.queryByRole("status")).toBeNull();
      expect(screen.queryByRole("button", { name: UNDO })).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("US-QS-32 · US-MON-05 · SG-SHAPE-09 the line stands in the place of 'Überblick', nothing under the quick actions (issue 3110)", async () => {
    vi.stubGlobal("fetch", alreadyThere());
    show();
    await userEvent.click(waterButton());
    const line = await screen.findByText(/^Zuletzt gegossen: /, { selector: "p" });
    expect(overview.contains(line)).toBe(true);
    // Nothing is drawn under the quick actions or next to the button, and the line lies over nothing.
    expect(host.childElementCount).toBe(0);
    expect(waterButton().parentElement?.contains(line)).toBe(false);
    expect(line.className.split(" ")).not.toContain("absolute");
  });

  it("US-QS-32 · date-and-timezone the line says 'gestern' for an entry of the day before, read against the keeper's day", async () => {
    vi.stubGlobal("fetch", alreadyThere("2026-11-19"));
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date(2026, 10, 20, 12));
      show();
      await userEvent.click(waterButton());
      await screen.findByText("Zuletzt gegossen: gestern", { selector: "p" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("US-QS-32 · SG-FEED-04 on a tab without that place no line is drawn anywhere; the live region still says it (issue 3110)", async () => {
    vi.stubGlobal("fetch", alreadyThere());
    const view = show(host, null);
    await userEvent.click(waterButton());
    await waitFor(() => expect(said()).toMatch(/^Zuletzt gegossen: /));
    expect(screen.queryByText(/^Zuletzt gegossen: /, { selector: "p" })).toBeNull();
    expect(host.childElementCount).toBe(0);
    expect(view.container.querySelector("p")).toBeNull();
    // Back on "Überblick" the place is there again and the line stands in it.
    view.rerender(action(host, overview));
    const line = await screen.findByText(/^Zuletzt gegossen: /, { selector: "p" });
    expect(overview.contains(line)).toBe(true);
  });
});

describe("US-MON-05 · US-QS-32 'Zuletzt gegossen' stands from the opening of the page and shows the server's value (issue 3124)", () => {
  const line = () => overview.textContent;
  const freeze = () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 20, 12));
  };
  afterEach(() => vi.useRealTimers());

  it("US-MON-05 the label stands alone while the read is on its way, then the day of the latest entry", async () => {
    freeze();
    let release: () => void = () => undefined;
    const gate = new Promise<void>((done) => {
      release = done;
    });
    const fetchFn = vi.fn<typeof fetch>(async () => {
      await gate;
      return Response.json({ lastWateredOn: "2026-11-19" });
    });
    vi.stubGlobal("fetch", fetchFn);
    show();
    expect(line()).toBe("Zuletzt gegossen:");
    release();
    await waitFor(() => expect(line()).toBe("Zuletzt gegossen: gestern"));
    expect(fetchFn.mock.calls.map(([url]) => pathOf(url))).toEqual([READ]);
  });

  it("US-MON-05 P-08 without an entry it says 'unbekannt'", async () => {
    vi.stubGlobal("fetch", newEntry(null));
    show();
    await waitFor(() => expect(line()).toBe("Zuletzt gegossen: unbekannt"));
  });

  it("US-MON-05 P-10 a failed read says 'nicht geladen', not 'unbekannt'", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () =>
        Response.json({ error: { code: "specimen.not_found", text: "raw" } }, { status: 404 }),
      ),
    );
    show();
    await waitFor(() => expect(line()).toBe("Zuletzt gegossen: nicht geladen"));
  });

  it("US-MON-05 after 'Gießen' and after 'Rückgängig' it shows what the server holds, read again", async () => {
    freeze();
    const fetchFn = newEntry("2026-11-19");
    vi.stubGlobal("fetch", fetchFn);
    show();
    await waitFor(() => expect(line()).toBe("Zuletzt gegossen: gestern"));
    const button = waterButton();
    await userEvent.click(button);
    await waitFor(() => expect(line()).toBe("Zuletzt gegossen: heute"));
    await userEvent.click(button);
    await waitFor(() => expect(line()).toBe("Zuletzt gegossen: gestern"));
    expect(requests(fetchFn)).toEqual(["/watering", "/watering/unwater"]);
    expect(fetchFn.mock.calls.filter(([url]) => pathOf(url) === READ)).toHaveLength(3);
  });

  /** Lets what is on its way arrive. */
  const settle = () => act(() => new Promise<void>((done) => void setTimeout(done, 0)));

  /** A server that holds every read of the line until the test answers it with what the server held when it looked. */
  const heldReads = () => {
    const server = newEntry();
    const reads: ((lastWateredOn: string | null) => void)[] = [];
    const fetchFn = vi.fn<typeof fetch>((url, init) =>
      pathOf(url) === READ
        ? new Promise<Response>((done) => {
            reads.push((lastWateredOn) => done(Response.json({ lastWateredOn })));
          })
        : server(url, init),
    );
    /** Answers the reads asked so far, the older ones first. */
    const answer = async (...held: (string | null)[]) => {
      reads.forEach((read, i) => read(held[i] ?? null));
      await settle();
    };
    return { fetchFn, answer };
  };

  it("US-MON-05 a 'Gießen' answered while the first read is on its way does not leave the older answer", async () => {
    freeze();
    const { fetchFn, answer } = heldReads();
    vi.stubGlobal("fetch", fetchFn);
    show();
    await userEvent.click(waterButton());
    await undoButton();
    await settle();
    // The first read looked before the write, a later one after it.
    await answer(null, "2026-11-20");
    await waitFor(() => expect(line()).toBe("Zuletzt gegossen: heute"));
  });

  it("US-MON-05 a 'Rückgängig' answered while a read is still on its way does not leave the watered day", async () => {
    freeze();
    const { fetchFn, answer } = heldReads();
    vi.stubGlobal("fetch", fetchFn);
    show();
    await userEvent.click(waterButton());
    const undo = await undoButton();
    await settle();
    await userEvent.click(undo);
    await screen.findByRole("button", { name: WATER });
    await settle();
    // Every read before the last looked between the write and the undo, the last one after the undo.
    await answer("2026-11-20", "2026-11-20", null);
    await waitFor(() => expect(line()).toBe("Zuletzt gegossen: unbekannt"));
  });
});

describe("US-QS-32 · SG-BTN-01 the watering button of a plant is tinted, not outlined (FX-39 sweep 3)", () => {
  it("US-QS-32 · SG-BTN-01 'Gießen' is a tinted button without a border", () => {
    vi.stubGlobal("fetch", newEntry());
    show();
    const button = waterButton();
    expect(isTinted(button)).toBe(true);
    expect(hasOwnBorder(button)).toBe(false);
  });
});
