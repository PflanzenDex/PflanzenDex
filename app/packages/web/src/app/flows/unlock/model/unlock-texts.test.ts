import { describe, expect, it } from "vitest";
import type { UnlockEntry } from "./unlock-api";
import { functionAddress, isShownLocked, lockLine, lockMark, lockSentence } from "./unlock-texts";

const locked = (over: Partial<UnlockEntry>): UnlockEntry => ({
  id: "friends",
  state: "locked",
  announced: true,
  reasons: [],
  ways: [],
  mayUnlockNow: true,
  ...over,
});

describe("US-ONB-05 lock texts", () => {
  it("US-ONB-05 names the way for a missing time as a plain fact and marks it Bald", () => {
    const e = locked({
      id: "year_in_review",
      reasons: [{ kind: "days_since_first_specimen", needed: 365, have: 253 }],
      ways: [{ kind: "wait", days: 112, unlockDate: "2027-02-07" }],
    });
    expect(lockLine(e)).toBe("Jahresrückblick: noch 112 Tage");
    expect(lockMark(e)).toBe("Bald");
  });

  it("US-ONB-05 names missing plants and marks it Noch gesperrt", () => {
    const e = locked({
      id: "swapping",
      reasons: [{ kind: "specimens", needed: 5, have: 2 }],
      ways: [{ kind: "add_specimens", missing: 3 }],
    });
    expect(lockLine(e)).toBe("Tauschbörse: lege noch 3 Pflanzen an");
    expect(lockMark(e)).toBe("Noch gesperrt");
    const none = locked({
      id: "swapping",
      reasons: [{ kind: "specimens", needed: 3, have: 0 }],
      ways: [{ kind: "add_specimens", missing: 3 }],
    });
    expect(lockLine(none)).toBe("Tauschbörse: lege 3 Pflanzen an");
  });

  it("US-ONB-05 joins several ways with oder, one day in the singular", () => {
    const e = locked({
      id: "wishlist",
      reasons: [
        { kind: "days_since_first_specimen", needed: 28, have: 27 },
        { kind: "specimens", needed: 5, have: 4 },
      ],
      ways: [
        { kind: "wait", days: 1, unlockDate: "2026-11-01" },
        { kind: "add_specimens", missing: 1 },
      ],
    });
    expect(lockLine(e)).toBe("Wunschliste: noch 1 Tag oder lege noch 1 Pflanze an");
  });

  it("US-ONB-05 shows only announced locked functions: never open ones, never calm-mode ones", () => {
    expect(isShownLocked(locked({}))).toBe(true);
    expect(isShownLocked(locked({ announced: false }))).toBe(false);
    expect(isShownLocked(locked({ state: "open", mayUnlockNow: false }))).toBe(false);
  });
});

describe("US-QS-32 · F-0099 only a function the app really holds back counts as locked", () => {
  it.each(["friends", "swapping", "pot_labels"])(
    "US-QS-32 · F-0099 %s is withheld while locked, so it shows as locked",
    (id) => expect(isShownLocked(locked({ id: id as UnlockEntry["id"] }))).toBe(true),
  );

  it.each(["ai_access", "care_rhythm", "anniversaries", "year_in_review"])(
    "US-ONB-05 · FR-ONB-04 %s is usable while the registry stages it: no lock mark, no row, no 'Jetzt freischalten'",
    (id) => expect(isShownLocked(locked({ id: id as UnlockEntry["id"] }))).toBe(false),
  );

  it.each(["wishlist", "discover", "equipment", "treatments", "measuring", "pokedex"])(
    "US-QS-32 · F-0099 %s works while the registry stages it: no lock mark, no row, no 'Jetzt freischalten'",
    (id) => expect(isShownLocked(locked({ id: id as UnlockEntry["id"] }))).toBe(false),
  );
});

describe("US-QS-32 · F-0031 the line of a locked row is a sentence", () => {
  it("US-QS-32 · F-0031 plants and days: 'Braucht noch 4 Pflanzen oder 28 Tage.' with the number and its noun joined", () => {
    const e = locked({
      id: "ai_access",
      ways: [
        { kind: "add_specimens", missing: 4 },
        { kind: "wait", days: 28, unlockDate: "2027-01-10" },
      ],
    });
    expect(lockSentence(e)).toBe("Braucht noch 4\u00a0Pflanzen oder 28\u00a0Tage.");
  });

  it("US-QS-32 · F-0031 · SG-FMT-03 one plant and one day are singular", () => {
    const e = locked({
      ways: [
        { kind: "add_specimens", missing: 1 },
        { kind: "wait", days: 1, unlockDate: "2027-01-10" },
      ],
    });
    expect(lockSentence(e)).toBe("Braucht noch 1\u00a0Pflanze oder 1\u00a0Tag.");
  });

  it("US-QS-32 · F-0031 the first plant is a thing the keeper still needs", () => {
    expect(lockSentence(locked({ ways: [{ kind: "add_first_specimen" }] }))).toBe(
      "Braucht noch deine erste Pflanze.",
    );
  });

  it("US-QS-32 · F-0031 a function that opens tomorrow says so in a sentence", () => {
    const e = locked({ ways: [{ kind: "wait", days: 0, unlockDate: "2027-01-10" }] });
    expect(lockSentence(e)).toBe("Ab morgen offen.");
  });

  it("US-QS-32 · F-0031 the sentence ends with a full stop and holds no colon (SG-COPY-01)", () => {
    const e = locked({ ways: [{ kind: "wait", days: 12, unlockDate: "2027-01-10" }] });
    expect(lockSentence(e)).toMatch(/^[^:]+\.$/);
  });
});

describe("US-BES-18 the lock page of the import", () => {
  it("US-BES-18 the lock page of csv_import leads to the import page, not to the collection", () => {
    expect(functionAddress("csv_import")).toBe("/collection/import");
  });
});
