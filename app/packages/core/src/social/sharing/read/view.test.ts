import { beforeEach, describe, expect, it, vi } from "vitest";
import { friendCollection, friendView, sharedSpeciesCount, sharingPreview } from "../index";
import {
  InMemoryFacts,
  InMemoryPrivacy,
  InMemorySharedPhotos,
  InMemorySharing,
} from "../test-helpers";

const S1 = "s1";
const S2 = "s2";
const facts = {
  [S1]: {
    id: S1,
    speciesLatin: "Haworthia fasciata",
    speciesGerman: "Zebra-Haworthie",
    name: "Zebra",
    caughtAt: "2026-05-01",
    isCutting: false,
  },
  [S2]: {
    id: S2,
    speciesLatin: null,
    speciesGerman: null,
    name: "Steckling",
    caughtAt: null,
    isCutting: true,
  },
};

let sharing: InMemorySharing;
let privacy: InMemoryPrivacy;
const view = (viewer: string, owner: string) =>
  friendView({ sharing, privacy, facts: new InMemoryFacts(facts) }, viewer, owner);

beforeEach(() => {
  sharing = new InMemorySharing();
  privacy = new InMemoryPrivacy();
  sharing.friends.add("ben>anna");
});

describe("US-SOZ-04 what a friend sees", () => {
  it("US-SOZ-04 shows only the shared specimens with the whitelisted facts and unknown stays unknown (P-08)", async () => {
    await sharing.setMany("anna", [S1, S2], true, false);
    await sharing.setMany("anna", ["private-one"], false, false);
    const { specimens } = await view("ben", "anna");
    expect(specimens).toEqual([
      { ...facts[S1], repottedAt: null, photoShared: false, photo: null },
      { ...facts[S2], repottedAt: null, photoShared: false, photo: null },
    ]);
    // Nothing beyond the whitelist can be in an entry (location, markers, treatments, prices, notes).
    for (const s of specimens)
      expect(Object.keys(s).sort()).toEqual(
        [
          "caughtAt",
          "id",
          "isCutting",
          "name",
          "photo",
          "photoShared",
          "repottedAt",
          "speciesGerman",
          "speciesLatin",
        ].sort(),
      );
  });

  it("US-SOZ-04 the photo flag follows Share_Photos", async () => {
    await sharing.set("anna", S1, true, true);
    expect((await view("ben", "anna")).specimens[0]?.photoShared).toBe(true);
  });

  it("US-SOZ-04 someone who is not a friend sees nothing, like a friend who shares nothing (P-05)", async () => {
    await sharing.set("anna", S1, true, false);
    expect(await view("cleo", "anna")).toEqual({ specimens: [] });
    expect(await view("anna", "ben")).toEqual({ specimens: [] });
  });

  it("US-SOZ-04 ending the friendship withdraws everything at once without deleting the settings", async () => {
    await sharing.set("anna", S1, true, false);
    sharing.friends.delete("ben>anna");
    expect(await view("ben", "anna")).toEqual({ specimens: [] });
    sharing.friends.add("ben>anna");
    expect((await view("ben", "anna")).specimens).toHaveLength(1);
  });

  it("US-SOZ-04 'Everything private' suspends all sharing settings and keeps them", async () => {
    await sharing.set("anna", S1, true, false);
    privacy.on.add("anna");
    expect(await view("ben", "anna")).toEqual({ specimens: [] });
    expect(await sharing.list("anna")).toHaveLength(1);
    privacy.on.delete("anna");
    expect((await view("ben", "anna")).specimens).toHaveLength(1);
  });

  it("US-SOZ-04 a specimen without facts (archived, deleted) is left out", async () => {
    await sharing.setMany("anna", [S1, "gone"], true, false);
    expect((await view("ben", "anna")).specimens.map((s) => s.id)).toEqual([S1]);
  });
});

