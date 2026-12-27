// @vitest-environment jsdom
import { QueryObserver, type QueryKey } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeIndexedDb, type IndexedDbFake } from "@/shared/testing/indexed-db-mock";

let db: IndexedDbFake;

/** A start of the app: fresh modules and a fresh query client, on the same device. */
async function start() {
  vi.resetModules();
  const [request, stored, store, families] = await Promise.all([
    import("../query-client"),
    import("./stored-answers"),
    import("./store"),
    import("./families"),
  ]);
  const client = request.createQueryClient();
  stored.installStoredAnswers(client);
  const down = () => new request.RequestFailure({ code: request.NETWORK_DOWN, text: "offline" });
  const refused = () => new request.RequestFailure({ code: "access.not_signed_in", text: "no" });
  /** One read of `key`; `answer` is what the server says (`undefined`: there is no network). */
  const read = (queryKey: QueryKey, answer?: unknown) =>
    client
      .fetchQuery({
        queryKey,
        queryFn: async () => {
          if (answer === undefined) throw down();
          return answer;
        },
        staleTime: 0,
      })
      .catch(() => undefined);
  const offline = async (queryKey: QueryKey) => {
    await read(queryKey);
    return client.getQueryState(queryKey);
  };
  return { client, request, stored, store, families, read, offline, down, refused };
}

const signIn = (sub: string | undefined) => {
  localStorage.clear();
  if (sub !== undefined)
    localStorage.setItem("oidc.user:issuer:web", JSON.stringify({ profile: { sub } }));
};
/** Waits for the writes the app started and does not wait for. */
const settled = () => new Promise((done) => setTimeout(done, 30));
const hashes = () => db.rows().map((r) => r["hash"]);
/** The record on the device that holds `data`, or the only one. */
const record = (data?: unknown) => {
  const found = db.rows().find((r) => data === undefined || r["data"] === data);
  if (!found) throw new Error("no record on the device");
  return found;
};

beforeEach(() => {
  db = fakeIndexedDb();
  vi.stubGlobal("indexedDB", db.factory);
  signIn("keeper");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  localStorage.clear();
});

const COLLECTION = ["collection", "overview"];

