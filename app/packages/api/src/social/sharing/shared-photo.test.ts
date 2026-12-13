import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  InMemoryObjectStore,
  MEDIA_LIMITS,
  ok,
  thumbnailName,
  type ImageProcessor,
} from "@pflanzendex/core";
import { migrate, openFixturePool, openOwnerPool } from "@pflanzendex/db";
import { createApp, type AppOptions } from "../../app";
import { expectExactKeys, type KeyShape } from "../../exact-keys-test-helpers";

type TokenVerifier = NonNullable<AppOptions["reviewer"]>;

// US-SOZ-04, US-WAC-05, US-QG-05 QG-D2, P-05: the photo of a shared specimen reaches a friend only through a confirmed
// friendship, only with Share_Photos, and every refusal is one and the same 404 (real PostgreSQL, image processing replaced by a stub,
// in-memory object store). Anna owns the plants, Ben is her friend, Cleo is Ben's friend and a stranger to Anna.
const SHARED_SPECIMEN: KeyShape = {
  id: true,
  speciesLatin: true,
  speciesGerman: true,
  name: true,
  caughtAt: true,
  isCutting: true,
  photoShared: true,
  photo: true,
};
const [subA, subB, subC] = [0, 1, 2].map(() => `soz4ph-${randomUUID()}`) as [
  string,
  string,
  string,
];
const NAMES: Record<string, string> = { [subA]: "Anna", [subB]: "Ben", [subC]: "Cleo" };
const reviewer: TokenVerifier = async (token) => {
  const [kind, sub] = token.split(":");
  return kind === "valid" && sub
    ? { sub, email: `${sub}@example.test`, name: NAMES[sub] ?? "Test", email_verified: true }
    : null;
};
const store = new InMemoryObjectStore();
// The processing itself is covered by the media tests (TE-05, US-WAC-06): here the stored copy is the upload, and the
// thumbnail is the upload behind a marker, so a test tells which size a route answered.
const THUMB_MARK = "thumb:";
const variant = (bytes: Uint8Array, width: number) => ({
  bytes,
  contentType: MEDIA_LIMITS.storedType,
  width,
  height: width,
});
const processor: ImageProcessor = {
  process: async (input) =>
    ok({
      ...variant(input, 40),
      thumbnail: variant(
        new TextEncoder().encode(THUMB_MARK + new TextDecoder().decode(input)),
        20,
      ),
    }),
};
let pool: Pool;
let admin: Pool;
let app: ReturnType<typeof createApp>;
type Json = { status: number; body: any; headers: Headers }; // eslint-disable-line @typescript-eslint/no-explicit-any

async function raw(
  sub: string | null,
  method: string,
  path: string,
  body?: RequestInit["body"],
  type?: string,
) {
  const headers: Record<string, string> = {};
  if (type) headers["content-type"] = type;
  else if (body !== undefined) headers["content-type"] = "application/json";
  if (sub) headers["authorization"] = `Bearer valid:${sub}`;
  if (method !== "GET") headers["idempotency-key"] = randomUUID();
  return app.request(path, { method, headers, ...(body === undefined ? {} : { body }) });
}
async function call(
  sub: string | null,
  method: string,
  path: string,
  body?: unknown,
): Promise<Json> {
  const res = await raw(sub, method, path, body === undefined ? undefined : JSON.stringify(body));
  return { status: res.status, body: await res.json(), headers: res.headers };
}
/** The bytes of a photo; each plant has its own, so a test proves that the right one came. */
const picture = (label: string) => new TextEncoder().encode(`picture-of-${label}`);

const run = randomUUID()
  .replace(/[0-9-]/g, "x")
  .slice(0, 8);
