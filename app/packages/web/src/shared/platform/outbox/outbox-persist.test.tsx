// @vitest-environment jsdom
// US-QS-30: a write logged without a network waits on the device. It survives closing the app, is sent once, in order, with
// its own repeat key and the day it was logged, stays with its account, and never disappears silently. A "restart" here is
// a new module instance over the same device storage.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const USER = "oidc.user:http://localhost:18081/realms/pflanzendex:pflanzendex-web";
const PREFIX = "pflanzendex.outbox:";
const BERLIN = "Europe/Berlin";

const signIn = (sub: string) =>
  localStorage.setItem(USER, JSON.stringify({ access_token: `token-of-${sub}`, profile: { sub } }));
const online = (value: boolean) =>
  Object.defineProperty(navigator, "onLine", { configurable: true, value });
const stored = () => Object.keys(localStorage).filter((key) => key.startsWith(PREFIX));

type Sent = { url: string; body: unknown; key: string | undefined; auth: string | undefined };
const sent: Sent[] = [];
const realFetch = globalThis.fetch;
const ok = (value: unknown = {}) => new Response(JSON.stringify(value), { status: 200 });
const refuse = (status: number, code: string) =>
  new Response(JSON.stringify({ error: { code, text: code } }), { status });

/** The server: records every request and answers it; an answer may throw, as a lost connection does. */
function serve(answer: (request: Sent, nth: number) => Response = () => ok()) {
  globalThis.fetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    const headers = init?.headers as Record<string, string>;
    const request = {
      url: String(url),
      body: init?.body === undefined ? undefined : JSON.parse(String(init.body)),
      key: headers["Idempotency-Key"],
      auth: headers.Authorization,
    };
    sent.push(request);
    return answer(request, sent.length);
  });
}

const announce = vi.fn<(message: string, shown?: string | null) => void>();
/** The note on screen: the last `shown` argument. */
const note = () => announce.mock.calls.filter((call) => call[1] !== undefined).at(-1)?.[1] ?? "";

const opened: { resetOutbox: () => Promise<void> }[] = [];
/** A new page of the app: only the device storage is left of the one before. */
async function open() {
  vi.resetModules();
  const box = await import("./outbox");
  const store = await import("./store");
  const notices = await import("./refused-notices/refused-notices");
  opened.push(box);
  return { ...box, store, ...notices };
}
type App = Awaited<ReturnType<typeof open>>;

type Tap = { key: string; path: string; body?: unknown; label?: string; day?: boolean };
/** A tap without a network: the write is handed to the buffer. */
function tap(app: App, t: Tap, after: () => void = () => undefined) {
  return app.bufferWrite(announce, {
    token: async () => "tab-token",
    request: {
      method: "POST",
      url: `http://api${t.path}`,
      body: t.body ?? { timeZone: BERLIN },
      key: t.key,
      ...(t.day ? { day: true } : {}),
    },
    success: t.label ?? `${t.key} gesichert.`,
    after,
  });
}

/** The app is open again and signed in: the frame connects the buffer. */
function connect(app: App, token: () => Promise<string | undefined> = async () => "fresh-token") {
  const delivered = vi.fn();
  app.connectOutbox({ announce, token, delivered });
  return delivered;
}

const water = (key: string, ids: string[], label = `${key} gegossen.`): Tap => ({
  key,
  path: "/watering",
  body: { specimenIds: ids, timeZone: BERLIN },
  day: true,
  label,
});

beforeEach(() => {
  localStorage.clear();
  sent.length = 0;
  announce.mockClear();
  signIn("A");
  online(false);
  serve();
});
afterEach(async () => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  // The pages of this test stop listening.
  for (const page of opened.splice(0)) await page.resetOutbox();
  globalThis.fetch = realFetch;
  online(true);
  localStorage.clear();
});

