import { describe, expect, it } from "vitest";
import {
  ARCHIVE_PATH,
  MILESTONES_PATH,
  legacyArchiveAddress,
  legacyPlantAddress,
  plantAddress,
  plantIdOfPath,
  viewTitle,
} from "./navigation";
import { pageTitle } from "../nav-item";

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

  it("US-QS-32 Q-98 the old care profile sheet of a plant leads to its sub-page on the tab 'Pflege' and keeps the other parameters", () => {
    expect(
      legacyPlantAddress("/collection", "?view=plants&sheet=profil-e1&field=lichtbedarf"),
    ).toBe("/collection/plant/e1?field=lichtbedarf&page=care-profile&tab=pflege");
  });

  it("US-QS-32 any other address of the Sammlung, and any other path, is left as it is", () => {
    expect(legacyPlantAddress("/collection", "?view=plants&sheet=archive")).toBeNull();
    expect(legacyPlantAddress("/today", "?sheet=plant-e1")).toBeNull();
  });
});

describe("US-BES-07 the archive is a page of the Sammlung (issue 1855)", () => {
  it("US-BES-07 · US-QS-32 the old address of the Archiv layer leads to the archive page", () => {
    expect(legacyArchiveAddress("/collection", "?view=plants&sheet=archive")).toBe(ARCHIVE_PATH);
    expect(legacyArchiveAddress("/collection", "?sheet=archive")).toBe(ARCHIVE_PATH);
  });

  it("US-BES-07 any other address is left as it is", () => {
    expect(legacyArchiveAddress("/collection", "?view=plants")).toBeNull();
    expect(legacyArchiveAddress("/today", "?sheet=archive")).toBeNull();
    expect(legacyArchiveAddress(ARCHIVE_PATH, "")).toBeNull();
  });

  it("US-BES-07 · US-QS-09 the page is titled Archiv", () => {
    expect(viewTitle(ARCHIVE_PATH)).toBe(pageTitle("Archiv"));
    expect(viewTitle(MILESTONES_PATH)).toBe(pageTitle("Meilensteine"));
  });
});
