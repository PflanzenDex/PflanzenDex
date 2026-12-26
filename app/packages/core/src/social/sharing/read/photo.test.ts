import { beforeEach, describe, expect, it } from "vitest";
import { appError, failed } from "../../../kernel";
import { friendPhotoFile, previewPhotoFile } from "../index";
import {
  InMemoryFacts,
  InMemoryPrivacy,
  InMemorySharedPhotos,
  InMemorySharing,
} from "../test-helpers";

const S1 = "00000000-0000-4000-8000-000000000001";
const S2 = "00000000-0000-4000-8000-000000000002";
const FACT = {
  speciesLatin: "Haworthia fasciata",
  speciesGerman: "Zebra-Haworthie",
  caughtAt: null,
  isCutting: false,
};
const facts = {
  [S1]: { ...FACT, id: S1, name: "Zebra" },
  [S2]: { ...FACT, id: S2, name: "Zwei" },
};
const BYTES = new Uint8Array([1, 2, 3]);

let sharing: InMemorySharing;
let privacy: InMemoryPrivacy;
let photos: InMemorySharedPhotos;
/** Every read the image port is asked for: the account, the name and the size. */
let reads: [string, string, string][];
let stored: Map<string, Uint8Array>;

const deps = () => ({
  sharing,
  privacy,
  facts: new InMemoryFacts(facts),
  photos,
  images: {
    read: async (accountId: string, name: string, size: "full" | "thumb") => {
      reads.push([accountId, name, size]);
      const bytes = stored.get(`${accountId}/${name}`);
      return bytes
        ? { ok: true as const, value: { bytes, contentType: "image/webp" } }
        : failed(appError("media.not_found"));
    },
  },
});
const friend = (specimenId: string, ...sizes: string[]) =>
  friendPhotoFile(deps(), "ben", "anna", { specimenId, sizes });
const preview = (specimenId: string, owner = "anna") =>
  previewPhotoFile(deps(), owner, { specimenId });
const code = (r: { ok: boolean; error?: { code: string } }) => (r.ok ? "ok" : r.error?.code);

beforeEach(async () => {
  sharing = new InMemorySharing();
  privacy = new InMemoryPrivacy();
  photos = new InMemorySharedPhotos();
  reads = [];
  stored = new Map([["anna/a1.webp", BYTES]]);
  sharing.friends.add("ben>anna");
  photos.names.set(`anna:${S1}`, "a1.webp");
  photos.names.set(`anna:${S2}`, "a2.webp");
  await sharing.set("anna", S1, true, true);
});

