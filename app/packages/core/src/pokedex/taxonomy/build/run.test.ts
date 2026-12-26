import { describe, expect, it } from "vitest";
import { appError, failed, ok } from "../../../kernel";
import type { SourceClient, SourceOutcome, SourceRequest } from "../../../kernel";
import type { TaxonomyBuild, TaxonomyStore } from "../types";
import { TAXONOMY_JOB_TYPE, fingerprintOf, orderTaxonomyBuild, runTaxonomyBuild } from "./run";

const NOW = new Date("2026-10-06T10:00:00Z");
function memory(initial: string | null = null) {
  const state = { fingerprint: initial, replaced: [] as TaxonomyBuild[] };
  const store: TaxonomyStore = {
    async fingerprint() {
      return state.fingerprint;
    },
    async replace(build) {
      state.replaced.push(build);
      state.fingerprint = build.fingerprint;
    },
  };
  return { state, store };
}
const names = (...n: string[]) => ({ latinNames: async () => n });
const down: SourceClient = { get: async () => failed(appError("source.unavailable")) };
const noMatch: SourceClient = {
  get: async () => ({
    ok: true,
    value: {
      kind: "found",
      cached: false,
      data: { results: [] },
      provenance: { source: "opentree", url: "u", retrievedAt: NOW.toISOString() },
    },
  }),
};

describe("US-POK-03 build job", () => {
  it("US-POK-03 queues a build when the catalog differs from the tree, once per fingerprint", async () => {
    const { store } = memory(null);
    const ordered: [string, string][] = [];
    const order = async (t: string, k: string) => void ordered.push([t, k]);
    expect(await orderTaxonomyBuild({ names: names("Ficus benjamina"), store, order })).toBe(
      "queued",
    );
    expect(ordered).toEqual([[TAXONOMY_JOB_TYPE, fingerprintOf(["Ficus benjamina"])]]);
  });

  it("US-POK-03 queues nothing when the catalog is unchanged or empty", async () => {
    const { store } = memory(fingerprintOf(["Ficus benjamina"]));
    const order = async () => {
      throw new Error("must not run");
    };
    expect(await orderTaxonomyBuild({ names: names("Ficus benjamina"), store, order })).toBe(
      "up_to_date",
    );
    expect(await orderTaxonomyBuild({ names: names(), store, order })).toBe("empty");
  });

  it("US-POK-03 the fingerprint ignores order, spacing and duplicates but not content", () => {
    expect(fingerprintOf(["b b", "a a"])).toBe(fingerprintOf([" a  a", "b b", "a a"]));
    expect(fingerprintOf(["a a"])).not.toBe(fingerprintOf(["a b"]));
  });

  it("US-POK-03 a failed build throws with the code and keeps the previous tree", async () => {
    const { store, state } = memory("old");
    await expect(
      runTaxonomyBuild({ names: names("Ficus benjamina"), store, sources: down }, NOW),
    ).rejects.toThrow("source.unavailable");
    expect(state).toMatchObject({ fingerprint: "old", replaced: [] });
  });

  it("US-POK-03 stores the tree together with the error list in one replacement", async () => {
    const { store, state } = memory("old");
    await runTaxonomyBuild({ names: names("Nonexistus plantus"), store, sources: noMatch }, NOW);
    expect(state.replaced).toEqual([
      {
        fingerprint: fingerprintOf(["Nonexistus plantus"]),
        builtAt: NOW.toISOString(),
        taxa: [],
        failures: [{ latinName: "Nonexistus plantus", reason: "taxonomy.no_match" }],
      },
    ]);
  });

  it("US-POK-03 does nothing without a catalog change", async () => {
    const { store, state } = memory(fingerprintOf(["Ficus benjamina"]));
    await runTaxonomyBuild({ names: names("Ficus benjamina"), store, sources: down }, NOW);
    expect(state.replaced).toEqual([]);
  });
});

