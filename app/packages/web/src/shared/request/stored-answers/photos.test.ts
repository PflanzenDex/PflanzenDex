// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeIndexedDb, type IndexedDbFake } from "@/shared/testing/indexed-db-mock";

let db: IndexedDbFake;

/** A start of the app: fresh modules on the same device. */
async function start() {
  vi.resetModules();
  const [stored, photos] = await Promise.all([import("./stored-answers"), import("./photos")]);
  return { stored, photos };
}

const signIn = (sub: string | undefined) => {
  localStorage.clear();
  if (sub !== undefined)
    localStorage.setItem("oidc.user:issuer:web", JSON.stringify({ profile: { sub } }));
};
/** A thumbnail of `size` bytes; only its count matters here (the limit). */
const picture = (size = 10) => ({ size, type: "image/webp" }) as unknown as Blob;
const SPECIMEN = "/specimens/s1/measurements/m1/photo?v=1";
const WISH = "/wishes/w1/image";
/** Waits for the writes the app started and does not wait for. */
const settled = () => new Promise((done) => setTimeout(done, 30));
const paths = () => db.rows("pictures").map((row) => row["path"]);

beforeEach(() => {
  db = fakeIndexedDb();
  vi.stubGlobal("indexedDB", db.factory);
  signIn("keeper");
});
afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("US-QS-30 the small pictures of the own plants on the device", () => {
  it("US-QS-30 keeps a thumbnail under its account and reads it back after a restart", async () => {
    const first = await start();
    await first.photos.storedPhotos.begin()?.keep(SPECIMEN, picture(12));
    await settled();

    const next = await start();
    const found = await next.photos.storedPhotos.begin()?.read(SPECIMEN);
    expect(found).toMatchObject({ size: 12 });
    expect(paths()).toEqual([SPECIMEN]);
  });

  it("US-QS-30 another account never reads the keeper's pictures", async () => {
    const first = await start();
    await first.photos.storedPhotos.begin()?.keep(SPECIMEN, picture());
    await settled();
    signIn("other");
    const next = await start();
    expect(await next.photos.storedPhotos.begin()?.read(SPECIMEN)).toBeUndefined();
    signIn(undefined);
    const signedOut = await start();
    expect(signedOut.photos.storedPhotos.begin()).toBeUndefined();
  });

  it("US-QS-30 the limit removes the oldest picture first, all accounts together", async () => {
    const app = await start();
    const { PHOTO_LIMIT } = app.photos;
    const copies = app.photos.storedPhotos.begin();
    for (let n = 1; n <= 4; n++)
      await copies?.keep(`/wishes/w${n}/image`, picture(PHOTO_LIMIT / 4));
    await settled();
    expect(paths()).toHaveLength(4);
    await copies?.keep("/wishes/w5/image", picture(PHOTO_LIMIT / 4));
    await settled();
    expect(paths()).not.toContain("/wishes/w1/image");
    expect(paths()).toContain("/wishes/w5/image");
    expect(paths()).toHaveLength(4);
  });

  it("US-QS-30 reading a picture counts as a use, so the one read goes last", async () => {
    const app = await start();
    const { PHOTO_LIMIT } = app.photos;
    const copies = app.photos.storedPhotos.begin();
    for (let n = 1; n <= 4; n++)
      await copies?.keep(`/wishes/w${n}/image`, picture(PHOTO_LIMIT / 4));
    await settled();
    await copies?.read("/wishes/w1/image");
    await settled();
    await copies?.keep("/wishes/w5/image", picture(PHOTO_LIMIT / 4));
    await settled();
    expect(paths()).toContain("/wishes/w1/image");
    expect(paths()).not.toContain("/wishes/w2/image");
  });

  it("US-QS-30 a picture bigger than the whole limit is not kept", async () => {
    const app = await start();
    await app.photos.storedPhotos.begin()?.keep(WISH, picture(app.photos.PHOTO_LIMIT + 1));
    await settled();
    expect(paths()).toEqual([]);
  });

  it("US-QS-30 a picture that arrives after sign-out is neither stored nor read", async () => {
    const app = await start();
    const copies = app.photos.storedPhotos.begin();
    await copies?.keep(WISH, picture());
    await app.stored.forgetStoredAnswers();
    await copies?.keep(SPECIMEN, picture());
    expect(paths()).toEqual([]);
    expect(await copies?.read(WISH)).toBeUndefined();
  });

  it("US-QS-30 a read that finishes after the account changed shows nothing", async () => {
    const app = await start();
    await app.photos.storedPhotos.begin()?.keep(WISH, picture(5));
    await settled();
    const copies = app.photos.storedPhotos.begin();
    signIn("other");
    expect(await copies?.read(WISH)).toBeUndefined();
  });

  it("US-QS-30 sign-out, switching the account and an ended session delete the pictures", async () => {
    const app = await start();
    await app.photos.storedPhotos.begin()?.keep(WISH, picture());
    expect(paths()).toEqual([WISH]);
    // The sign-out waits for the deletion of the pictures: the store is empty as soon as the promise resolves (US-QS-30).
    await app.stored.forgetStoredAnswers();
    expect(paths()).toEqual([]);
  });

  it("US-QS-30 a sign-out resolves only once the pictures are deleted", async () => {
    let deleted = false;
    vi.doMock("./photos", async () => ({
      ...(await vi.importActual<typeof import("./photos")>("./photos")),
      clearPhotos: () =>
        new Promise<void>((done) =>
          setTimeout(() => {
            deleted = true;
            done();
          }, 20),
        ),
    }));
    try {
      const app = await start();
      await app.stored.forgetStoredAnswers();
      expect(deleted).toBe(true);
    } finally {
      vi.doUnmock("./photos");
    }
  });

  it("US-QS-30 a remembered account deletes the pictures of every other account, without a sign-out", async () => {
    const first = await start();
    await first.photos.storedPhotos.begin()?.keep(WISH, picture());
    await settled();
    signIn("other");
    const next = await start();
    next.stored.rememberAccount({ id: "other" });
    await settled();
    expect(paths()).toEqual([]);
  });

  it("US-QS-30 a late removal for a remembered account deletes no picture once another account holds the device", async () => {
    signIn("other");
    const first = await start();
    await first.photos.storedPhotos.begin()?.keep(WISH, picture());
    signIn("keeper");
    const next = await start();
    next.stored.rememberAccount({ id: "keeper" });
    // The sign-in changes before the removal runs: the picture of "other" stays, it is that account's (P-04, P-05).
    signIn("other");
    await settled();
    expect(paths()).toEqual([WISH]);
  });

  it("US-QS-30 only own pictures are kept: friend, sharing, Pokédex, AI, swap and discover paths never are", async () => {
    const app = await start();
    const copies = app.photos.storedPhotos.begin();
    const refused = [
      "/friends/f1/shared/s1/photo?v=1",
      "/sharing/preview/s1/photo?v=1",
      "/pokedex/species/p1/image",
      "/mcp/measurements/m1/photo",
      "/discover/stacks",
      "/swap/offers/o1/photo",
    ];
    for (const path of refused) await copies?.keep(path, picture());
    await copies?.keep(SPECIMEN, picture());
    await settled();
    expect(paths()).toEqual([SPECIMEN]);
    expect(await copies?.read("/friends/f1/shared/s1/photo?v=1")).toBeUndefined();
  });

  it("US-QS-30 a broken or full device behaves as without pictures", async () => {
    db.fail("broken");
    const broken = await start();
    const copies = broken.photos.storedPhotos.begin();
    await expect(copies?.keep(WISH, picture())).resolves.toBeUndefined();
    await expect(copies?.read(WISH)).resolves.toBeUndefined();
    db.fail("full");
    const full = await start();
    await expect(full.photos.storedPhotos.begin()?.keep(WISH, picture())).resolves.toBeUndefined();
    await expect(full.photos.storedPhotos.begin()?.read(WISH)).resolves.toBeUndefined();
  });

  it("US-QS-30 a deleted picture is gone, and a path forgets its own picture only", async () => {
    const app = await start();
    const copies = app.photos.storedPhotos.begin();
    await copies?.keep("/specimens/s1/measurements/m1/photo?v=1", picture());
    await copies?.keep("/specimens/s1/measurements/m1/photo?v=10", picture());
    await copies?.keep("/specimens/s10/measurements/m1/photo?v=1", picture());
    await settled();
    await copies?.forget("/specimens/s1/measurements/m1/photo?v=1");
    await settled();
    expect(paths().sort()).toEqual([
      "/specimens/s1/measurements/m1/photo?v=10",
      "/specimens/s10/measurements/m1/photo?v=1",
    ]);
    await copies?.forget("/specimens/s1/");
    await settled();
    expect(paths()).toEqual(["/specimens/s10/measurements/m1/photo?v=1"]);
  });

  it("US-QS-30 the device keeps no picture when it has no storage for them and no database is opened", async () => {
    vi.stubGlobal("indexedDB", undefined);
    const app = await start();
    await expect(app.photos.storedPhotos.begin()?.keep(WISH, picture())).resolves.toBeUndefined();
    await expect(app.photos.storedPhotos.begin()?.forget(WISH)).resolves.toBeUndefined();
    await expect(app.photos.clearPhotos()).resolves.toBeUndefined();
  });
});
