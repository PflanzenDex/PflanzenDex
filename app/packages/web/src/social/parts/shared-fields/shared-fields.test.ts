import { describe, expect, it } from "vitest";
import type { SharedSpecimen } from "@pflanzendex/core";
import {
  neverSharedNames,
  SHARED_FIELDS,
  sharedFieldNames,
  sharedFieldsText,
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