describe("US-QS-30: entries that wait survive closing the app", () => {
  it("stores the entry without a token, and after a restart sends it once with its key", async () => {
    const first = await open();
    void tap(first, { key: "k1", path: "/watering", label: "Monstera als gegossen eingetragen." });
    expect(stored()).toEqual([`${PREFIX}A:k1`]);
    expect(localStorage.getItem(`${PREFIX}A:k1`)).not.toContain("token");

    online(true);
    const app = await open();
    const delivered = connect(app);
    await vi.waitFor(() => expect(delivered).toHaveBeenCalledTimes(1));
    expect(sent).toEqual([expect.objectContaining({ key: "k1", auth: "Bearer fresh-token" })]);
    expect(stored()).toEqual([]);
    expect(note()).toBe("Nachträglich gesendet: Monstera als gegossen eingetragen.");

    await app.deliverBuffered();
    expect(sent).toHaveLength(1);
  });

  it("sends the entries in the order they were logged", async () => {
    const first = await open();
    for (const key of ["one", "two", "three"]) void tap(first, { key, path: `/p/${key}` });
    online(true);
    const app = await open();
    connect(app);
    await vi.waitFor(() => expect(sent).toHaveLength(3));
    expect(sent.map((s) => s.key)).toEqual(["one", "two", "three"]);
    expect(note()).toBe("3 Änderungen nachträglich gesendet.");
  });

  it("says after a restart how many entries wait and names them", async () => {
    const first = await open();
    void tap(first, { key: "a", path: "/a", label: "Monstera gegossen." });
    void tap(first, { key: "b", path: "/b", label: "Ficus gedüngt." });
    const app = await open();
    connect(app);
    expect(note()).toBe(
      "Du bist offline. 2 Änderungen werden gesendet, sobald du wieder online bist: Monstera gegossen, Ficus gedüngt.",
    );
  });

  it("names at most three of many waiting entries", async () => {
    const app = await open();
    for (const n of [1, 2, 3, 4, 5]) void tap(app, { key: `k${n}`, path: "/p", label: `E${n}.` });
    expect(note()).toContain("5 Änderungen");
    expect(note()).toContain("E1, E2, E3 und 2 weitere.");
  });

  it("asks for a token only when it can send, and keeps the entries without one", async () => {
    const first = await open();
    void tap(first, { key: "k1", path: "/a" });
    online(true);
    const app = await open();
    const token = vi.fn(async () => undefined);
    connect(app, token);
    await vi.waitFor(() => expect(token).toHaveBeenCalled());
    await app.deliverBuffered();
    expect(sent).toEqual([]);
    expect(stored()).toHaveLength(1);
    expect(note()).toContain("Noch nicht gesendet.");
  });

  it.each([
    ["no answer", undefined],
    ["idempotency.in_progress", 409],
    ["request.rate_limited", 429],
    ["system.database_unavailable", 503],
    ["access.not_signed_in", 401],
  ])("keeps the entry and the ones behind it on %s", async (code, status) => {
    const first = await open();
    void tap(first, { key: "k1", path: "/a" });
    void tap(first, { key: "k2", path: "/b" });
    online(true);
    serve(() => {
      if (status === undefined) throw new TypeError("offline");
      return refuse(status, code);
    });
    const app = await open();
    connect(app);
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    await app.deliverBuffered();
    expect(sent.every((s) => s.key === "k1")).toBe(true);
    expect(stored()).toHaveLength(2);
  });

  it("sends again when the app comes to the foreground", async () => {
    const first = await open();
    void tap(first, { key: "k1", path: "/a" });
    online(true);
    serve((_, nth) => {
      if (nth === 1) throw new TypeError("offline");
      return ok();
    });
    const app = await open();
    connect(app);
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.waitFor(() => expect(stored()).toEqual([]));
  });

  it("does not send an entry older than 60 days, and says so until it is dismissed", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-01-01T10:00:00Z"));
    const first = await open();
    void tap(first, { key: "k1", path: "/a", label: "Monstera gegossen." });
    vi.setSystemTime(new Date("2026-03-03T10:00:00Z"));
    online(true);
    const app = await open();
    connect(app);
    render(<app.RefusedNotices />);
    await screen.findByText(/älter als 60 Tage/);
    expect(sent).toEqual([]);
    expect(screen.getByRole("alert").textContent).toContain("Nicht gesendet: Monstera gegossen.");
  });
});

describe("US-QS-30: a refusal after a restart is never lost", () => {
  it("shows the entry's name and the reason until the keeper dismisses it, also after another restart", async () => {
    const first = await open();
    void tap(first, { key: "k1", path: "/a", label: "Monstera gegossen." });
    online(true);
    serve(() => refuse(403, "access.denied"));
    const app = await open();
    connect(app);
    render(<app.RefusedNotices />);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(
      "Nicht gesendet: Monstera gegossen. Darauf hast du keinen Zugriff.",
    );
    cleanup();

    const later = await open();
    connect(later);
    render(<later.RefusedNotices />);
    await later.deliverBuffered();
    expect(sent).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Hinweis schließen" }));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(stored()).toEqual([]);
  });

  it("drops a refused silent write without a notice", async () => {
    const first = await open();
    void tap(first, { key: "k1", path: "/seen", label: "" });
    expect(note()).toBe("");
    online(true);
    serve(() => refuse(403, "access.denied"));
    const app = await open();
    connect(app);
    await vi.waitFor(() => expect(stored()).toEqual([]));
  });
});