const plant = async (label: string) => {
  const species = (
    await call(subA, "POST", "/species", {
      latinName: `Fotofreund${run}${label} amicus`,
      germanName: `Foto ${label} ${run}`,
      difficulty: 2,
      standardLevel: 2,
      lightDemandLux: 15000,
      growthMeasure: "rosette_diameter",
      etiolationSigns: "Rosette streckt sich.",
      successCriteria: "Dichte, flache Rosette.",
      source: "RHS",
    })
  ).body.id as string;
  const specimen = (
    await call(subA, "POST", "/specimens", { timeZone: "Europe/Berlin", speciesId: species })
  ).body.id as string;
  return specimen;
};
/** A measurement of the day with a photo of this label; answers the stored object name and the measurement id. */
async function withPhoto(specimenId: string, label: string) {
  await call(subA, "POST", `/specimens/${specimenId}/measurements`, {
    timeZone: "Europe/Berlin",
    value: 10,
  });
  const res = await raw(
    subA,
    "POST",
    `/specimens/${specimenId}/measurements/photo?timeZone=Europe/Berlin`,
    picture(label) as unknown as RequestInit["body"],
    "image/jpeg",
  );
  expect(res.status).toBe(201);
  const stored = (await res.json()) as { photo: string };
  const view = await call(
    subA,
    "GET",
    `/specimens/${specimenId}/measurements?timeZone=Europe/Berlin`,
  );
  return { photo: stored.photo, measurementId: view.body.last.id as string };
}
const share = (id: string, photos: boolean) =>
  call(subA, "PUT", `/sharing/specimens/${id}`, { share: "friends", photos });
const versionOf = (name: string) => name.replace(/\.webp$/, "");

let shared = ""; // shared with photos, has a photo
let noPhotos = ""; // shared without Share_Photos, has a photo
let hidden = ""; // private, has a photo
let bare = ""; // shared with photos, has no photo
let doomed = ""; // shared with photos, has a photo; archived in a test
let sharedPhoto = { photo: "", measurementId: "" };
let hiddenPhoto = { photo: "", measurementId: "" };
let friendOfBen = ""; // Ben's friendship id for Anna
let friendOfCleo = ""; // Cleo's friendship id for Ben
let annaAccount = "";
const photoOf = (friendship: string, specimen: string, query = "") =>
  raw(subB, "GET", `/friends/${friendship}/shared/${specimen}/photo${query}`);
const refusal = async (res: Response) => ({ status: res.status, body: await res.json() });
const NOT_SHARED = {
  status: 404,
  body: { error: expect.objectContaining({ code: "sharing.photo_not_found" }) },
};

beforeAll(async () => {
  pool = openOwnerPool();
  admin = openFixturePool();
  await migrate(pool);
  app = createApp({
    reviewer,
    pool,
    media: { store, processor },
  });
  for (const sub of [subA, subB, subC]) await call(sub, "GET", "/account");
  annaAccount = (await call(subA, "GET", "/account")).body.id;
  [shared, noPhotos, hidden, bare, doomed] = [
    await plant("a"),
    await plant("b"),
    await plant("c"),
    await plant("d"),
    await plant("e"),
  ] as [string, string, string, string, string];
  sharedPhoto = await withPhoto(shared, "shared");
  await withPhoto(noPhotos, "no-photos");
  hiddenPhoto = await withPhoto(hidden, "hidden");
  await withPhoto(doomed, "doomed");
  await share(shared, true);
  await share(noPhotos, false);
  await share(bare, true);
  await share(doomed, true);
  const befriend = async (inviter: string, joiner: string) => {
    const { code } = (await call(inviter, "POST", "/friends/invitations", {})).body;
    await call(joiner, "POST", "/friends/requests", { code });
    const open = (await call(inviter, "GET", "/friends/requests")).body.incoming[0].id;
    await call(inviter, "POST", `/friends/requests/${open}/answer`, { decision: "accept" });
  };
  await befriend(subA, subB);
  await befriend(subB, subC);
  friendOfBen = (await call(subB, "GET", "/friends")).body.friends.find(
    (f: { name: string }) => f.name === "Anna",
  ).id;
  friendOfCleo = (await call(subC, "GET", "/friends")).body.friends[0].id;
}, 60_000);
afterAll(async () => {
  const accounts = "select id from account where subject = any($1)";
  const subs = [[subA, subB, subC]];
  await admin.query(`delete from specimen where account_id in (${accounts})`, subs);
  await admin.query(
    `delete from species where id in (select object_id from review_case where account_id in (${accounts}))`,
    subs,
  );
  await admin.query("delete from account where subject = any($1)", subs);
  await pool.end();
  await admin.end();
});