describe("US-QS-30 the last loaded data without a network", () => {
  it("US-QS-30 shows the stored answer with the time of its load, also after a restart", async () => {
    vi.spyOn(Date, "now").mockReturnValue(1_000);
    const first = await start();
    await first.read(COLLECTION, { plants: ["Monstera"] });
    await settled();
    vi.mocked(Date.now).mockRestore();

    const next = await start();
    const state = await next.offline(COLLECTION);
    expect(state?.data).toEqual({ plants: ["Monstera"] });
    expect(state?.dataUpdatedAt).toBe(1_000);
    expect(state?.status).toBe("error");
  });

  it("US-QS-30 keeps loaded data over the stored copy", async () => {
    const app = await start();
    await app.read(COLLECTION, "loaded");
    await settled();
    await app.store.writeAnswer(
      { sub: "keeper", hash: record()["hash"] as string, data: "older", at: 1, shape: 1 },
      () => true,
    );
    expect((await app.offline(COLLECTION))?.data).toBe("loaded");
  });

  it("US-QS-30 shows no copy when the server refuses the request", async () => {
    const first = await start();
    await first.read(COLLECTION, "mine");
    await settled();
    const next = await start();
    await next.client
      .fetchQuery({ queryKey: COLLECTION, queryFn: () => Promise.reject(next.refused()) })
      .catch(() => undefined);
    expect(next.client.getQueryData(COLLECTION)).toBeUndefined();
  });

  it.each([
    ["collection", "overview"],
    ["specimen-notes", "p1"],
    ["care", "treatments", "open"],
    ["monitoring", "watering", "due"],
    ["monitoring", "settings"],
    ["account", "profile"],
    ["onboarding", "kept", "equipment"],
    ["catalog", "species", "s1"],
    ["light", "zones"],
  ])("US-QS-30 stores the own data of %s/%s", async (...key) => {
    const app = await start();
    await app.read(key, "answer");
    await settled();
    expect(db.rows()).toHaveLength(1);
  });

  it.each([
    ["social", "feed"],
    ["swap", "list"],
    ["discover", "stacks"],
    ["ai", "tasks"],
    ["account", "deletion"],
    ["account", "operator"],
    ["catalog", "search", "mon"],
    ["catalog", "review"],
    ["monitoring", "subscriptions"],
    ["onboarding", "kept", "friends"],
    ["a-key-nobody-listed"],
    ["constructor", "x"],
  ])("US-QS-30 never stores %s/%s", async (...key) => {
    const app = await start();
    await app.read(key, "answer");
    await settled();
    expect(db.rows()).toEqual([]);
  });

  it("US-QS-30 never shows the answers of another account", async () => {
    const first = await start();
    await first.read(COLLECTION, "of keeper");
    await settled();
    signIn("other");
    const next = await start();
    expect((await next.offline(COLLECTION))?.data).toBeUndefined();
    signIn(undefined);
    const signedOut = await start();
    expect((await signedOut.offline(COLLECTION))?.data).toBeUndefined();
  });

  it("US-QS-30 an answer with a part that failed does not replace the complete one", async () => {
    const app = await start();
    const whole = { overview: { ok: true, value: 1 } };
    await app.read(COLLECTION, whole);
    await settled();
    await app.read(COLLECTION, { overview: { ok: false, error: { code: "x", text: "no" } } });
    await settled();
    expect(record()["data"]).toEqual(whole);
  });

  it("US-QS-30 does not keep the notice of a new achievement: it would date a page that shows nothing kept", async () => {
    const app = await start();
    await app.read(["achievements", "news"], "fresh");
    await app.read(["achievements", "overview"], "mine");
    await settled();
    expect(db.rows().map((r) => r["data"])).toEqual(["mine"]);
  });

  it("US-QS-30 an account deletes what another one left on the device without a sign-out", async () => {
    const first = await start();
    await first.read(COLLECTION, "of keeper");
    first.stored.rememberAccount({ id: "a1" });
    await settled();
    expect(db.rows().map((r) => r["sub"])).toEqual(["keeper", "keeper"]);
    signIn("other");
    const next = await start();
    next.stored.rememberAccount({ id: "b1" });
    await settled();
    expect(db.rows().map((r) => r["sub"])).toEqual(["other"]);
  });

  it("US-QS-30 does not store an answer that arrives after the account changed", async () => {
    const app = await start();
    let answer!: (value: string) => void;
    const reading = app.client.fetchQuery({
      queryKey: COLLECTION,
      queryFn: () => new Promise<string>((done) => (answer = done)),
    });
    await vi.waitFor(() => expect(answer).toBeDefined());
    signIn("other");
    answer("of keeper");
    await reading;
    await settled();
    expect(db.rows()).toEqual([]);
  });

  it("US-QS-30 does not show a copy to the account that signed in while the request failed", async () => {
    const first = await start();
    await first.read(COLLECTION, "of keeper");
    await settled();
    const next = await start();
    let fail!: () => void;
    const reading = next.client
      .fetchQuery({
        queryKey: COLLECTION,
        queryFn: () => new Promise<string>((_, no) => (fail = () => no(next.down()))),
      })
      .catch(() => undefined);
    await vi.waitFor(() => expect(fail).toBeDefined());
    signIn("other");
    fail();
    await reading;
    expect(next.client.getQueryData(COLLECTION)).toBeUndefined();
  });

  it("US-QS-30 deletes every stored answer and refuses a late write after that", async () => {
    const app = await start();
    await app.read(["wishlist"], "stored");
    await settled();
    let answer!: (value: string) => void;
    const reading = app.client.fetchQuery({
      queryKey: COLLECTION,
      queryFn: () => new Promise<string>((done) => (answer = done)),
    });
    await vi.waitFor(() => expect(answer).toBeDefined());
    await app.stored.forgetStoredAnswers();
    answer("late");
    await reading;
    await settled();
    expect(db.rows()).toEqual([]);
  });

  it("US-QS-30 a new build keeps the stored pages", async () => {
    const first = await start();
    await first.read(COLLECTION, "mine");
    await settled();
    expect(Object.keys(record()).sort()).toEqual(["at", "data", "hash", "shape", "sub"]);
    const newer = await start();
    expect((await newer.offline(COLLECTION))?.data).toBe("mine");
  });

  it("US-QS-30 a raised shape number discards only what it covers", async () => {
    const first = await start();
    await first.read(["wishlist", "candidates"], "wishes");
    await first.read(COLLECTION, "old shape");
    await settled();
    // The answer of the collection as an app with an older shape number had stored it.
    type Stored = Parameters<typeof first.store.writeAnswer>[0];
    const old = record("old shape") as unknown as Stored;
    await first.store.writeAnswer({ ...old, shape: old.shape - 1 }, () => true);

    const next = await start();
    expect((await next.offline(COLLECTION))?.data).toBeUndefined();
    expect((await next.offline(["wishlist", "candidates"]))?.data).toBe("wishes");
    await settled();
    expect(db.rows().map((r) => r["data"])).toEqual(["wishes"]);
  });

  it("US-QS-30 reads the shown copies again when the network returns", async () => {
    const first = await start();
    await first.read(COLLECTION, "copy");
    await settled();
    const next = await start();
    let online = false;
    const observer = new QueryObserver(next.client, {
      queryKey: COLLECTION,
      queryFn: async () => {
        if (!online) throw next.down();
        return "new";
      },
    });
    const stop = observer.subscribe(() => undefined);
    await vi.waitFor(() => expect(observer.getCurrentResult().data).toBe("copy"));
    online = true;
    window.dispatchEvent(new Event("online"));
    await vi.waitFor(() => expect(observer.getCurrentResult().data).toBe("new"));
    stop();
  });

  it("US-QS-30 keeps the account for the start without a network", async () => {
    const app = await start();
    app.stored.rememberAccount({ id: "a1" });
    await settled();
    expect(await app.stored.storedAccount("keeper")).toEqual({ id: "a1" });
    expect(await app.stored.storedAccount("other")).toBeUndefined();
  });

  it("US-QS-30 drops the restored copies a page cannot show, and does not restore them again", async () => {
    const first = await start();
    await first.read(COLLECTION, "cannot render");
    await settled();
    const next = await start();
    expect(next.stored.dropRestored(next.client)).toBe(false);
    await next.offline(COLLECTION);
    expect(next.stored.dropRestored(next.client)).toBe(true);
    expect(next.client.getQueryData(COLLECTION)).toBeUndefined();
    await settled();
    expect(hashes()).toEqual([]);
    expect((await next.offline(COLLECTION))?.data).toBeUndefined();
    expect(next.stored.dropRestored(next.client)).toBe(false);
  });

  it("US-QS-30 behaves as today without a database", async () => {
    vi.stubGlobal("indexedDB", undefined);
    const app = await start();
    await app.read(COLLECTION, "loaded");
    expect(app.client.getQueryData(COLLECTION)).toBe("loaded");
    app.client.clear();
    const state = await app.offline(COLLECTION);
    expect(state?.data).toBeUndefined();
    expect(state?.status).toBe("error");
  });
});

describe("US-ACH-05 · US-ACH-08 a forgotten family", () => {
  it("US-ACH-05 · US-ACH-08 a read still on its way when the family is forgotten is not stored", async () => {
    const app = await start();
    let answer: (data: string) => void = () => undefined;
    const running = app.client.fetchQuery({
      queryKey: COLLECTION,
      queryFn: () => new Promise<string>((done) => (answer = done)),
    });
    app.stored.forgetFamily(app.client, "collection");
    answer("from before the switch");
    await running.catch(() => undefined);
    await settled();
    expect(db.rows()).toEqual([]);
  });
});
