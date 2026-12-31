import { describe, expect, it } from "vitest";
import type { NameField, SpeciesHit } from "../types";
import { parentAmong, parentKey } from "./link";

// `parentAmong` reads the id, the review state, the cultivar and the matched field only.
const hit = (field: NameField, extra: Partial<SpeciesHit>) =>
  ({
    id: "id",
    cultivar: null,
    reviewStatus: "curated",
    hit: { field, display: "x" },
    ...extra,
  }) as SpeciesHit;

describe("US-VAR-01 the species of a cultivar entry has the same genus and epithet", () => {
  it("is the key of genus and epithet, without the cultivar", () => {
    expect(
      parentKey({ genus: "Monstera", epithet: "deliciosa", cultivar: "Thai Constellation" }),
    ).toBe("monstera deliciosa");
  });

  it("is the genus alone for a cultivar without epithet", () => {
    expect(parentKey({ genus: "Echeveria", epithet: null, cultivar: "Perle" })).toBe("echeveria");
  });

  it("is nothing for a species: only a cultivar entry has one", () => {
    expect(parentKey({ genus: "Monstera", epithet: "deliciosa", cultivar: null })).toBeNull();
  });

  it("takes an approved species under its name before one that carries it as a synonym", () => {
    const synonym = hit("synonym", { id: "s", cultivar: null });
    const latin = hit("latin", { id: "l", cultivar: null });
    expect(parentAmong([synonym, latin])?.id).toBe("l");
    expect(parentAmong([synonym])?.id).toBe("s");
  });

  it("takes neither a proposal nor another cultivar entry nor a common-name match", () => {
    expect(
      parentAmong([
        hit("latin", { id: "p", cultivar: null, reviewStatus: "proposal" }),
        hit("latin", { id: "c", cultivar: "Albo" }),
        hit("german", { id: "g", cultivar: null }),
      ]),
    ).toBeNull();
  });
});
