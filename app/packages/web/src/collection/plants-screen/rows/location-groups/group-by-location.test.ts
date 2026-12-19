import { describe, expect, it } from "vitest";
import { groupFacts, locationChoices, UNKNOWN_PLACE, UNPLACED_KEY } from "./group-by-location";

describe("US-QS-14 plants grouped by location", () => {
  it("SG-TYPE-07 US-QS-15 the number and its unit are joined by a no-break space", () => {
    expect(groupFacts("Zone 3", 1)).toContain("1\u00a0Pflanze");
    expect(groupFacts("Zone 3", 12)).toContain("12\u00a0Pflanzen");
    expect(groupFacts("Zone 3", 12)).not.toMatch(/\d Pflanzen/);
  });

  it("US-QS-14 US-QS-32 the secondary line names the zone and the full number of plants, not the place (issue 1913)", () => {
    expect(groupFacts("Zone 3", 1)).toBe("Zone 3 · 1\u00a0Pflanze");
    expect(groupFacts("Zone 2", 2)).toBe("Zone 2 · 2\u00a0Pflanzen");
    expect(groupFacts("Zone 3", 5)).not.toContain("Flur");
  });

  it("US-QS-32 the cutting light on the line reads with brackets, the other zones as they are", () => {
    expect(groupFacts("Zone 1 · Stecklingslicht", 5)).toBe(
      "Zone 1 (Stecklingslicht) · 5\u00a0Pflanzen",
    );
    expect(groupFacts("Lampe 2", 1)).toBe("Zone 2 · 1\u00a0Pflanze");
    expect(groupFacts("Regal oben", 1)).toBe("Regal oben · 1\u00a0Pflanze");
  });

  it("US-QS-32 an unknown zone carries its label, as it does on the plant row (owner answer Q08, P-08)", () => {
    expect(groupFacts(null, 1)).toBe("Lichtzone unbekannt · 1\u00a0Pflanze");
  });

  it("US-QS-32 a group without a zone part (the plants without a place) names the number only", () => {
    expect(groupFacts(undefined, 3)).toBe("3\u00a0Pflanzen");
    expect(groupFacts(undefined, 1)).toBe("1\u00a0Pflanze");
  });

  it("US-QS-14 the choices list the known places alphabetically, then the unknown place, then the unplaced plants", () => {
    const choices = locationChoices(
      [
        { locationId: "l2", location: "Wohnzimmer", lightZone: "Zone 2", count: 2 },
        { locationId: "l1", location: "Flur", lightZone: null, count: 1 },
        { locationId: "l3", location: null, lightZone: null, count: 1 },
      ],
      3,
    );
    expect(choices).toEqual([
      { key: "l1", label: "Flur", count: 1, zone: null },
      { key: "l2", label: "Wohnzimmer", count: 2, zone: "Zone 2" },
      { key: "l3", label: UNKNOWN_PLACE, count: 1, zone: null },
      { key: UNPLACED_KEY, label: UNKNOWN_PLACE, count: 3, zone: undefined },
    ]);
  });

  it("US-QS-14 no plants give no choices", () => {
    expect(locationChoices([], 0)).toEqual([]);
  });
});
