import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeIndexedDb, type IndexedDbFake } from "@/shared/testing/indexed-db-mock";

let db: IndexedDbFake;
const open = async () => {
  vi.resetModules();
  return import("./store");
};
const answer = (hash: string, over: Partial<{ sub: string; at: number }> = {}) => ({
  sub: "keeper",
  hash,
  data: { name: hash },
  at: 1,
  shape: 1,
  ...over,
});
const always = () => true;

beforeEach(() => {
  db = fakeIndexedDb();
  vi.stubGlobal("indexedDB", db.factory);
});
afterEach(() => vi.unstubAllGlobals());

describe("US-QS-30 the answers stored on the device", () => {
  it("US-QS-30 keeps an answer under its account and reads it for that account only", async () => {
    const store = await open();
    await store.writeAnswer(answer("a"), always);
    expect(await store.readAnswer("keeper", "a")).toMatchObject({ data: { name: "a" }, at: 1 });
    expect(await store.readAnswer("other", "a")).toBeUndefined();
  });

  it("US-QS-30 removes one answer, and all answers of all accounts", async () => {
    const store = await open();
    await store.writeAnswer(answer("a"), always);
    await store.writeAnswer(answer("b"), always);
    await store.writeAnswer(answer("a", { sub: "other" }), always);
    await store.removeAnswer("keeper", "a");
    expect(db.rows().map((r) => [r["sub"], r["hash"]])).toEqual([
      ["keeper", "b"],
      ["other", "a"],
    ]);
    await store.clearAnswers();
    expect(db.rows()).toEqual([]);
  });

  it("US-QS-30 refuses a write that is no longer wanted when the store is open", async () => {
    const store = await open();
    let wanted = true;
    const written = store.writeAnswer(answer("a"), () => wanted);
    wanted = false;
    await written;
    expect(db.rows()).toEqual([]);
  });

  it("US-QS-30 drops the oldest answers above the limit, never the account", async () => {
    const store = await open();
    await store.writeAnswer(answer(store.ACCOUNT_HASH, { at: 0 }), always);
    for (let at = 1; at <= store.LIMIT + 1; at++)
      await store.writeAnswer(answer(`q${at}`, { at }), always);
    const hashes = db.rows().map((r) => r["hash"]);
    expect(hashes).toHaveLength(store.LIMIT);
    expect(hashes).toContain(store.ACCOUNT_HASH);
    expect(hashes).not.toContain("q1");
    expect(hashes).not.toContain("q2");
    expect(hashes).toContain(`q${store.LIMIT + 1}`);
  });

  it.each([
    ["no IndexedDB", () => vi.stubGlobal("indexedDB", undefined)],
    ["an IndexedDB that throws", () => db.fail("broken")],
    ["a full device", () => db.fail("full")],
  ])("US-QS-30 behaves as without a store with %s", async (_, breakIt) => {
    breakIt();
    const store = await open();
    await expect(store.writeAnswer(answer("a"), always)).resolves.toBeUndefined();
    await expect(store.readAnswer("keeper", "a")).resolves.toBeUndefined();
    await expect(store.removeAnswer("keeper", "a")).resolves.toBeUndefined();
    await expect(store.clearAnswers()).resolves.toBeUndefined();
  });

  it("US-QS-30 does not wait forever for a blocked database", async () => {
    vi.useFakeTimers();
    try {
      db.fail("blocked");
      const store = await open();
      const done = vi.fn();
      void store.clearAnswers().then(done);
      await vi.advanceTimersByTimeAsync(5000);
      expect(done).toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});