describe("US-QS-30: entries stay with their account", () => {
  it("neither names nor sends another account's entries, and sends them once that account is back", async () => {
    const first = await open();
    void tap(first, { key: "k1", path: "/a", label: "Monstera gegossen." });
    signIn("B");
    online(true);
    announce.mockClear();
    const other = await open();
    const token = vi.fn(async () => "token-of-B");
    connect(other, token);
    render(<other.RefusedNotices />);
    await other.deliverBuffered();
    expect(sent).toEqual([]);
    expect(token).not.toHaveBeenCalled();
    expect(note()).toBe("");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(stored()).toEqual([`${PREFIX}A:k1`]);

    signIn("A");
    await other.deliverBuffered();
    expect(sent).toHaveLength(1);
  });
});

describe("US-QS-30: storage that cannot keep an entry", () => {
  it("keeps the entry in memory, says to keep the app open, and still sends it", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    const app = await open();
    void tap(app, { key: "k1", path: "/a", label: "Monstera gegossen." });
    expect(note()).toContain("Lass die App geöffnet");
    online(true);
    await app.deliverBuffered();
    expect(sent).toHaveLength(1);
  });

  it.each(["code", "token", "secret", "endpoint"])(
    "never stores a body with a %s field",
    async (field) => {
      const app = await open();
      void tap(app, { key: "k1", path: "/a", body: { [field]: "XYZ-SECRET" } });
      expect(JSON.stringify({ ...localStorage })).not.toContain("XYZ-SECRET");
      expect(note()).toContain("Lass die App geöffnet");
      online(true);
      await app.deliverBuffered();
      expect(sent[0]?.body).toEqual({ [field]: "XYZ-SECRET" });
    },
  );
});

describe("US-QS-30: two tabs", () => {
  it("sends one entry once, and the tab that tapped learns the answer", async () => {
    // Web Locks of one device: the callbacks of one name run one after the other.
    let queue: Promise<unknown> = Promise.resolve();
    Object.defineProperty(navigator, "locks", {
      configurable: true,
      value: {
        request: (_name: string, run: () => Promise<unknown>) => (queue = queue.then(run, run)),
      },
    });
    const after = vi.fn();
    const one = await open();
    const reply = tap(one, { key: "k1", path: "/a" }, after);
    const two = await open();
    online(true);
    connect(two);
    await Promise.all([two.deliverBuffered(), one.deliverBuffered()]);
    await expect(reply).resolves.toEqual(expect.objectContaining({ ok: true }));
    expect(sent).toHaveLength(1);
    expect(after).toHaveBeenCalledTimes(1);
    Reflect.deleteProperty(navigator, "locks");
  });
});

describe("US-QS-30: an entry keeps the day it was logged", () => {
  it("adds the keeper's local day to a buffered write that records one, and only to it", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    // 23:30 in Berlin on 10 January is still the 10th there.
    vi.setSystemTime(new Date("2026-01-10T22:30:00Z"));
    const first = await open();
    void tap(first, water("w", ["s1"]));
    void tap(first, { key: "plain", path: "/plain" });
    void tap(first, {
      key: "own",
      path: "/own",
      body: { date: "2026-01-02", timeZone: BERLIN },
      day: true,
    });
    vi.setSystemTime(new Date("2026-01-14T10:00:00Z"));
    online(true);
    const app = await open();
    connect(app);
    await vi.waitFor(() => expect(sent).toHaveLength(3));
    expect(sent.map((s) => s.body)).toEqual([
      { specimenIds: ["s1"], timeZone: BERLIN, date: "2026-01-10" },
      { timeZone: BERLIN },
      { date: "2026-01-02", timeZone: BERLIN },
    ]);
  });

  it("repeats a press whose first send was already answered without the added day", async () => {
    const first = await open();
    void tap(first, water("w", ["s1"]));
    online(true);
    serve((_, nth) => (nth === 1 ? refuse(409, "idempotency.key_conflict") : ok()));
    const app = await open();
    connect(app);
    await vi.waitFor(() => expect(stored()).toEqual([]));
    expect(sent.map((s) => s.key)).toEqual(["w", "w"]);
    expect(sent[1]?.body).toEqual({ specimenIds: ["s1"], timeZone: BERLIN });
  });
});

