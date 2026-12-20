import { beforeEach, describe, expect, it } from "vitest";
import { parseSpeciesSearchParams, speciesSearch } from "../index";
import { decodeSpeciesCursor, encodeSpeciesCursor } from "./search-params";
import { InMemorySpecies } from "../test-helpers";
import type { SpeciesSearchOptions, SpeciesValues } from "../types";

// FR-BES-24: the catalog and the search load in parts; the cursor is opaque; the filters go to the store (P-04).
const ID = "00000000-0000-4000-8000-000000000001";
const profile = (latinName: string, difficulty = 1): SpeciesValues => ({
  latinName,
  genus: latinName.split(" ")[0] ?? latinName,
  epithet: latinName.split(" ")[1] ?? null,
  cultivar: null,
  germanName: null,
  englishName: null,
  synonyms: [],
  familyGerman: null,
  familyLatin: null,
  difficulty,
  standardLevel: 2,
  lightDemandLux: 15000,
  softLeaf: false,
  dormancyFrom: null,
  dormancyUntil: null,
  locationHint: null,
  growthMeasure: "height",
  etiolationSigns: "x",
  wateringHint: null,
  substrate: null,
  pruning: null,
  growthHacks: null,
  successCriteria: "y",
  botanicalStory: null,
  source: null,
});
let store: InMemorySpecies;
const add = async (user: string, latinName: string, difficulty = 1) => {
  const r = await store.create(user, profile(latinName, difficulty), [
    { field: "latin", display: latinName, norm: latinName.toLowerCase() },
  ]);
  return r.value;
};
/** All parts of a search, following `next` the way a client does. */
async function parts(user: string, text: string, options: SpeciesSearchOptions = {}) {
  const out = [];
  let after: SpeciesSearchOptions["after"];
  for (let guard = 0; guard < 20; guard++) {
    const page = await speciesSearch(store, user, text, { ...options, after });
    out.push(page);
    if (page.next === null) return out;
    const parsed = parseSpeciesSearchParams({ after: page.next });
    if (!parsed.ok) throw new Error("The cursor does not parse");
    after = parsed.options.after;
  }
  throw new Error("The search did not end");
}

beforeEach(async () => {
  store = new InMemorySpecies(3);
  for (const n of ["Aloe a", "Aloe b", "Aloe c", "Aloe d", "Aloe e", "Aloe f", "Aloe g"])
    await add("anna", n, n === "Aloe d" ? 2 : 1);
});

describe("FR-BES-24 the next part of the species search", () => {
  it("FR-BES-24 gives the first part, the cursor of the next one and more=true until the last part", async () => {
    const [first, second, third, ...rest] = await parts("anna", "aloe");
    expect(first?.species.map((s) => s.latinName)).toEqual(["Aloe a", "Aloe b", "Aloe c"]);
    expect(first?.more).toBe(true);
    expect(typeof first?.next).toBe("string");
    expect(second?.species.map((s) => s.latinName)).toEqual(["Aloe d", "Aloe e", "Aloe f"]);
    expect(third?.species.map((s) => s.latinName)).toEqual(["Aloe g"]);
    expect(third).toMatchObject({ more: false, next: null });
    expect(rest).toEqual([]);
  });

  it("FR-BES-24 a result of exactly one part has no next part", async () => {
    const r = await speciesSearch(store, "anna", "aloe a");
    expect(r).toEqual({
      species: [expect.objectContaining({ latinName: "Aloe a" })],
      more: false,
      next: null,
    });
  });

  it("FR-BES-24 the empty text pages the whole visible catalog and a part after the last one is empty", async () => {
    const all = (await parts("anna", "")).flatMap((p) => p.species.map((s) => s.latinName));
    expect(all).toHaveLength(7);
    const last = await speciesSearch(store, "anna", "", {
      after: { latinName: "Aloe g", id: store.rows[6]?.id ?? ID },
    });
    expect(last).toEqual({ species: [], more: false, next: null });
  });

  it("FR-BES-24 the filters difficulty, own and uncaught reach the store and keep paging", async () => {
    await add("ben", "Aloe h", 2);
    store.approve(store.rows[7]?.id ?? "");
    store.caught.set("anna", new Set([store.rows[0]?.id ?? "", store.rows[1]?.id ?? ""]));
    const names = async (options: SpeciesSearchOptions) =>
      (await parts("anna", "aloe", options)).flatMap((p) => p.species.map((s) => s.latinName));
    expect(await names({ difficulty: 2 })).toEqual(["Aloe d", "Aloe h"]);
    expect(await names({ own: true })).toHaveLength(7);
    expect(await names({ uncaught: true })).toEqual([
      "Aloe c",
      "Aloe d",
      "Aloe e",
      "Aloe f",
      "Aloe g",
      "Aloe h",
    ]);
    expect(await names({ difficulty: 2, uncaught: true, own: true })).toEqual(["Aloe d"]);
  });

  it("FR-BES-24 the filters never reveal another account's proposals or specimens (P-04)", async () => {
    await add("ben", "Aloe h");
    store.caught.set("ben", new Set([store.rows[0]?.id ?? ""]));
    const forBen = await speciesSearch(store, "ben", "aloe", { own: true });
    expect(forBen.species.map((s) => s.latinName)).toEqual(["Aloe h"]);
    const forAnna = await speciesSearch(store, "anna", "aloe a", { uncaught: true });
    expect(forAnna.species).toHaveLength(1);
  });
});

describe("FR-BES-24 the cursor and the parameters of the search", () => {
  it("FR-BES-24 the cursor is opaque text that gives back the Latin name and the ID", () => {
    const text = encodeSpeciesCursor({ latinName: "Aloe vera 'Ü'", id: ID });
    expect(decodeSpeciesCursor(text)).toEqual({ latinName: "Aloe vera 'Ü'", id: ID });
    expect(text).not.toContain(" ");
  });

  it.each([
    ["no text at all", ""],
    ["no cursor", "abc"],
    ["JSON of another shape", encodeURIComponent('{"latinName":1,"id":2}')],
    ["an ID that is no UUID", encodeURIComponent('{"latinName":"Aloe","id":"7"}')],
    ["a NUL character in the name", encodeURIComponent(`{"latinName":"A\\u0000","id":"${ID}"}`)],
    ["null", encodeURIComponent("null")],
  ])("FR-BES-24 %s is no cursor", (_what, text) => {
    expect(decodeSpeciesCursor(text)).toBeNull();
  });

  it("FR-BES-24 the parameters become the options of the store; an absent one stays absent", () => {
    expect(parseSpeciesSearchParams({})).toEqual({ ok: true, options: {} });
    const after = encodeSpeciesCursor({ latinName: "Aloe", id: ID });
    expect(parseSpeciesSearchParams({ difficulty: "3", own: "1", uncaught: "1", after })).toEqual({
      ok: true,
      options: { difficulty: 3, own: true, uncaught: true, after: { latinName: "Aloe", id: ID } },
    });
  });

  it.each([
    ["difficulty", { difficulty: "0" }],
    ["difficulty", { difficulty: "4" }],
    ["difficulty", { difficulty: "leicht" }],
    ["own", { own: "yes" }],
    ["own", { own: "" }],
    ["uncaught", { uncaught: "true" }],
    ["after", { after: "garbage" }],
  ])("FR-BES-24 a refused %s is named and nothing is corrected", (field, params) => {
    expect(parseSpeciesSearchParams(params)).toEqual({ ok: false, field });
  });
});