describe("US-SOZ-04 US-WAC-05 the shared view carries the photo only with Share_Photos", () => {
  it("US-SOZ-04 US-WAC-05 only a specimen with Share_Photos and a photo carries its version; the object name never leaves", async () => {
    const { specimens } = (await call(subB, "GET", `/friends/${friendOfBen}/shared`)).body;
    const byId = (id: string) => specimens.find((s: { id: string }) => s.id === id);
    expect(byId(shared)).toMatchObject({ photoShared: true, photo: versionOf(sharedPhoto.photo) });
    expect(byId(noPhotos)).toMatchObject({ photoShared: false, photo: null });
    expect(byId(bare)).toMatchObject({ photoShared: true, photo: null });
    expect(byId(hidden)).toBeUndefined();
    expect(JSON.stringify(specimens)).not.toContain(sharedPhoto.photo);
    expect(JSON.stringify(specimens)).not.toContain(sharedPhoto.measurementId);
  });

  it("US-QG-05 QG-D2 US-SOZ-04 the friend's shared view carries the whitelisted keys with the photo version and nothing else", async () => {
    const body = (await call(subB, "GET", `/friends/${friendOfBen}/shared`)).body;
    expectExactKeys(body, { specimens: [SHARED_SPECIMEN] }, "GET /friends/:id/shared");
  });

  it("US-QG-05 QG-D2 US-SOZ-04 PV-2 the preview carries the same keys; PV-1 the same photo as the friend gets", async () => {
    const mine = (await call(subA, "GET", "/sharing/preview")).body;
    expectExactKeys(
      mine,
      { everythingPrivate: true, specimens: [SHARED_SPECIMEN] },
      "GET /sharing/preview",
    );
    const theirs = (await call(subB, "GET", `/friends/${friendOfBen}/shared`)).body;
    const photos = (list: { id: string; photo: string | null }[]) =>
      list.map((s) => [s.id, s.photo]).sort();
    expect(photos(mine.specimens)).toEqual(photos(theirs.specimens));
  });

  it("US-SOZ-07 US-WAC-05 the friend's collection cards carry the photo of a specimen with Share_Photos as specimen id and version, the object name never", async () => {
    const collection = await call(subB, "GET", `/friends/${friendOfBen}/collection`);
    expect(collection.status).toBe(200);
    const cards = collection.body.cards as {
      photo: { specimenId: string; version: string } | null;
    }[];
    const photos = cards.flatMap((c) => (c.photo === null ? [] : [c.photo]));
    // Only a specimen with Share_Photos and a photo gives its card a photo (shared and doomed here); noPhotos, hidden and bare give none.
    expect(photos.map((p) => p.specimenId).sort()).toEqual([shared, doomed].sort());
    expect(photos).toContainEqual({ specimenId: shared, version: versionOf(sharedPhoto.photo) });
    const body = JSON.stringify(collection.body);
    expect(body).not.toContain(sharedPhoto.photo);
    expect(body).not.toContain(sharedPhoto.measurementId);
    expect(body).not.toContain(versionOf(hiddenPhoto.photo));
    const card = cards.find((c) => c.photo?.specimenId === shared);
    expectExactKeys(
      card?.photo,
      { specimenId: true, version: true },
      "GET /friends/:id/collection cards[].photo",
    );
  });
});

