import { describe, expect, it } from "vitest";
import { legacyPlantAddress, plantAddress, plantIdOfPath } from "./navigation";

describe("US-QS-32 · FX-41.2 the id of a plant in its address", () => {
  it("US-QS-32 the address holds the id URI-encoded, and the path gives it back decoded", () => {
    expect(plantAddress("a b/c")).toBe("/collection/plant/a%20b%2Fc");
    expect(plantIdOfPath("/collection/plant/a%20b%2Fc")).toBe("a b/c");
    expect(plantIdOfPath("/collection/plant/e1/extra")).toBe("e1");
  });

  it("US-QS-32 any other path, and a path without an id, names no plant", () => {
    for (const other of ["/collection", "/collection/plant/", "/collection/species/e1", "/e1"])
      expect(plantIdOfPath(other)).toBeNull();
  });

  it("US-QS-32 · SG-NAV-09 an id that does not decode names no plant, so the page shows its state, not a raw id", () => {
    expect(plantIdOfPath("/collection/plant/%E0%A4%A")).toBeNull();
    expect(plantIdOfPath("/collection/plant/%")).toBeNull();
  });
});

describe("US-QS-32 · FX-41.2 the old addresses of a plant lead to its page", () => {
  it("US-QS-32 a form of the plant the layer names keeps its form and plant", () => {
    expect(
      legacyPlantAddress("/collection", "?view=plants&sheet=plant-e1&form=marker&plant=e1"),
    ).toBe("/collection/plant/e1?form=marker&plant=e1");
  });

  it("US-QS-32 a form of another plant than the layer names is dropped: the page of one plant never opens the form of a second", () => {
    expect(
      legacyPlantAddress(
        "/collection",
        "?view=plants&sheet=plant-x&form=marker&plant=y&tab=pflege",
      ),
    ).toBe("/collection/plant/x?tab=pflege");
    expect(legacyPlantAddress("/collection", "?view=plants&sheet=notes-x&form=repot&plant=y")).toBe(
      "/collection/plant/x?page=notes",
    );
  });

  it("US-QS-32 a form without a layer names its plant by `plant`, unless it came from the archive", () => {
    expect(legacyPlantAddress("/collection", "?view=plants&form=marker&plant=y&tab=pflege")).toBe(
      "/collection/plant/y?form=marker&plant=y&tab=pflege",
    );
    expect(
      legacyPlantAddress("/collection", "?view=plants&form=catch-date&plant=e9&origin=archive"),
    ).toBeNull();
  });

  it("US-QS-32 any other address of the Sammlung, and any other path, is left as it is", () => {
    expect(legacyPlantAddress("/collection", "?view=plants&sheet=archive")).toBeNull();
    expect(legacyPlantAddress("/today", "?sheet=plant-e1")).toBeNull();
  });
});
