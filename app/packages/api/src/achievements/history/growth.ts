import {
  growthMoments,
  growthRate,
  growthTrend,
  isId,
  readAchievementSettings,
  type AchievementSettingsStore,
  type GrowthFigure,
  type GrowthFigureSource,
  type MeasurementStore,
  type SpecimenStore,
} from "@pflanzendex/core";

/** The ports of the growth moments: the own specimens and measurements only (P-04). */
export interface GrowthSources {
  readonly specimens: Pick<SpecimenStore, "find">;
  readonly measurements: Pick<MeasurementStore, "list">;
}

/** One derivation of the growth moments for the growth read and the plant cards (P-01): the care module's rate and trend. */
const momentsOf = (rows: Awaited<ReturnType<MeasurementStore["list"]>>) =>
  growthMoments(
    rows.map((m) => ({ id: m.id, date: m.date, value: m.value, quality: m.quality })),
    { rateOf: growthRate, trendOf: (upTo) => growthTrend(upTo).trend },
  );

/**
 * Growth moment of the newest measurement and the measurements that set a personal record (US-ACH-05), derived from the
 * specimen's own measurements on every request (FR-ACH-02). The rate and the trend of the care module are passed in
 * (`growthRate`, one derivation with its minimum span of 90 days, US-QS-32), so a short course shows no moment and a slower
 * trend shows nothing. `null` for an unknown or foreign specimen (both look the same, P-04).
 */
export async function achievementsGrowth(src: GrowthSources, userId: string, specimenId: string) {
  if (!isId(specimenId)) return null;
  const id = specimenId.toLowerCase();
  if (!(await src.specimens.find(userId, id))) return null;
  const moments = momentsOf(await src.measurements.list(userId, id));
  return { calmMode: false as const, latest: moments.latest, records: moments.records };
}

/** The ports of the figure on the plant cards: the own calm mode and measurements only (P-04). */
export interface GrowthFigureSources {
  readonly settings: Pick<AchievementSettingsStore, "find">;
  readonly measurements: Pick<MeasurementStore, "listMany">;
}

/**
 * The growth since the first reading for the plant cards (US-ACH-05, "3 cm gewachsen seit …" under "Letzte Messung"), so
 * the line is there when the plant's page paints: the same moment as `achievementsGrowth`, from one read of the
 * measurements of all asked plants (NFR-12). In calm mode no plant has a figure (US-ACH-08).
 */
export function growthFigures(src: GrowthFigureSources): GrowthFigureSource {
  return {
    async forSpecimens(userId, specimenIds) {
      const figures = new Map<string, GrowthFigure>();
      if (specimenIds.length === 0) return figures;
      if ((await readAchievementSettings(src.settings, userId)).calmMode) return figures;
      for (const [id, rows] of await src.measurements.listMany(userId, specimenIds)) {
        const { latest } = momentsOf(rows);
        if (latest.kind === "moment")
          figures.set(id, { since: latest.since, growth: latest.growth });
      }
      return figures;
    },
  };
}
