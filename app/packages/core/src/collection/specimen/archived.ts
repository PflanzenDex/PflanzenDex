// Archive (US-BES-07): the archived specimens of an account, viewable and restorable.
import type { CardMeasurementView, MeasurementSource } from "../cards/cards-types";
import { speciesDisplayName } from "../shared/name";
import { SPECIMEN_STATUS_ARCHIVED, type SpeciesSource, type SpecimenStore } from "../shared/types";

export interface ArchivedEntry {
  readonly id: string;
  readonly name: string;
  /** Name of the species, `null` means "unknown" (P-08). */
  readonly speciesName: string | null;
  readonly caughtAt: string | null;
  /** Lokales Kalenderdatum `JJJJ-MM-TT` (NFR-08). */
  readonly archivedAt: string;
  /** The reason the keeper gave; the empty string when none was given (the archive in one tap, issue 1977): "unknown" (P-08), never invented. */
  readonly archivedReason: string;
  /**
   * The most recent photo of the plant, the one its card showed (US-QS-32, issue 1912); `null` when it has none (the
   * row and the page draw the placeholder, P-08). Missing when the read was made without a measurement source.
   */
  readonly photo?: CardMeasurementView["photo"];
}

export interface ArchivedDependencies {
  readonly specimens: Pick<SpecimenStore, "list">;
  readonly species: SpeciesSource;
  /** Optional: without it the entries carry no `photo` (the AI read needs none). Asked once, for the archived plants only. */
  readonly measurements?: MeasurementSource;
}

/** Most recently archived first; with the same date the name decides, so the order is stable. */
const newestFirst = (a: ArchivedEntry, b: ArchivedEntry) =>
  b.archivedAt.localeCompare(a.archivedAt) || a.name.localeCompare(b.name, "de");

/** The archived specimens of the account (US-BES-07); never a foreign one (P-04, the store knows only the account). */
export async function specimenArchived(
  deps: ArchivedDependencies,
  userId: string,
): Promise<readonly ArchivedEntry[]> {
  const rows = (await deps.specimens.list(userId)).filter(
    (z) => z.status === SPECIMEN_STATUS_ARCHIVED,
  );
  const speciesIds = [...new Set(rows.map((z) => z.speciesId))];
  const species = await deps.species.findMany(userId, speciesIds);
  const names = new Map(
    speciesIds.map((id, i) => [id, species[i] ? speciesDisplayName(species[i]) : null] as const),
  );
  const photos = await photosOf(deps.measurements, userId, rows);
  return rows
    .map((z) => ({
      id: z.id,
      name: z.name,
      speciesName: names.get(z.speciesId) ?? null,
      caughtAt: z.caughtAt,
      archivedAt: z.archivedAt ?? "",
      archivedReason: z.archivedReason ?? "",
      ...(photos ? { photo: photos.get(z.id)?.photo ?? null } : {}),
    }))
    .sort(newestFirst);
}

/** One question to the port for all archived plants of the account; `null` without a source or without a plant. */
async function photosOf(
  source: MeasurementSource | undefined,
  userId: string,
  rows: readonly { readonly id: string }[],
): Promise<ReadonlyMap<string, CardMeasurementView> | null> {
  if (!source || rows.length === 0) return null;
  return source.forSpecimens(
    userId,
    rows.map((z) => z.id),
  );
}
