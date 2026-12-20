import type { Distribution, LightLocation, LightZone } from "@pflanzendex/core";

// Fixture data of the light zones of "Sammlung" (US-QS-14, US-LIC-05): the zones, the locations and the distribution over them.
const zone = (id: string, name: string, luxCeiling: number, sortOrder: number): LightZone => ({
  id,
  name,
  luxCeiling,
  ppfd: null,
  sortOrder,
  daylight: false,
});
export const zones = [
  zone("z1", "Zone 1", 20000, 1),
  zone("z2", "Zone 2", 8000, 2),
  zone("z3", "Zone 3", 4000, 3),
];
export const locations: LightLocation[] = [
  { id: "l1", name: "Fensterbank Süd", lightZoneId: "z3", kind: "indoor" },
  { id: "l2", name: "Regal Wohnzimmer", lightZoneId: "z2", kind: "indoor" },
];
export const distribution: Distribution = {
  zones: [
    {
      zone: zones[1] as LightZone,
      count: 2,
      plants: [
        { id: "b", speciesId: "art-b", name: "Monstera", location: "Regal Wohnzimmer" },
        { id: "c", speciesId: "art-c", name: "Bogenhanf", location: "Regal Wohnzimmer" },
      ],
    },
    {
      zone: zones[2] as LightZone,
      count: 1,
      plants: [{ id: "a", speciesId: "art-a", name: "Aloe", location: "Fensterbank Süd" }],
    },
  ],
  thinnest: [zones[2] as LightZone],
  notCounted: { cuttingLight: 0, archived: 0, zoneUnknown: 0 },
  cuttingLight: { zone: zones[0] as LightZone, count: 0, plants: [] },
  uncounted: [],
  lightNeedUnknown: [],
  hint: { text: "Zone 3 ist am dünnsten besetzt.", nextAction: "Prüfe, ob dort noch Platz ist." },
};