describe("US-SOZ-04 US-WAC-05 a friend reads the photo of a specimen the keeper shares (P-05)", () => {
  it("US-SOZ-04 US-WAC-05 the friend gets the stored image of the OWNER, derived on the server", async () => {
    const r = await friend(S1);
    expect(r.ok && r.value.contentType).toBe("image/webp");
    expect(r.ok && Array.from(r.value.bytes)).toEqual(Array.from(BYTES));
    expect(reads).toEqual([["anna", "a1.webp", "full"]]);
  });

  it("NFR-12 US-SOZ-04 the thumbnail size asks the image port for the thumbnail", async () => {
    await friend(S1, "thumb");
    expect(reads).toEqual([["anna", "a1.webp", "thumb"]]);
  });

  it("NFR-12 US-SOZ-04 a size other than thumb is input.invalid and nothing is read", async () => {
    for (const sizes of [["huge"], ["full"], ["thumb", "thumb"]]) {
      const r = await friend(S1, ...sizes);
      expect(code(r)).toBe("input.invalid");
    }
    expect(reads).toEqual([]);
  });

  it("US-SOZ-04 the id of a specimen may be written in capitals", async () => {
    expect(code(await friend(S1.toUpperCase()))).toBe("ok");
  });

  it("US-SOZ-04 Share_Photos off: the photo is refused and never read, although the specimen is shared", async () => {
    await sharing.set("anna", S1, true, false);
    expect(code(await friend(S1))).toBe("sharing.photo_not_found");
    expect(reads).toEqual([]);
    expect(photos.asked).toEqual([]);
  });

  it("US-SOZ-04 a specimen the keeper does not share is refused, and so is a guessed id of another one (P-05)", async () => {
    expect(code(await friend(S2))).toBe("sharing.photo_not_found");
    expect(code(await friend("not-an-id"))).toBe("sharing.photo_not_found");
    expect(reads).toEqual([]);
  });

  it("US-SOZ-04 every refusal is the same answer, whatever the reason", async () => {
    const answers = new Set<string>();
    answers.add(JSON.stringify(await friend(S2))); // not shared
    answers.add(JSON.stringify(await friend("00000000-0000-4000-8000-0000000000ff"))); // unknown
    await sharing.set("anna", S2, true, false);
    answers.add(JSON.stringify(await friend(S2))); // photos off
    expect(answers.size).toBe(1);
  });

  it("US-SOZ-04 a stranger and an ended friendship get nothing (the database checks the friendship, P-05)", async () => {
    expect(code(await friendPhotoFile(deps(), "cleo", "anna", { specimenId: S1 }))).toBe(
      "sharing.photo_not_found",
    );
    sharing.friends.delete("ben>anna");
    expect(code(await friend(S1))).toBe("sharing.photo_not_found");
    expect(reads).toEqual([]);
  });

  it("US-SOZ-04 'Everything private' suspends the photo too and keeps the share", async () => {
    privacy.on.add("anna");
    expect(code(await friend(S1))).toBe("sharing.photo_not_found");
    privacy.on.delete("anna");
    expect(code(await friend(S1))).toBe("ok");
  });

  it("US-SOZ-04 an archived specimen (no facts) is refused although its row stays", async () => {
    await sharing.set("anna", "gone", true, true);
    photos.names.set("anna:gone", "a1.webp");
    expect(code(await friend("gone"))).toBe("sharing.photo_not_found");
    expect(reads).toEqual([]);
  });

  it("US-WAC-05 a shared specimen without a photo, or whose stored image is gone, is refused alike (P-08, P-10)", async () => {
    photos.names.delete(`anna:${S1}`);
    expect(code(await friend(S1))).toBe("sharing.photo_not_found");
    photos.names.set(`anna:${S1}`, "lost.webp");
    expect(code(await friend(S1))).toBe("sharing.photo_not_found");
  });

  it("US-WAC-05 another failure of the image store is not hidden as a refusal (P-10)", async () => {
    const down = {
      ...deps(),
      images: { read: async () => failed(appError("media.storage_unavailable")) },
    };
    const r = await friendPhotoFile(down, "ben", "anna", { specimenId: S1 });
    expect(code(r)).toBe("media.storage_unavailable");
  });
});

describe("US-SOZ-04 PV-1 US-WAC-05 the keeper's preview reads the same photos a friend gets", () => {
  it("US-SOZ-04 PV-1 the keeper reads the photo of a shared specimen, as the owner, without a friendship", async () => {
    sharing.friends.clear();
    const r = await preview(S1);
    expect(r.ok && Array.from(r.value.bytes)).toEqual(Array.from(BYTES));
    expect(reads).toEqual([["anna", "a1.webp", "full"]]);
  });

  it("US-SOZ-04 PV-1 the same refusals as for a friend: photos off, not shared, 'Everything private'", async () => {
    expect(code(await preview(S2))).toBe("sharing.photo_not_found");
    await sharing.set("anna", S1, true, false);
    expect(code(await preview(S1))).toBe("sharing.photo_not_found");
    await sharing.set("anna", S1, true, true);
    privacy.on.add("anna");
    expect(code(await preview(S1))).toBe("sharing.photo_not_found");
  });

  it("US-SOZ-04 PV-10 it reads the account of the caller only (P-04): another keeper's specimen id gives nothing", async () => {
    expect(code(await preview(S1, "cleo"))).toBe("sharing.photo_not_found");
    expect(reads).toEqual([]);
  });

  it("NFR-12 US-SOZ-04 PV-1 the size is validated before anything is read", async () => {
    const r = await previewPhotoFile(deps(), "anna", { specimenId: S1, sizes: ["huge"] });
    expect(code(r)).toBe("input.invalid");
    expect(reads).toEqual([]);
  });
});
