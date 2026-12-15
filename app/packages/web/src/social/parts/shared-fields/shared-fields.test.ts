import { describe, expect, it } from "vitest";
import type { FriendOffer, SharedDevice, SharedSpecimen } from "@pflanzendex/core";
import {
  neverSharedNames,
  plantsLine,
  SHARED_FIELDS,
  SHARED_OTHER,
  sharedFieldNames,
  sharedFieldsText,
  sharedLine,
} from "./shared-fields";

/**
 * Every key of what a friend may see of a plant (`SharedSpecimen`, the whitelist of core) says which field of the message it
 * is, or `null` when it names no readable fact (an id, the photo that has its own switch). A new key of the whitelist breaks
 * this table at compile time, so a new shared fact cannot reach friends without a line in the help (QG-D2, P-05).
 */
const FIELD_OF: Record<keyof SharedSpecimen, (typeof SHARED_FIELDS)[number] | null> = {
  id: null,
  speciesLatin: "species",
  speciesGerman: "species",
  name: "name",
  caughtAt: "caughtAt",
  isCutting: "cutting",
  repottedAt: "repotted",
  speciesId: null,
  photoShared: null,
  photo: null,
};

describe("US-QS-32 · F-0256 · US-QG-05 QG-D2 the shared fields of the friends area are the whitelist of core", () => {
  it("US-QS-32 · F-0256 every field of the message stands for a key of the whitelist, and every readable key has a field", () => {
    const named = new Set(Object.values(FIELD_OF).filter((f) => f !== null));
    expect([...named].sort()).toEqual([...SHARED_FIELDS].sort());
  });

  it("US-QS-32 · F-0256 the phrase of a sentence names exactly the fields of the lists, in the same order", () => {
    const names = sharedFieldNames();
    expect(sharedFieldsText()).toBe(`${names.slice(0, -1).join(", ")} und ${names.at(-1)}`);
    expect(names).toEqual(["Art", "Name", "Fangdatum", "Steckling (ja oder nein)", "Eintopfdatum"]);
  });

  it("US-QS-32 · P-05 what a friend never sees names none of what they see", () => {
    const never = neverSharedNames();
    expect(never).toEqual(["Standort", "Messwerte", "Behandlungen", "Kennzeichen", "Preise"]);
    expect(never.filter((n) => sharedFieldNames().includes(n))).toEqual([]);
  });
});

/**
 * The same contract for the other shares (Q-147, #2049): a key of `SharedDevice` or `FriendOffer` that a friend can read stands
 * for a field of its line, or for `null` when it names no readable fact (an id, a technical value, the owner's own name for the
 * friend). A new key of either type breaks its table at compile time.
 */
const DEVICE_FIELD: Record<keyof SharedDevice, (typeof SHARED_OTHER.equipment)[number] | null> = {
  id: null,
  type: "type",
  name: "name",
  model: "model",
  luxCeiling: "lightLevel",
  note: "note",
};
const OFFER_FIELD: Record<keyof FriendOffer, (typeof SHARED_OTHER.offers)[number] | null> = {
  ownerId: null,
  ownerName: null,
  offerId: null,
  specimenId: null,
  type: "kind",
  mode: "mode",
  wish: "wish",
  note: "note",
  offeredAt: null,
  photosShared: null,
};

describe("US-QS-32 · F-0259 · Q-147 · QG-D2 the lines of equipment, wishes and offers are the whitelists of core", () => {
  it("US-QS-32 · F-0256 every field of the equipment line stands for a key of SharedDevice, and every readable key has a field", () => {
    const named = new Set(Object.values(DEVICE_FIELD).filter((f) => f !== null));
    expect([...named].sort()).toEqual([...SHARED_OTHER.equipment].sort());
  });

  it("US-QS-32 · F-0256 the offer line names the readable keys of FriendOffer, plus the species the list of offers groups by", () => {
    const named = new Set(Object.values(OFFER_FIELD).filter((f) => f !== null));
    expect([...named, "species"].sort()).toEqual([...SHARED_OTHER.offers].sort());
  });

  it("US-QS-32 · F-0256 each kind says in one line what friends see of it, with the same words as the help", () => {
    expect(sharedLine("equipment")).toBe(
      "Freunde sehen: Typ, Name, Modell, Lichtstufe der Zone und Notiz.",
    );
    expect(sharedLine("wishes")).toBe("Freunde sehen: Art.");
    expect(sharedLine("offers")).toBe(
      "Freunde sehen: Art, Angebotsform, Tausch oder Abgabe, Wunsch und Hinweis.",
    );
  });

  it("US-QS-32 · F-0256 the line of the plants is the same fields as the help lists, in one sentence", () => {
    expect(plantsLine()).toBe(`Freunde sehen: ${sharedFieldsText()}.`);
  });
});