describe("US-SOZ-04 US-WAC-05 the photo a friend may see", () => {
  let photos: InMemorySharedPhotos;
  const withPhotos = (viewer: string, owner: string) =>
    friendView({ sharing, privacy, facts: new InMemoryFacts(facts), photos }, viewer, owner);
  beforeEach(() => {
    photos = new InMemorySharedPhotos();
    photos.names.set(`anna:${S1}`, "0a1b2c.webp");
    photos.names.set(`anna:${S2}`, "3d4e5f.webp");
  });

  it("US-SOZ-04 US-WAC-05 with Share_Photos a specimen with a photo carries its version, never the object name", async () => {
    await sharing.set("anna", S1, true, true);
    const [entry] = (await withPhotos("ben", "anna")).specimens;
    expect(entry).toMatchObject({ id: S1, photoShared: true, photo: "0a1b2c" });
    expect(JSON.stringify(entry)).not.toContain(".webp");
  });

  it("US-SOZ-04 US-WAC-05 without Share_Photos the photo is null and the photo of that specimen is never read (P-05)", async () => {
    await sharing.set("anna", S1, true, false);
    await sharing.set("anna", S2, true, true);
    const { specimens } = await withPhotos("ben", "anna");
    expect(specimens.map((s) => [s.id, s.photoShared, s.photo])).toEqual([
      [S1, false, null],
      [S2, true, "3d4e5f"],
    ]);
    expect(photos.asked).toEqual([[S2]]);
  });

  it("US-SOZ-04 US-WAC-05 a shared photo of a specimen without a photo stays null (P-08), and one read serves all rows", async () => {
    await sharing.setMany("anna", [S1, S2], true, true);
    photos.names.delete(`anna:${S2}`);
    const { specimens } = await withPhotos("ben", "anna");
    expect(specimens.map((s) => s.photo)).toEqual(["0a1b2c", null]);
    expect(photos.asked).toHaveLength(1);
  });

  it("US-SOZ-04 US-WAC-05 nothing shared with photos asks the photo port for nothing", async () => {
    await sharing.set("anna", S1, true, false);
    await withPhotos("ben", "anna");
    expect(photos.asked).toEqual([]);
  });

  it("US-SOZ-04 US-WAC-05 a view without the photo port (feed, counts) carries no photo, whatever the row says", async () => {
    await sharing.set("anna", S1, true, true);
    expect((await view("ben", "anna")).specimens[0]).toMatchObject({
      photoShared: true,
      photo: null,
    });
  });

  it("US-SOZ-04 US-WAC-05 a stranger, an ended friendship and 'Everything private' get no specimen and no photo read (P-05)", async () => {
    await sharing.set("anna", S1, true, true);
    expect((await withPhotos("cleo", "anna")).specimens).toEqual([]);
    privacy.on.add("anna");
    expect((await withPhotos("ben", "anna")).specimens).toEqual([]);
    expect(photos.asked).toEqual([]);
  });

  it("US-SOZ-04 US-WAC-05 PV-1 the preview carries the same photo as the friend's view", async () => {
    await sharing.set("anna", S1, true, true);
    const deps = { sharing, privacy, facts: new InMemoryFacts(facts), photos };
    expect((await sharingPreview(deps, "anna")).specimens).toEqual(
      (await withPhotos("ben", "anna")).specimens,
    );
    expect((await sharingPreview(deps, "anna")).specimens[0]?.photo).toBe("0a1b2c");
  });

  it("US-SOZ-04 US-WAC-05 a photo of an archived specimen (no facts) is not asked for", async () => {
    await sharing.setMany("anna", [S1, "gone"], true, true);
    photos.names.set("anna:gone", "9z.webp");
    await withPhotos("ben", "anna");
    expect(photos.asked).toEqual([[S1]]);
  });
});

describe("US-SOZ-03 US-SOZ-04 shared caught species", () => {
  const count = (mine: string[], viewer = "ben") =>
    sharedSpeciesCount(
      {
        sharing,
        privacy,
        facts: new InMemoryFacts(facts),
        mine: { latinNamesOf: async () => mine },
      },
      viewer,
      "anna",
    );

  it("US-SOZ-03 counts only the species the friend shares and I have caught too", async () => {
    await sharing.setMany("anna", [S1, S2], true, false);
    expect(await count(["Haworthia fasciata", "Aloe vera"])).toBe(1);
    expect(await count(["Aloe vera"])).toBe(0);
  });

  it("US-SOZ-03 a friend who shares nothing is unknown, not 0 (P-08); so is a stranger", async () => {
    expect(await count(["Haworthia fasciata"])).toBeNull();
    await sharing.set("anna", S1, true, false);
    expect(await count(["Haworthia fasciata"], "cleo")).toBeNull();
    privacy.on.add("anna");
    expect(await count(["Haworthia fasciata"])).toBeNull();
  });
});