// US-POK-03: the synonyms of the catalog change the fingerprint and reach the build; a name without synonyms does not.
const SYNONYMS = new Map([["Ficus benjamina", ["Ficus nitida"]]]);
const catalogOf = (latin: string[], synonyms: ReadonlyMap<string, readonly string[]>) => ({
  latinNames: async () => latin,
  synonymsOf: async () => synonyms,
});
const CATALOG = "Acanthocereus tepalcatepecanus";
const ACCEPTED = "Peniocereus tepalcatepecanus";
const provenance = (source: SourceRequest["source"]) => ({
  source,
  url: "https://example.test/" + source,
  retrievedAt: NOW.toISOString(),
});
// OpenTree knows only the accepted name; every other source has no answer (not found), which the build accepts.
const synonymHit: SourceClient = {
  get: async (r) => {
    if (r.path === "/tnrs/match_names") {
      const asked = (r.body as { names: string[] }).names;
      const results = asked.map((name) =>
        name === ACCEPTED
          ? {
              name,
              matches: [
                {
                  matched_name: name,
                  is_synonym: false,
                  is_approximate_match: false,
                  taxon: { ott_id: 700181, unique_name: ACCEPTED, rank: "species" },
                },
              ],
            }
          : { name, matches: [] },
      );
      return ok({
        kind: "found",
        data: { results },
        cached: false,
        provenance: provenance("opentree"),
      } as SourceOutcome);
    }
    if (r.path === "/taxonomy/taxon_info")
      return ok({
        kind: "found",
        data: { lineage: [{ rank: "genus", name: "Peniocereus" }] },
        cached: false,
        provenance: provenance("opentree"),
      } as SourceOutcome);
    return ok({
      kind: "not_found",
      cached: false,
      provenance: provenance(r.source),
    } as SourceOutcome);
  },
};

describe("US-POK-03 build job with catalog synonyms", () => {
  it("US-POK-03 the fingerprint changes with the synonyms of a name, not with their order or spacing", () => {
    const plain = fingerprintOf(["Ficus benjamina"]);
    expect(fingerprintOf(["Ficus benjamina"], SYNONYMS)).not.toBe(plain);
    expect(
      fingerprintOf(
        ["Ficus benjamina"],
        new Map([["Ficus benjamina", ["Ficus nitida", "Ficus b c"]]]),
      ),
    ).not.toBe(fingerprintOf(["Ficus benjamina"], SYNONYMS));
    expect(
      fingerprintOf(
        ["Ficus benjamina"],
        new Map([["Ficus benjamina", ["Ficus b c", "Ficus nitida"]]]),
      ),
    ).toBe(
      fingerprintOf(
        ["Ficus benjamina"],
        new Map([["Ficus benjamina", ["Ficus nitida", " Ficus  b c"]]]),
      ),
    );
  });

  it("US-POK-03 a name without synonyms, a synonym equal to the name, or a synonym of another name keeps the fingerprint", () => {
    const plain = fingerprintOf(["Ficus benjamina"]);
    expect(fingerprintOf(["Ficus benjamina"], new Map([["Ficus benjamina", []]]))).toBe(plain);
    expect(
      fingerprintOf(["Ficus benjamina"], new Map([["Ficus benjamina", ["Ficus  benjamina"]]])),
    ).toBe(plain);
    expect(fingerprintOf(["Ficus benjamina"], new Map([["Ficus elastica", ["Ficus x"]]]))).toBe(
      plain,
    );
  });

  it("US-POK-03 queues a build when only a synonym changed, and nothing when the stored tree has it", async () => {
    const stale = memory(fingerprintOf(["Ficus benjamina"]));
    const ordered: [string, string][] = [];
    const order = async (t: string, k: string) => void ordered.push([t, k]);
    expect(
      await orderTaxonomyBuild({
        names: catalogOf(["Ficus benjamina"], SYNONYMS),
        store: stale.store,
        order,
      }),
    ).toBe("queued");
    expect(ordered).toEqual([[TAXONOMY_JOB_TYPE, fingerprintOf(["Ficus benjamina"], SYNONYMS)]]);

    const current = memory(fingerprintOf(["Ficus benjamina"], SYNONYMS));
    expect(
      await orderTaxonomyBuild({
        names: catalogOf(["Ficus benjamina"], SYNONYMS),
        store: current.store,
        order: async () => {
          throw new Error("must not run");
        },
      }),
    ).toBe("up_to_date");
  });

  it("US-POK-03 the build job stores a synonym hit under the catalog name, with the fingerprint of names and synonyms", async () => {
    const { store, state } = memory(null);
    const synonyms = new Map([[CATALOG, [ACCEPTED]]]);
    await runTaxonomyBuild(
      { names: catalogOf([CATALOG], synonyms), store, sources: synonymHit },
      NOW,
    );
    expect(state.replaced).toHaveLength(1);
    expect(state.replaced[0]).toMatchObject({
      fingerprint: fingerprintOf([CATALOG], synonyms),
      taxa: [{ latinName: CATALOG, lineage: { acceptedName: ACCEPTED, genus: "Peniocereus" } }],
      failures: [],
    });
  });
});
