// @vitest-environment jsdom
import type { ReactElement } from "react";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { byTextContent } from "@/shared/testing/by-text-content";
import { WishlistPage } from "../wishlist-page/wishlist-page";
import { hasErrorMark } from "@/shared/testing/refusal-mark";

// US-WUN-05: from the purchase to the plant: "Pflanze anlegen" after "Gekauft" and in the history, the link state, and
// US-WUN-03 "Wieder offen" on the pages "Gekauft" and "Verworfen" (US-QS-32). The page of a wish and its discard are in
// the tests of the wishlist page.
// The layers are dialogs and drawers; jsdom lacks pointer capture, which they use.
Element.prototype.setPointerCapture ??= () => undefined;
Element.prototype.releasePointerCapture ??= () => undefined;

const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));
const token = async () => "tok";
/** Renders in a router, because the layers live in the address (US-QS-22); `url` opens a layer. */
const view = (ui: ReactElement, url = "/") =>
  render(<MemoryRouter initialEntries={[url]}>{ui}</MemoryRouter>);

const candidate = {
  id: "w1",
  name: "Calathea orbifolia",
  german: "Korbmarante",
  title: "Korbmarante (Calathea orbifolia)",
  zone: { id: "z3", name: "Fenster 3" },
  stock: 1,
  zoneText: "Fenster 3 — 1 Pflanze",
  difficulty: 2,
  reasoning: null,
  image: null,
  priority: { kind: "thinnest", text: "Die Zone mit den wenigsten Pflanzen (1)." },
};
const candidates = (open: unknown[]) => ({
  candidates: open,
  zones: [],
  hint: { text: "Als Nächstes dran: Korbmarante.", nextAction: "Besorge diese Pflanze zuerst." },
  duplicates: [],
  unfit: [],
  duplicateHint: null,
  replenishment: {
    buffer: 2,
    zones: [],
    discoverZone: null,
    actions: { discover: false, suggestions: false },
    nextAction: null,
  },
});
const BOUGHT_HINT = {
  text: "„Korbmarante (Calathea orbifolia)“ ist als gekauft vermerkt.",
  nextAction: "Tippe auf „Pflanze anlegen“.",
};
const REOPEN_HINT = {
  text: "„Korbmarante (Calathea orbifolia)“ ist wieder offen und steht auf der Wunschliste.",
  nextAction: "Tippe bei ihm auf „Gekauft“ oder „Verwerfen“, sobald du dich entschieden hast.",
};
const history = (entries: { id: string; title: string; specimenId: string | null }[]) => ({
  bought: entries.map((e) => ({ ...e, name: e.title, german: null, image: null })),
  hint: {
    text: `${entries.length} Wünsche sind als gekauft vermerkt.`,
    nextAction: "Lege sie an.",
  },
});
const discardedOf = (titles: string[]) => ({
  discarded: titles.map((title, i) => ({
    id: `d${i}`,
    name: title,
    title,
    german: null,
    image: null,
  })),
  hint: {
    text: titles.length === 0 ? "Kein Wunsch ist verworfen." : "1 Wunsch ist verworfen.",
    nextAction: "Ein verworfener Wunsch bleibt gespeichert.",
  },
});

const refused = (refusal: { status: number; code: string }) =>
  response(refusal.status, { error: { code: refusal.code, text: "roh vom Server" } });

/** "Wieder offen" on the fake server: the wish leaves the bought and the discarded list and is a candidate again. */
function reopened(
  state: {
    open: unknown[];
    bought: ReturnType<typeof history>;
    discarded: ReturnType<typeof discardedOf>;
  },
  id: string,
) {
  state.bought = history(
    state.bought.bought
      .filter((w) => w.id !== id)
      .map(({ id: wishId, title, specimenId }) => ({ id: wishId, title, specimenId })),
  );
  const rest = state.discarded.discarded.filter((w) => w.id !== id);
  state.discarded = {
    discarded: rest,
    hint: {
      text: rest.length === 0 ? "Kein Wunsch ist verworfen." : state.discarded.hint.text,
      nextAction: state.discarded.hint.nextAction,
    },
  };
  state.open = [candidate];
  return response(200, { changed: true, wish: { id, status: "wishlist" }, hint: REOPEN_HINT });
}