describe("US-SOZ-07 a friend's shared collection as cards", () => {
  const cards = (mine: string[], viewer = "ben") =>
    friendCollection(
      {
        sharing,
        privacy,
        facts: new InMemoryFacts(facts),
        mine: { latinNamesOf: async () => mine },
      },
      viewer,
      "anna",
    );

  it("US-SOZ-07 one card per shared species with count, first catch date and 'you have it' from my own collection", async () => {
    await sharing.setMany("anna", [S1, S2], true, false);
    const { cards: list } = await cards(["Haworthia fasciata"]);
    expect(list).toEqual([
      {
        speciesId: null,
        speciesLatin: "Haworthia fasciata",
        speciesGerman: "Zebra-Haworthie",
        specimens: 1,
        cuttings: 0,
        firstCaught: "2026-05-01",
        iHave: true,
        photo: null,
        imageUrl: null,
      },
      {
        speciesId: null,
        speciesLatin: null,
        speciesGerman: null,
        specimens: 1,
        cuttings: 1,
        firstCaught: null,
        iHave: null,
        photo: null,
        imageUrl: null,
      },
    ]);
    expect((await cards([])).cards[0]?.iHave).toBe(false);
  });

  it("US-SOZ-07 nothing private, nothing for strangers, nothing while 'Everything private' is on (P-05)", async () => {
    await sharing.set("anna", S1, true, false);
    expect((await cards([], "cleo")).cards).toEqual([]);
    privacy.on.add("anna");
    expect((await cards([])).cards).toEqual([]);
  });

  it("US-SOZ-07 cards carry facts only: no rank, no score, nothing of the friend's private data", async () => {
    await sharing.set("anna", S1, true, false);
    const [card] = (await cards([])).cards;
    expect(Object.keys(card ?? {}).sort()).toEqual(
      [
        "cuttings",
        "firstCaught",
        "iHave",
        "imageUrl",
        "photo",
        "specimens",
        "speciesGerman",
        "speciesId",
        "speciesLatin",
      ].sort(),
    );
  });
});

describe("US-SOZ-07 US-QS-32 the row of a species: its page, its photo, its catalog picture", () => {
  const SPECIES = "7b0e8f1a-0000-4000-8000-000000000001";
  const known = { ...facts[S1], speciesId: SPECIES };
  const second = {
    ...facts[S1],
    id: "s3",
    name: "Zebra 2",
    caughtAt: "2026-03-02",
    speciesId: SPECIES,
  };
  let photos: InMemorySharedPhotos;
  let pictureAsks: string[][];
  const pictures = {
    of: async (names: readonly string[]) => {
      pictureAsks.push([...names]);
      return new Map(
        names.includes("Haworthia fasciata")
          ? [["Haworthia fasciata", "https://upload.example/h.jpg"]]
          : [],
      );
    },
  };
  const rows = (
    extra: Partial<Parameters<typeof friendCollection>[0]> = {},
    table: Record<string, typeof known> = { [S1]: known, s3: second },
  ) =>
    friendCollection(
      {
        sharing,
        privacy,
        facts: new InMemoryFacts({ ...facts, ...table }),
        mine: { latinNamesOf: async () => [] },
        photos,
        pictures,
        ...extra,
      },
      "ben",
      "anna",
    );
  beforeEach(() => {
    photos = new InMemorySharedPhotos();
    pictureAsks = [];
  });

  it("US-SOZ-07 the card names the catalog species of its row (the page of the species), the same for every specimen of it", async () => {
    await sharing.setMany("anna", [S1, "s3"], true, false);
    const { cards: list } = await rows();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ speciesId: SPECIES, specimens: 2, firstCaught: "2026-03-02" });
  });

  it("US-SOZ-07 a species the facts name no id for has none (P-08): the row then has no page to open", async () => {
    await sharing.set("anna", S1, true, false);
    const { cards: list } = await rows({}, { [S1]: facts[S1] as typeof known });
    expect(list[0]?.speciesId).toBeNull();
  });

  it("US-SOZ-07 US-WAC-05 the card carries the photo of a specimen whose row shares photos, as specimen id and version, never the object name", async () => {
    photos.names.set(`anna:${S1}`, "0a1b2c.webp");
    photos.names.set("anna:s3", "9f8e7d.webp");
    await sharing.set("anna", S1, true, false);
    await sharing.set("anna", "s3", true, true);
    const [card] = (await rows()).cards;
    expect(card?.photo).toEqual({ specimenId: "s3", version: "9f8e7d" });
    expect(JSON.stringify(card)).not.toContain(".webp");
    // The photo of the specimen whose row does not share photos is never read (P-05).
    expect(photos.asked).toEqual([["s3"]]);
  });

  it("US-SOZ-07 US-WAC-05 without a shared photo, or without the photo port, the card has none (P-08)", async () => {
    photos.names.set(`anna:${S1}`, "0a1b2c.webp");
    await sharing.set("anna", S1, true, false);
    expect((await rows()).cards[0]?.photo).toBeNull();
    await sharing.set("anna", S1, true, true);
    const withoutPort = await friendCollection(
      {
        sharing,
        privacy,
        facts: new InMemoryFacts({ ...facts, [S1]: known }),
        mine: { latinNamesOf: async () => [] },
      },
      "ben",
      "anna",
    );
    expect(withoutPort.cards[0]?.photo).toBeNull();
  });

  it("US-SOZ-07 US-QS-32 the card carries the catalog picture of its species by the Latin name, one read for all cards", async () => {
    await sharing.setMany("anna", [S1, S2], true, false);
    const { cards: list } = await rows({}, { [S1]: known });
    expect(list.map((c) => [c.speciesLatin, c.imageUrl])).toEqual([
      ["Haworthia fasciata", "https://upload.example/h.jpg"],
      [null, null],
    ]);
    // Only a species with a name is asked for, once.
    expect(pictureAsks).toEqual([["Haworthia fasciata"]]);
  });

  it("US-SOZ-07 US-QS-32 a failed picture read is reported and the cards come without a picture (P-10)", async () => {
    await sharing.set("anna", S1, true, false);
    const report = vi.fn();
    const failing = { of: async () => Promise.reject(new Error("taxon unavailable")) };
    const { cards: list } = await rows({ pictures: failing, report });
    expect(list[0]).toMatchObject({ speciesLatin: "Haworthia fasciata", imageUrl: null });
    expect(report).toHaveBeenCalledTimes(1);
  });

  it("US-SOZ-07 US-QS-32 a friend who shares nothing asks for no picture and no photo (P-05)", async () => {
    expect((await rows()).cards).toEqual([]);
    expect(pictureAsks).toEqual([]);
    expect(photos.asked).toEqual([]);
  });

  it("US-SOZ-04 US-SOZ-07 the projection keeps the species id of a fact for the card of the collection; the routes of the shared lists strip it", async () => {
    await sharing.set("anna", S1, true, false);
    const { specimens } = await friendView(
      { sharing, privacy, facts: new InMemoryFacts({ [S1]: known }) },
      "ben",
      "anna",
    );
    expect(specimens[0]?.speciesId).toBe(SPECIES);
  });
});

