// US-BES-12, US-POK-02: a Wikipedia target of a list is a candidate only when its article's Wikidata item has a taxon name
// (P225). A person, a concept without an item and a list page are skips with their reason, never dropped silently (P-10).
import { describe, expect, it } from "vitest";
import { FAKE_RETRIEVED_AT } from "../source/fake-feed.ts";
import type { ReadPage } from "./lists.ts";
import { mergeTargets } from "./merge.ts";
import type { Merged } from "./merge.ts";
import type { ItemFacts } from "./wikidata.ts";

const item = (id: string, taxonName: string | null): ItemFacts => ({
  id,
  url: `https://www.wikidata.org/wiki/${id}`,
  retrievedAt: FAKE_RETRIEVED_AT,
  taxonName,
  instanceOf: [],
  labels: {},
  descriptions: {},
  commonNamesDe: [],
  sitelinks: {},
});

const houseplantList = (targets: readonly string[]): ReadPage => ({
  lang: "en",
  title: "Houseplant",
  role: "houseplant",
  kind: "list",
  url: "https://en.wikipedia.org/wiki/Houseplant",
  retrievedAt: FAKE_RETRIEVED_AT,
  targets,
});

describe("US-BES-12 targets with a taxon name", () => {
  it("makes a target with a taxon name a candidate with its item, its article and its listing (US-BES-12)", () => {
    const merged: Merged = new Map();
    const skips = mergeTargets(
      [houseplantList(["Monstera deliciosa"])],
      new Map([["en:Monstera deliciosa", "Q1"]]),
      new Map([["Q1", item("Q1", "Monstera deliciosa")]]),
      merged,
    );
    expect(skips).toEqual([]);
    const entry = merged.get("Q1");
    expect(entry?.name).toBe("Monstera deliciosa");
    expect(entry?.refs.map((r) => r.feed)).toEqual(["wikidata", "wikipedia"]);
    expect(entry?.listedBy.map((l) => l.title)).toEqual(["Houseplant"]);
  });
});

describe("US-POK-02 targets that are no taxon", () => {
  it("skips a person and a concept with the reason not-a-taxon, never as a candidate (US-POK-02, P-10)", () => {
    const merged: Merged = new Map();
    const skips = mergeTargets(
      [houseplantList(["Carl Linnaeus", "Plant care"])],
      new Map([["en:Carl Linnaeus", "Q2"]]),
      new Map([["Q2", item("Q2", null)]]),
      merged,
    );
    expect(skips).toEqual([
      { name: "Carl Linnaeus", reason: "not-a-taxon", source: "en:Houseplant" },
      { name: "Plant care", reason: "not-a-taxon", source: "en:Houseplant" },
    ]);
    expect(merged.size).toBe(0);
  });

  it("skips a list page with the reason list-page, even when its item carries a name (US-POK-02, P-10)", () => {
    const merged: Merged = new Map();
    const skips = mergeTargets(
      [houseplantList(["List of houseplants"])],
      new Map([["en:List of houseplants", "Q3"]]),
      new Map([["Q3", item("Q3", "List of houseplants")]]),
      merged,
    );
    expect(skips).toEqual([
      { name: "List of houseplants", reason: "list-page", source: "en:Houseplant" },
    ]);
    expect(merged.size).toBe(0);
  });
});
