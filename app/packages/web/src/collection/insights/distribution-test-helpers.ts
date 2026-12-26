import type { Distribution, LightZone, UncountedPlant, ZoneCount } from "@pflanzendex/core";

/** Answer of `GET /specimens/distribution` for an account without zones (tests only, no product code). */
export const EMPTY_DISTRIBUTION: { distribution: Distribution } = {
  distribution: {
    zones: [],
    thinnest: [],
    notCounted: { cuttingLight: 0, archived: 0, zoneUnknown: 0 },
    cuttingLight: null,
    uncounted: [],
    lightNeedUnknown: [],
    hint: {
      text: "Es gibt keine Lichtzone für erwachsene Pflanzen.",
      nextAction: "Lege unter „Licht“ mindestens zwei Lichtzonen an.",
    },
  },
};

/** The light zone `n` of an account (tests only): zone 1 is the cutting light, zones 2 to 4 are for adult plants. */
export const lamp = (n: number): LightZone => ({
  id: `z${n}`,
  name: `Lampe ${n}`,
  luxCeiling: 1000 * n,
  ppfd: null,
  sortOrder: n,
  daylight: false,
});

/** A zone with `count` plants named "Pflanze z<n>-<i>" that stand at "Regal" (tests only). */
export const counted = (zone: LightZone, count: number): ZoneCount => ({
  zone,
  count,
  plants: Array.from({ length: count }, (_, i) => ({
    id: `p${zone.sortOrder}-${i}`,
    speciesId: `s${zone.sortOrder}-${i}`,
    name: `Pflanze z${zone.sortOrder}-${i}`,
    location: "Regal",
  })),
});

/** One plant that no zone counts, with the reason (tests only). */
export const uncountedPlant = (
  id: string,
  reason: UncountedPlant["reason"],
  name = `Pflanze ${id}`,
): UncountedPlant => ({ id, speciesId: `s-${id}`, name, location: null, reason });