describe("US-SOZ-04 the preview of what friends see of me", () => {
  const preview = (owner = "anna") =>
    sharingPreview({ sharing, privacy, facts: new InMemoryFacts(facts) }, owner);

  it("US-SOZ-04 PV-1 the preview is the friend's view of the same shares, mapped by the one projection", async () => {
    await sharing.setMany("anna", [S1, S2], true, false);
    await sharing.set("anna", S1, true, true);
    const mine = await preview();
    expect(mine.everythingPrivate).toBe(false);
    expect(mine.specimens).toEqual((await view("ben", "anna")).specimens);
    expect(mine.specimens.map((s) => s.photoShared)).toEqual([true, false]);
  });

  it("US-SOZ-04 PV-2 an entry carries the whitelisted keys of a friend's shared specimen and nothing else", async () => {
    await sharing.set("anna", S1, true, false);
    const [entry] = (await preview()).specimens;
    expect(Object.keys(entry ?? {}).sort()).toEqual(
      [
        "caughtAt",
        "id",
        "isCutting",
        "name",
        "photo",
        "photoShared",
        "repottedAt",
        "speciesGerman",
        "speciesLatin",
      ].sort(),
    );
  });

  it("US-SOZ-04 PV-3 unknown stays unknown: no species and no caught date are not filled in (P-08)", async () => {
    await sharing.set("anna", S2, true, false);
    expect((await preview()).specimens).toEqual([
      { ...facts[S2], repottedAt: null, photoShared: false, photo: null },
    ]);
  });

  it("US-SOZ-04 PV-4 private specimens and specimens without facts (archived) are left out", async () => {
    await sharing.setMany("anna", [S1, "gone"], true, false);
    await sharing.setMany("anna", [S2], false, false);
    expect((await preview()).specimens.map((s) => s.id)).toEqual([S1]);
    await sharing.set("anna", S1, false, false);
    expect((await preview()).specimens).toEqual([]);
  });

  it("US-SOZ-04 PV-5 'Everything private' says so and shows nothing, and the shares stay", async () => {
    await sharing.set("anna", S1, true, false);
    privacy.on.add("anna");
    expect(await preview()).toEqual({ everythingPrivate: true, specimens: [] });
    expect(await sharing.list("anna")).toHaveLength(1);
    privacy.on.delete("anna");
    expect((await preview()).specimens).toHaveLength(1);
  });

  it("US-SOZ-04 PV-6 nothing shared is an empty list and not 'Everything private'", async () => {
    expect(await preview()).toEqual({ everythingPrivate: false, specimens: [] });
  });

  it("US-SOZ-04 PV-9 it works without a friend and asks for no friendship", async () => {
    sharing.friends.clear();
    await sharing.set("anna", S1, true, false);
    const friendships = vi.spyOn(sharing, "sharedBy");
    expect((await preview()).specimens.map((s) => s.id)).toEqual([S1]);
    expect(friendships).not.toHaveBeenCalled();
  });

  it("US-SOZ-04 PV-10 it reads the shares of the one account it is asked for only (P-04)", async () => {
    await sharing.set("anna", S1, true, false);
    await sharing.set("ben", S2, true, false);
    expect((await preview("anna")).specimens.map((s) => s.id)).toEqual([S1]);
    expect((await preview("ben")).specimens.map((s) => s.id)).toEqual([S2]);
    expect((await preview("cleo")).specimens).toEqual([]);
  });
});