describe("US-QS-30: taking back a waiting entry", () => {
  const unwater = (date: string): Tap => ({
    key: "u",
    path: "/watering/unwater",
    body: { specimenIds: ["s1"], date, timeZone: BERLIN },
    label: "Rückgängig gemacht.",
  });
  const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: BERLIN }).format(new Date());

  it("removes a watering that was never sent together with its undo: nothing reaches the server", async () => {
    const app = await open();
    const watering = tap(app, water("w", ["s1"]));
    const undo = tap(app, unwater(today()));
    await expect(watering).resolves.toEqual(expect.objectContaining({ ok: true }));
    await expect(undo).resolves.toEqual(expect.objectContaining({ ok: true }));
    expect(stored()).toEqual([]);
    online(true);
    await app.deliverBuffered();
    expect(sent).toEqual([]);
  });

  it("removes a treatment done that was never sent together with its reopen", async () => {
    const app = await open();
    void tap(app, { key: "c", path: "/treatments/t1/complete", day: true });
    void tap(app, { key: "r", path: "/treatments/t1/reopen", day: true });
    expect(stored()).toEqual([]);
  });

  it("keeps another plant's watering and another treatment", async () => {
    const app = await open();
    void tap(app, water("w", ["s2"]));
    void tap(app, unwater(today()));
    void tap(app, { key: "c", path: "/treatments/t1/complete", day: true });
    void tap(app, { key: "r", path: "/treatments/t2/reopen", day: true });
    expect(stored()).toHaveLength(4);
  });

  it("queues the undo behind a watering whose answer is unknown, and names its refusal", async () => {
    const first = await open();
    void tap(first, water("w", ["s1"]));
    online(true);
    serve(() => {
      throw new TypeError("lost");
    });
    await first.deliverBuffered();
    online(false);
    void tap(first, unwater(today()));
    expect(stored()).toHaveLength(2);
    online(true);
    serve((request) => (request.url.endsWith("/unwater") ? refuse(403, "access.denied") : ok()));
    sent.length = 0;
    const app = await open();
    connect(app);
    render(<app.RefusedNotices />);
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Nicht gesendet: Rückgängig gemacht.",
    );
    expect(sent.map((s) => s.key)).toEqual(["w", "u"]);
  });
});

describe("US-QS-30: an entry that went away meanwhile stays away (P-04, P-10)", () => {
  const gone = () => localStorage.removeItem(`${PREFIX}A:k1`);
  const one: Tap = { key: "k1", path: "/a", label: "Monstera gegossen." };

  it("neither sends nor writes back an entry taken away while the token is fetched", async () => {
    const first = await open();
    void tap(first, one);
    online(true);
    const app = await open();
    const delivered = connect(app, async () => {
      gone();
      return "fresh-token";
    });
    await app.deliverBuffered();
    expect(sent).toEqual([]);
    expect(stored()).toEqual([]);
    expect(delivered).not.toHaveBeenCalled();
    expect(note()).not.toContain("gesendet:");
  });

  it("does not write back an entry dropped while its request is refused", async () => {
    const first = await open();
    void tap(first, one);
    online(true);
    serve(() => {
      gone();
      return refuse(400, "input.invalid");
    });
    const app = await open();
    connect(app);
    await app.deliverBuffered();
    expect(sent).toHaveLength(1);
    expect(stored()).toEqual([]);
  });

  it("does not tell a waiting hook it succeeded when a sign-out in another tab dropped its entry", async () => {
    const app = await open();
    const result = tap(app, one);
    localStorage.removeItem(USER);
    gone();
    window.dispatchEvent(new StorageEvent("storage", { key: `${PREFIX}A:k1` }));
    await expect(result).resolves.toMatchObject({
      ok: false,
      error: { code: "access.not_signed_in" },
    });
  });

  it("tells a waiting hook it succeeded when another tab sent its entry", async () => {
    const app = await open();
    const result = tap(app, one);
    gone();
    window.dispatchEvent(new StorageEvent("storage", { key: `${PREFIX}A:k1` }));
    await expect(result).resolves.toMatchObject({ ok: true });
  });
});

