import { describe, expect, it } from "vitest";
import { pageTitle } from "../nav-item";
import { legacyReadAddress, READ_PAGE_PATHS, readPageOf, viewTitle } from "./navigation";

describe("US-QS-32 the topics of the Sammlung that are only read are pages with their own address (SG-NAV-04)", () => {
  it("US-QS-32 each has a path below the Sammlung, and the equipment wishes do not take the Wunschliste's name", () => {
    expect(READ_PAGE_PATHS).toEqual({
      costs: "/collection/costs",
      needs: "/collection/needs",
      lamps: "/collection/lamps",
      sensors: "/collection/sensors",
      equipmentWishes: "/collection/equipment-wishes",
      substrate: "/collection/substrate",
      lightReference: "/collection/light-reference",
    });
    expect(readPageOf("/collection/costs")).toBe("costs");
    expect(readPageOf("/collection/equipment-wishes/")).toBe("equipmentWishes");
    for (const other of ["/collection", "/collection/devices", "/collection/wish/w1", "/costs"])
      expect(readPageOf(other)).toBeNull();
  });

  it("US-QS-32 each page has the title of its topic in the tab (US-QS-09)", () => {
    expect(viewTitle("/collection/costs")).toBe(pageTitle("Kosten"));
    expect(viewTitle("/collection/needs")).toBe(pageTitle("Bedarf"));
    expect(viewTitle("/collection/lamps")).toBe(pageTitle("Lampen und Zonen"));
    expect(viewTitle("/collection/sensors")).toBe(pageTitle("Sensoren"));
    expect(viewTitle("/collection/equipment-wishes")).toBe(pageTitle("Geräte-Wünsche"));
    expect(viewTitle("/collection/substrate")).toBe(pageTitle("Substrat"));
    expect(viewTitle("/collection/light-reference")).toBe(pageTitle("Lichtbedarf und Einstufung"));
  });
});

describe("US-QS-32 · US-EQU-01 the old address of a sheet that is only read leads to its page", () => {
  const SHEETS = [
    ["costs", "/collection/costs"],
    ["needs", "/collection/needs"],
    ["lamps", "/collection/lamps"],
    ["sensors", "/collection/sensors"],
    ["wishes", "/collection/equipment-wishes"],
  ] as const;

  it.each(SHEETS)(
    "US-QS-32 the old sheet %s of the equipment leads to %s, with the mode named or left out",
    (sheet, page) => {
      expect(legacyReadAddress("/collection", `?view=equipment&sheet=${sheet}`)).toBe(page);
      expect(legacyReadAddress("/collection", `?sheet=${sheet}`)).toBe(page);
      expect(legacyReadAddress("/collection", `?view=plants&sheet=${sheet}`)).toBeNull();
      expect(legacyReadAddress("/today", `?sheet=${sheet}`)).toBeNull();
    },
  );

  it("US-QS-32 the old form of an equipment wish opens above the page of the wishes", () => {
    for (const search of ["?view=equipment&sheet=new-equipment-wish", "?sheet=new-equipment-wish"])
      expect(legacyReadAddress("/collection", search)).toBe(
        "/collection/equipment-wishes?sheet=new-equipment-wish",
      );
  });

  it("US-LIC-01 · US-QS-32 the old sheet of light demand and derivation leads to its page", () => {
    for (const search of [
      "?view=plants&manage=locations&sheet=reference",
      "?manage=locations&sheet=reference",
    ])
      expect(legacyReadAddress("/collection", search)).toBe("/collection/light-reference");
    expect(legacyReadAddress("/collection", "?view=plants&sheet=reference")).toBeNull();
  });

  it("US-LIC-05 · US-QS-32 the old sheet Hinweise leads to the list of the locations", () => {
    for (const search of [
      "?view=plants&manage=locations&sheet=hints",
      "?manage=locations&sheet=hints",
    ])
      expect(legacyReadAddress("/collection", search)).toBe(
        "/collection?view=plants&manage=locations&list=locations",
      );
    expect(legacyReadAddress("/collection", "?view=plants&sheet=hints")).toBeNull();
  });

  it("US-QS-32 the forms stay sheets, and every other address is left alone", () => {
    for (const search of [
      "?view=equipment&sheet=new",
      "?view=equipment&sheet=edit",
      "?view=equipment",
      "?view=plants&manage=locations&sheet=new-zone",
      "?view=plants&manage=locations&sheet=new-location",
      "?view=wishlist&sheet=wishes",
    ])
      expect(legacyReadAddress("/collection", search)).toBeNull();
    expect(legacyReadAddress("/collection/costs", "?sheet=new")).toBeNull();
  });
});