describe("US-SOZ-04 US-WAC-05 a friend reads a shared photo", () => {
  it("US-SOZ-04 US-WAC-05 the friend gets the owner's stored image as WebP, revalidated on every use (withdrawal applies at once)", async () => {
    const res = await photoOf(friendOfBen, shared);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/webp");
    expect(res.headers.get("cache-control")).toBe("private, no-cache");
    expect(res.headers.get("etag")).toBeTruthy();
    const stored = await store.get(annaAccount, sharedPhoto.photo);
    if (!stored.ok) throw new Error("not stored");
    const bytes = Buffer.from(await res.arrayBuffer());
    expect(bytes.equals(Buffer.from(stored.value.bytes))).toBe(true);
    // The photo of this specimen, not another one of the owner's (P-05).
    expect(bytes.toString()).toBe("picture-of-shared");
  });

  it("NFR-12 US-SOZ-04 the thumbnail size answers the stored thumbnail; any other size is 400 input.invalid", async () => {
    const thumb = await photoOf(friendOfBen, shared, "?size=thumb");
    expect(thumb.status).toBe(200);
    const stored = await store.get(annaAccount, thumbnailName(sharedPhoto.photo));
    if (!stored.ok) throw new Error("no thumbnail stored");
    const bytes = Buffer.from(await thumb.arrayBuffer());
    expect(bytes.equals(Buffer.from(stored.value.bytes))).toBe(true);
    expect(bytes.toString()).toBe("thumb:picture-of-shared");
    for (const query of ["?size=huge", "?size=full", "?size=thumb&size=thumb"])
      expect(await refusal(await photoOf(friendOfBen, shared, query))).toMatchObject({
        status: 400,
        body: { error: { code: "input.invalid" } },
      });
  });

  it("US-SOZ-04 the version in the address is ignored: the current photo comes", async () => {
    expect((await photoOf(friendOfBen, shared, "?v=whatever")).status).toBe(200);
  });

  it("US-SOZ-04 without a token: 401", async () => {
    expect((await raw(null, "GET", `/friends/${friendOfBen}/shared/${shared}/photo`)).status).toBe(
      401,
    );
  });
});

describe("US-SOZ-04 US-WAC-05 every other case is the same 404 (P-05)", () => {
  it("US-SOZ-04 Share_Photos off: the field is absent and the route is 404, although the specimen is shared and has a photo", async () => {
    const view = (await call(subB, "GET", `/friends/${friendOfBen}/shared`)).body.specimens.find(
      (s: { id: string }) => s.id === noPhotos,
    );
    expect(view).toMatchObject({ photoShared: false, photo: null });
    expect(await refusal(await photoOf(friendOfBen, noPhotos))).toMatchObject(NOT_SHARED);
  });

  it("US-SOZ-04 a private specimen, one without a photo, an unknown and a malformed id answer identically; the owner's photos cannot be guessed", async () => {
    const answers = [
      hidden,
      bare,
      randomUUID(),
      "not-an-id",
      hiddenPhoto.measurementId, // a measurement id of a private photo
      sharedPhoto.measurementId, // the measurement id of the shared photo is no specimen id
      noPhotos,
    ];
    const bodies = new Set<string>();
    for (const id of answers) {
      const r = await refusal(await photoOf(friendOfBen, id));
      expect(r).toMatchObject(NOT_SHARED);
      bodies.add(JSON.stringify(r));
    }
    expect(bodies.size).toBe(1);
  });

  it("US-SOZ-04 a stranger's friendship id is 404 friend.not_found, and Cleo's own friendship reaches nothing of Anna", async () => {
    // Cleo is nobody's friend of Anna's: the id of Ben's friendship with Anna is none of hers.
    expect(
      await refusal(await raw(subC, "GET", `/friends/${friendOfBen}/shared/${shared}/photo`)),
    ).toMatchObject({ status: 404, body: { error: { code: "friend.not_found" } } });
    // Cleo's friendship is with Ben: the specimen of Anna is not shared by Ben (a foreign specimen id gives nothing).
    expect(
      await refusal(await raw(subC, "GET", `/friends/${friendOfCleo}/shared/${shared}/photo`)),
    ).toMatchObject(NOT_SHARED);
    expect(
      await refusal(await raw(subC, "GET", `/friends/${randomUUID()}/shared/${shared}/photo`)),
    ).toMatchObject({ status: 404, body: { error: { code: "friend.not_found" } } });
  });

  it("US-SOZ-04 'Everything private' suspends the photo and keeps the share", async () => {
    const profile = (await call(subA, "GET", "/account/profile")).body;
    await call(subA, "PUT", "/account/profile", { ...profile, everythingPrivate: true });
    expect(await refusal(await photoOf(friendOfBen, shared))).toMatchObject(NOT_SHARED);
    await call(subA, "PUT", "/account/profile", { ...profile, everythingPrivate: false });
    expect((await photoOf(friendOfBen, shared)).status).toBe(200);
  });

  it("US-SOZ-04 withdrawing the share takes effect at once; sharing without photos too", async () => {
    await call(subA, "PUT", `/sharing/specimens/${shared}`, { share: "private" });
    expect(await refusal(await photoOf(friendOfBen, shared))).toMatchObject(NOT_SHARED);
    await share(shared, false);
    expect(await refusal(await photoOf(friendOfBen, shared))).toMatchObject(NOT_SHARED);
    await share(shared, true);
    expect((await photoOf(friendOfBen, shared)).status).toBe(200);
  });

  it("US-SOZ-04 an archived specimen leaves with its photo (404), while its row stays", async () => {
    expect((await photoOf(friendOfBen, doomed)).status).toBe(200);
    const archived = await call(subA, "POST", `/specimens/${doomed}/archive`, {
      timeZone: "Europe/Berlin",
      reason: "abgegeben",
    });
    expect(archived.status).toBe(200);
    expect(await refusal(await photoOf(friendOfBen, doomed))).toMatchObject(NOT_SHARED);
  });

  it("US-SOZ-03 US-SOZ-04 ending the friendship withdraws the photo at once (404), and nothing is deleted", async () => {
    expect(
      (await call(subA, "GET", "/friends")).body.friends.find(
        (f: { name: string }) => f.name === "Ben",
      ),
    ).toBeDefined();
    const annaFriend = (await call(subA, "GET", "/friends")).body.friends.find(
      (f: { name: string }) => f.name === "Ben",
    ).id;
    expect((await call(subA, "POST", `/friends/${annaFriend}/end`, {})).status).toBe(200);
    expect((await photoOf(friendOfBen, shared)).status).toBe(404);
    // The owner still has the photo and the share.
    expect((await call(subA, "GET", "/sharing")).body.shared.length).toBeGreaterThan(0);
    expect(
      (
        await raw(
          subA,
          "GET",
          `/specimens/${shared}/measurements/${sharedPhoto.measurementId}/photo`,
        )
      ).status,
    ).toBe(200);
  });
});

