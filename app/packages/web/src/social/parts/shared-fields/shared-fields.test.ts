import { describe, expect, it } from "vitest";
import type { ExchangeOffer, SharedDevice, SharedSpecimen } from "@pflanzendex/core";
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
  variegationEvents: "variegation",
};

describe("US-QS-32 · F-0256 · US-QG-05 QG-D2 the shared fields of the friends area are the whitelist of core", () => {
  it("US-QS-32 · F-0256 every field of the message stands for a key of the whitelist, and every readable key has a field", () => {
    const named = new Set(Object.values(FIELD_OF).filter((f) => f !== null));
    expect([...named].sort()).toEqual([...SHARED_FIELDS].sort());
  });

  it("US-QS-32 · F-0256 the phrase of a sentence names exactly the fields of the lists, in the same order", () => {
    const names = sharedFieldNames();
    expect(sharedFieldsText()).toBe(`${names.slice(0, -1).join(", ")} und ${names.at(-1)}`);
    expect(names).toEqual([
      "Art",
      "Name",
      "Fangdatum",
      "Steckling (ja oder nein)",
      "Eintopfdatum",
      "Panaschierungs-Ereignisse mit Datum",
    ]);
  });

  it("US-VAR-07 · US-SOZ-04 · P-05 the variegation events are named as type and date; a note or a photo is never a shared fact", () => {
    expect(sharedFieldNames()).toContain("Panaschierungs-Ereignisse mit Datum");
    expect(sharedFieldNames().join(" ")).not.toMatch(/Notiz|Foto/);
  });

  it("US-QS-32 · P-05 what a friend never sees names none of what they see", () => {
    const never = neverSharedNames();
    expect(never).toEqual(["Standort", "Messwerte", "Behandlungsverlauf", "Kennzeichen", "Preise"]);
    expect(never.filter((n) => sharedFieldNames().includes(n))).toEqual([]);
  });
});

/**
 * The same contract for the other shares (Q-147, #2049): a key of `SharedDevice` or of an offer that a friend can read stands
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
/**
 * What a friend receives of an offer is `ExchangeOffer` (`GET /exchange`), not only `FriendOffer`: the plant's name, the health
 * derived from its treatments, the rest phase and the species come with it (P-05). The three keys that only the caller's own
 * view adds (`lack`, `onWishlist`, `requested`) are left out: they say what the keeper has, not what the friend shares.
 */
type FriendVisibleOfferKey = Exclude<keyof ExchangeOffer, "lack" | "onWishlist" | "requested">;
const OFFER_FIELD: Record<FriendVisibleOfferKey, (typeof SHARED_OTHER.offers)[number] | null> = {
  ownerId: null,
  ownerName: null,
  offerId: null,
  specimenId: null,
  type: "kind",
  mode: "mode",
  wish: "wish",
  note: "note",
  // The time stamp orders the list; no view shows it to the friend.
  offeredAt: null,
  photosShared: "photo",
  specimenName: "name",
  speciesLatin: "species",
  speciesGerman: "species",
  health: "health",
  phase: "phase",
};

describe("US-QS-32 · F-0259 · Q-147 · QG-D2 the lines of equipment, wishes and offers are the whitelists of core", () => {
  it("US-QS-32 · F-0256 every field of the equipment line stands for a key of SharedDevice, and every readable key has a field", () => {
    const named = new Set(Object.values(DEVICE_FIELD).filter((f) => f !== null));
    expect([...named].sort()).toEqual([...SHARED_OTHER.equipment].sort());
  });

  it("US-QS-32 · F-0256 · P-05 the offer line names every readable key of what a friend receives (ExchangeOffer): name, health, phase and photo too", () => {
    const named = new Set(Object.values(OFFER_FIELD).filter((f) => f !== null));
    expect([...named].sort()).toEqual([...SHARED_OTHER.offers].sort());
  });

  it("US-QS-32 · P-05 the health of an offer is derived from treatments, so the 'never' list says the history, not every treatment", () => {
    expect(neverSharedNames()).not.toContain("Behandlungen");
    expect(neverSharedNames()).toContain("Behandlungsverlauf");
    expect(sharedLine("offers")).toContain("offene oder letzte Behandlung");
  });

  it("US-QS-32 · F-0256 each kind says in one line what friends see of it, with the same words as the help", () => {
    expect(sharedLine("equipment")).toBe(
      "Freunde sehen: Typ, Name, Modell, Lichtstufe der Zone und Notiz.",
    );
    expect(sharedLine("wishes")).toBe("Freunde sehen: Art.");
    expect(sharedLine("offers")).toBe(
      "Freunde sehen: Art, Name der Pflanze, Angebotsform, Tausch oder Abgabe, Wunsch, Hinweis, offene oder letzte Behandlung, Ruhephase und Fotos (wenn geteilt).",
    );
  });

  it("US-QS-32 · F-0256 the line of the plants is the same fields as the help lists, in one sentence", () => {
    expect(plantsLine()).toBe(`Freunde sehen: ${sharedFieldsText()}.`);
  });
});