interface Setup {
  open?: unknown[];
  bought?: ReturnType<typeof history>;
  discarded?: ReturnType<typeof discardedOf>;
  refusal?: { status: number; code: string };
}
function server(setup: Setup = {}) {
  const state = {
    open: setup.open ?? [candidate],
    bought: setup.bought ?? history([]),
    discarded: setup.discarded ?? discardedOf([]),
  };
  const fetchFn = vi.fn<typeof fetch>(async (url, init) => {
    const path = new URL(String(url)).pathname;
    if (path === "/wishes/candidates") return response(200, candidates(state.open));
    if (path === "/wishes/bought") return response(200, state.bought);
    if (path === "/wishes/discarded") return response(200, state.discarded);
    if (init?.method === "POST" && path === "/wishes/w1/buy") {
      state.open = [];
      state.bought = history([{ id: "w1", title: candidate.title, specimenId: null }]);
      return response(200, {
        changed: true,
        wish: { id: "w1", status: "bought" },
        hint: BOUGHT_HINT,
      });
    }
    const reopen = /^\/wishes\/([^/]+)\/reopen$/.exec(path);
    if (init?.method === "POST" && reopen) {
      if (setup.refusal) return refused(setup.refusal);
      return reopened(state, String(reopen[1]));
    }
    return response(404, {});
  });
  vi.stubGlobal("fetch", fetchFn);
  return fetchFn;
}
const posts = (f: ReturnType<typeof server>) =>
  f.mock.calls.filter(([, i]) => i?.method === "POST");

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("US-WUN-05 the way from the purchase to the specimen", () => {
  it("US-WUN-05 after 'Gekauft' the confirmation offers 'Pflanze anlegen' and hands the wish over", async () => {
    server();
    const onCreateSpecimen = vi.fn();
    view(
      <WishlistPage api="http://api" token={token} onCreateSpecimen={onCreateSpecimen} />,
      "/collection/wish/w1",
    );
    await userEvent.click(await screen.findByRole("button", { name: "Gekauft" }));
    // The page reloads its data after the write and may replace the status node under the click; ask again until it lands.
    await waitFor(async () => {
      const status = (await screen.findByText(byTextContent(BOUGHT_HINT.text))).closest(
        '[role="status"]',
      ) as HTMLElement;
      // #2175 · SG-TYPE-06: the hint carries the species name, its scientific part italic.
      expect(within(status).getByText("Calathea orbifolia").tagName).toBe("I");
      await userEvent.click(within(status).getByRole("button", { name: "Pflanze anlegen" }));
      expect(onCreateSpecimen).toHaveBeenCalledWith({
        id: "w1",
        name: "Calathea orbifolia",
        german: "Korbmarante",
        title: "Korbmarante (Calathea orbifolia)",
      });
    });
  });

  it("US-WUN-05 the history offers 'Pflanze anlegen' for a bought wish without a specimen", async () => {
    server({ open: [], bought: history([{ id: "w1", title: candidate.title, specimenId: null }]) });
    const onCreateSpecimen = vi.fn();
    view(
      <WishlistPage api="http://api" token={token} onCreateSpecimen={onCreateSpecimen} />,
      "/?list=bought",
    );
    const list = await screen.findByRole("grid", { name: "Gekaufte Wünsche" });
    await userEvent.click(
      within(list).getByRole("button", { name: `Pflanze anlegen: ${candidate.title}` }),
    );
    expect(onCreateSpecimen).toHaveBeenCalledWith(expect.objectContaining({ id: "w1" }));
  });

  it("US-QS-32 · SG-BTN-02 the Gekauft list has no filled button with two wishes: each row's Pflanze anlegen is tinted", async () => {
    server({
      open: [],
      bought: history([
        { id: "w1", title: candidate.title, specimenId: null },
        { id: "w2", title: "Monstera deliciosa", specimenId: null },
      ]),
    });
    view(
      <WishlistPage api="http://api" token={token} onCreateSpecimen={vi.fn()} />,
      "/?list=bought",
    );
    const list = await screen.findByRole("grid", { name: "Gekaufte Wünsche" });
    const buttons = within(list).getAllByRole("button", { name: /^Pflanze anlegen: / });
    expect(buttons).toHaveLength(2);
    for (const b of buttons) {
      expect(b.className.split(/\s+/)).toContain("bg-accent");
      expect(b.className.split(/\s+/)).not.toContain("bg-primary");
    }
    // "Wieder offen" (US-WUN-03) is the undo beside it: plain, so each row holds one tinted button and none is filled.
    for (const b of within(list).getAllByRole("button", { name: /^Wieder offen: / }))
      expect(b.className.split(/\s+/)).not.toContain("bg-primary");
  });

  it("US-WUN-05 · US-QS-32 a linked wish says 'Pflanze angelegt', opens the plant and offers no second specimen", async () => {
    server({ open: [], bought: history([{ id: "w1", title: candidate.title, specimenId: "s1" }]) });
    view(
      <WishlistPage api="http://api" token={token} onCreateSpecimen={vi.fn()} />,
      "/?list=bought",
    );
    const list = await screen.findByRole("grid", { name: "Gekaufte Wünsche" });
    expect(list.textContent).toContain("Pflanze angelegt");
    expect(list.textContent).not.toContain("→");
    expect(within(list).getByRole("link").getAttribute("href")).toBe("/collection/plant/s1");
    expect(within(list).queryByRole("button")).toBeNull();
  });

  it("US-WUN-05 without a hand-over the page shows no 'Pflanze anlegen'", async () => {
    server({ open: [], bought: history([{ id: "w1", title: candidate.title, specimenId: null }]) });
    view(<WishlistPage api="http://api" token={token} />, "/?list=bought");
    await screen.findByRole("grid", { name: "Gekaufte Wünsche" });
    expect(screen.queryByRole("button", { name: /Pflanze anlegen/ })).toBeNull();
  });
});