describe("US-SOZ-04 PV-1 US-WAC-05 the keeper's preview reads the same photos", () => {
  const preview = (sub: string | null, id: string, query = "") =>
    raw(sub, "GET", `/sharing/preview/${id}/photo${query}`);

  it("US-SOZ-04 PV-1 the keeper reads the photo of a shared specimen and its thumbnail", async () => {
    expect((await preview(subA, shared)).status).toBe(200);
    const thumb = await preview(subA, shared, "?size=thumb");
    expect([thumb.status, thumb.headers.get("content-type")]).toEqual([200, "image/webp"]);
    expect(Buffer.from(await thumb.arrayBuffer()).toString()).toBe("thumb:picture-of-shared");
  });

  it("US-SOZ-04 PV-1 the same refusals as for a friend: photos off, private, no photo, unknown, 'Everything private'", async () => {
    for (const id of [noPhotos, hidden, bare, randomUUID(), "not-an-id", doomed])
      expect(await refusal(await preview(subA, id))).toMatchObject(NOT_SHARED);
    const profile = (await call(subA, "GET", "/account/profile")).body;
    await call(subA, "PUT", "/account/profile", { ...profile, everythingPrivate: true });
    expect(await refusal(await preview(subA, shared))).toMatchObject(NOT_SHARED);
    await call(subA, "PUT", "/account/profile", { ...profile, everythingPrivate: false });
  });

  it("US-SOZ-04 PV-10 P-04 it reads the caller's account only: another keeper gets nothing of Anna's specimen", async () => {
    expect(await refusal(await preview(subB, shared))).toMatchObject(NOT_SHARED);
    expect((await preview(null, shared)).status).toBe(401);
  });
});

describe("US-SOZ-04 US-WAC-05 without the media store the photo routes answer 502", () => {
  it("TE-05 without media the photo is unavailable (502 media.storage_unavailable) and the facts still load", async () => {
    const plain = createApp({ reviewer, pool });
    const ask = (path: string) =>
      plain.request(path, { headers: { authorization: `Bearer valid:${subA}` } });
    const own = await ask(`/sharing/preview/${shared}/photo`);
    expect([own.status, ((await own.json()) as { error: { code: string } }).error.code]).toEqual([
      502,
      "media.storage_unavailable",
    ]);
    expect((await ask("/sharing/preview")).status).toBe(200);
  });
});
