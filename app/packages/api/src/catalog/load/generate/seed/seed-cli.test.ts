// US-BES-12, round 6 (#2968): the seed writer reads its five flags in pairs and refuses a run that lacks one. No files, no network.
import { describe, expect, it } from "vitest";
import { parseSeedArgs } from "./seed-cli.ts";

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