describe("US-QS-30: a server that does not answer is tried again by itself", () => {
  const passed = async (ms: number) => {
    await vi.advanceTimersByTimeAsync(ms);
    return sent.length;
  };

  it("tries again after a short while, then less often, until the entry is sent", async () => {
    const first = await open();
    void tap(first, { key: "k1", path: "/a" });
    online(true);
    serve((_, nth) => (nth < 4 ? refuse(503, "system.database_unavailable") : ok()));
    const app = await open();
    vi.useFakeTimers();
    connect(app);
    expect(await passed(0)).toBe(1);
    expect(await passed(4_999)).toBe(1);
    expect(await passed(1)).toBe(2);
    expect(await passed(14_999)).toBe(2);
    expect(await passed(1)).toBe(3);
    expect(await passed(60_000)).toBe(4);
    expect(stored()).toEqual([]);
    expect(await passed(3_600_000)).toBe(4);
  });

  it("does not try on its own without a network, and not after the buffer is closed", async () => {
    const first = await open();
    void tap(first, { key: "k1", path: "/a" });
    online(true);
    serve(() => {
      throw new TypeError("lost");
    });
    const app = await open();
    vi.useFakeTimers();
    connect(app);
    expect(await passed(0)).toBe(1);
    online(false);
    expect(await passed(3_600_000)).toBe(1);
    online(true);
    // The page is called directly: the event would reach the listeners of the page before, which this test leaves open.
    void app.deliverBuffered();
    expect(await passed(0)).toBe(2);
    const closed = app.resetOutbox();
    await passed(10);
    await closed;
    expect(vi.getTimerCount()).toBe(0);
    expect(await passed(3_600_000)).toBe(2);
  });
});

describe("US-QS-30: after a restart the same press does not log twice", () => {
  it("US-QS-30 keeps one entry for the same write again, and both presses get its answer", async () => {
    const first = await open();
    void tap(first, water("k1", ["a"]));
    const second = await open();
    const again = tap(second, water("k2", ["a"]));
    expect(stored()).toHaveLength(1);
    online(true);
    connect(second);
    await expect(again).resolves.toMatchObject({ ok: true });
    expect(sent.map((request) => request.key)).toEqual(["k1"]);
  });

  it("US-QS-30 keeps a write that differs from the last one, also when an earlier one is equal", async () => {
    const app = await open();
    void tap(app, water("k1", ["a"]));
    void tap(app, water("k2", ["b"]));
    // What waits in between may have undone the first, so this one is logged again.
    void tap(app, water("k3", ["a"]));
    expect(stored()).toHaveLength(3);
  });

  it("US-QS-30 keeps both of two equal writes that log no day, as two new items", async () => {
    const app = await open();
    const item = { path: "/equipment", body: { name: "Topf" } };
    void tap(app, { key: "k1", ...item });
    void tap(app, { key: "k2", ...item });
    expect(stored()).toHaveLength(2);
  });

  it("US-QS-30 keeps the same write of another day", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-03-01T12:00:00Z"));
    const app = await open();
    void tap(app, water("k1", ["a"]));
    vi.setSystemTime(new Date("2026-03-02T12:00:00Z"));
    void tap(app, water("k2", ["a"]));
    expect(stored()).toHaveLength(2);
  });
});

describe("US-QS-30: a friend code creation kept by an earlier version", () => {
  // The earlier version held "Link erstellen" in the buffer: its code would be made and never shown.
  const NOTICE = "Dein Freundeslink wurde nicht erstellt. Erstelle ihn mit Verbindung neu.";
  const keptCode = (sub: string) =>
    localStorage.setItem(
      `${PREFIX}${sub}:fc`,
      JSON.stringify({
        v: 1,
        at: Date.now() - 1_000,
        request: { method: "POST", url: "http://api/friends/invitations", body: {}, key: "fc" },
        label: "Code erzeugt.",
      }),
    );

  it("US-QS-30 · P-10 is never sent; a notice says so until it is dismissed, also after a restart", async () => {
    keptCode("A");
    const first = await open();
    void tap(first, { key: "k1", path: "/watering", label: "Monstera gegossen." });
    online(true);
    const app = await open();
    connect(app);
    render(<app.RefusedNotices />);
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]?.url).toBe("http://api/watering");
    expect(screen.getByRole("alert").textContent).toContain(NOTICE);
    expect(screen.getByRole("alert").textContent).not.toContain("Code erzeugt");
    cleanup();

    const later = await open();
    connect(later);
    render(<later.RefusedNotices />);
    await later.deliverBuffered();
    expect(sent).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Hinweis schließen" }));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(stored()).toEqual([]);
  });

  it("US-QS-30 · P-10 offline, it is not named as waiting to be sent, and nothing is sent later", async () => {
    keptCode("A");
    const app = await open();
    connect(app);
    render(<app.RefusedNotices />);
    expect(screen.getByRole("alert").textContent).toContain(NOTICE);
    expect(note()).toBe("");
    online(true);
    await app.deliverBuffered();
    expect(sent).toEqual([]);
  });

  it("US-QS-30 · P-04 the creation of another account is neither shown nor sent", async () => {
    keptCode("B");
    online(true);
    const app = await open();
    connect(app);
    render(<app.RefusedNotices />);
    await app.deliverBuffered();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(sent).toEqual([]);
    expect(stored()).toEqual([`${PREFIX}B:fc`]);
  });
});
