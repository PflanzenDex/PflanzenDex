// US-BES-12, round 6 (#2968): the seed writer reads its five flags in pairs and refuses a run that lacks one. No files, no network.
import { describe, expect, it } from "vitest";
import { parseSeedArgs, seedSummary } from "./seed-cli.ts";
import type { SeedBuildReport } from "./seed-model.ts";

const ALL = [
  "--normalized",
  "/s/catalog-normalized.json",
  "--cache",
  "/s/cache",
  "--start",
  "/s/V001.json",
  "--out",
  "/s/V002.json",
  "--report",
  "/s/report.json",
];

describe("US-BES-12 seed writer flags", () => {
  it("US-BES-12: every flag is read from its pair of arguments", () => {
    expect(parseSeedArgs(ALL)).toEqual({
      normalized: "/s/catalog-normalized.json",
      cache: "/s/cache",
      start: "/s/V001.json",
      out: "/s/V002.json",
      report: "/s/report.json",
    });
  });

  it("US-BES-12: a run without one of the five flags is refused with the usage line", () => {
    expect(() => parseSeedArgs(ALL.slice(0, 8))).toThrow(/usage: /);
  });

  it("US-BES-12: an unknown flag or a flag without a value is refused", () => {
    expect(() => parseSeedArgs([...ALL, "--force"])).toThrow(/usage: /);
    expect(() => parseSeedArgs([...ALL.slice(0, 9)])).toThrow(/usage: /);
  });
});

const REPORT: SeedBuildReport = {
  species: 773,
  cultivars: 0,
  synonyms: 13,
  startDuplicates: [],
  dropped: [],
  synonymsDropped: [],
  droppedByReason: { "not-binomial": 11, "weak-link": 58 },
};

describe("US-VAR-01 seed writer summary", () => {
  it("US-VAR-01: the printed line names the counts and the drops by reason, weak links included", () => {
    expect(seedSummary(REPORT)).toBe(
      "seed: 773 species, 0 cultivars, 13 synonyms; left out: not-binomial 11, weak-link 58",
    );
  });

  it("US-VAR-01: a run that leaves nothing out says so", () => {
    expect(seedSummary({ ...REPORT, droppedByReason: {} })).toBe(
      "seed: 773 species, 0 cultivars, 13 synonyms; left out: none",
    );
  });
});