describe("US-WUN-03 'Wieder offen' brings a bought or discarded wish back", () => {
  const discardedLayer = () => ({
    open: [],
    discarded: {
      discarded: [
        { id: "w1", name: candidate.name, title: candidate.title, german: null, image: null },
      ],
      hint: {
        text: "1 Wunsch ist verworfen.",
        nextAction: "Mit „Wieder offen“ holst du ihn zurück.",
      },
    },
  });

  it("US-WUN-03 each row of 'Verworfen' offers 'Wieder offen: <title>' as a tinted button with the touch size of its sibling actions", async () => {
    server(discardedLayer());
    view(<WishlistPage api="http://api" token={token} />, "/?list=discarded");
    const list = await screen.findByRole("grid", { name: "Verworfene Wünsche" });
    const button = within(list).getByRole("button", { name: `Wieder offen: ${candidate.title}` });
    expect(button.textContent).toBe("Wieder offen");
    expect(button.className.split(/\s+/)).toContain("bg-accent");
    expect(button.className).toContain("min-h-[48px]");
  });

  it("US-WUN-03 'Wieder offen' on a discarded wish asks no question, sends the write with a repeat-guard key, says where the wish is now and takes it out of 'Verworfen'", async () => {
    const f = server(discardedLayer());
    view(<WishlistPage api="http://api" token={token} />, "/?list=discarded");
    await userEvent.click(
      await screen.findByRole("button", { name: `Wieder offen: ${candidate.title}` }),
    );
    const done = await screen.findByText(byTextContent(REOPEN_HINT.text));
    expect(done.closest('[role="status"]')?.textContent).toContain(REOPEN_HINT.nextAction);
    expect(screen.queryByText(/Wirklich/)).toBeNull();
    const sent = posts(f);
    expect(sent).toHaveLength(1);
    expect(String(sent[0]?.[0])).toBe("http://api/wishes/w1/reopen");
    expect(new Headers(sent[0]?.[1]?.headers).get("Idempotency-Key")).toBeTruthy();
    expect(await screen.findByText(/Kein Wunsch ist verworfen\./)).toBeTruthy();
    expect(screen.queryByRole("grid", { name: "Verworfene Wünsche" })).toBeNull();
  });

  it("US-WUN-03 a bought wish without a specimen offers 'Wieder offen', a bought wish with one does not", async () => {
    server({
      open: [],
      bought: history([
        { id: "w1", title: candidate.title, specimenId: null },
        { id: "w2", title: "Monstera deliciosa", specimenId: "s1" },
      ]),
    });
    view(
      <WishlistPage api="http://api" token={token} onCreateSpecimen={vi.fn()} />,
      "/?list=bought",
    );
    const list = await screen.findByRole("grid", { name: "Gekaufte Wünsche" });
    expect(
      within(list).getByRole("button", { name: `Wieder offen: ${candidate.title}` }),
    ).toBeTruthy();
    expect(within(list).queryByRole("button", { name: /Monstera deliciosa/ })).toBeNull();
    expect(list.textContent).toContain("Pflanze angelegt");
  });

  it("US-WUN-03 'Wieder offen' on a bought wish sends the write, says the wish is on the wishlist and takes it out of 'Gekauft'", async () => {
    const f = server({
      open: [],
      bought: history([{ id: "w1", title: candidate.title, specimenId: null }]),
    });
    view(<WishlistPage api="http://api" token={token} />, "/?list=bought");
    await userEvent.click(
      await screen.findByRole("button", { name: `Wieder offen: ${candidate.title}` }),
    );
    expect(await screen.findByText(byTextContent(REOPEN_HINT.text))).toBeTruthy();
    expect(posts(f).map(([url]) => String(url))).toEqual(["http://api/wishes/w1/reopen"]);
    await vi.waitFor(() =>
      expect(screen.queryByRole("grid", { name: "Gekaufte Wünsche" })).toBeNull(),
    );
    expect(screen.getByText(/0 Wünsche sind als gekauft vermerkt\./)).toBeTruthy();
  });

  it("US-WUN-03 · US-QS-32 · SG-STATE-03 a stale page that reopens a wish with a specimen shows the error card with the German text of wish.has_specimen, never the raw server text (P-10)", async () => {
    server({
      ...discardedLayer(),
      refusal: { status: 409, code: "wish.has_specimen" },
    });
    view(<WishlistPage api="http://api" token={token} />, "/?list=discarded");
    await userEvent.click(
      await screen.findByRole("button", { name: `Wieder offen: ${candidate.title}` }),
    );
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Aus diesem Wunsch ist schon eine Pflanze geworden.");
    expect(alert.textContent).not.toContain("roh vom Server");
    expect(hasErrorMark(alert)).toBe(true);
    expect(screen.getByRole("grid", { name: "Verworfene Wünsche" })).toBeTruthy();
  });

  it("US-WUN-03 · US-QS-32 'Wieder offen' shows the write and keeps the focus, so a double tap writes once", async () => {
    let release: (r: Response) => void = () => {};
    const fetchFn = vi.fn<typeof fetch>(async (url, init) => {
      const path = new URL(String(url)).pathname;
      if (path === "/wishes/candidates") return response(200, candidates([]));
      if (path === "/wishes/bought") return response(200, history([]));
      if (path === "/wishes/discarded") return response(200, discardedLayer().discarded);
      if (init?.method === "POST") return new Promise<Response>((resolve) => (release = resolve));
      return response(404, {});
    });
    vi.stubGlobal("fetch", fetchFn);
    view(<WishlistPage api="http://api" token={token} />, "/?list=discarded");
    const button = (await screen.findByRole("button", {
      name: `Wieder offen: ${candidate.title}`,
    })) as HTMLButtonElement;
    await userEvent.click(button);
    await vi.waitFor(() => expect(button.getAttribute("aria-busy")).toBe("true"));
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(button.disabled).toBe(false);
    expect(document.activeElement).toBe(button);
    await userEvent.click(button);
    release(
      new Response(
        JSON.stringify({
          changed: true,
          wish: { id: "w1", status: "wishlist" },
          hint: REOPEN_HINT,
        }),
        { status: 200 },
      ),
    );
    await screen.findByText(byTextContent(REOPEN_HINT.text));
    expect(fetchFn.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(1);
  });
});
