// The names the inbox shows for a drafted write of the collection (US-KI-09, US-KI-14): a draft holds ids, not names.
import type { AiDraft } from "../drafts";
import type { CollectionReadSource } from "../reads/types";
import { CREATE_WRITE, SPECIMEN_WRITES, WATERING_WRITE } from "./specimen-write-specs";

export type DraftNameSource = Pick<CollectionReadSource, "specimens" | "speciesName">;
type Drafts = readonly AiDraft[];

/** The writes that change a plant the account has already; a new plant (`create_specimen`) has none yet. */
const PLANT_CHANGES: ReadonlySet<string> = new Set(
  SPECIMEN_WRITES.filter((write) => write !== CREATE_WRITE),
);

/** The id of the plant a draft of a change names: the one it changes, or the first one a watering waters. */
function plantIdOf(draft: AiDraft): unknown {
  const content = (draft.content ?? {}) as { specimenId?: unknown; specimenIds?: unknown };
  if (draft.type !== WATERING_WRITE) return content.specimenId;
  return Array.isArray(content.specimenIds) ? content.specimenIds[0] : undefined;
}

/** The drafts of a plant change with the plant's current name; the plants are read only if there is such a draft. */
async function withPlantNames(source: DraftNameSource, userId: string, drafts: Drafts) {
  if (!drafts.some((d) => PLANT_CHANGES.has(d.type))) return drafts;
  // Only the names are read, so no date of the plants is derived from the time zone.
  const plants = await source.specimens(userId, "UTC");
  const names = new Map(plants.map((p) => [p.id, p.name]));
  return drafts.map((d) => {
    if (!PLANT_CHANGES.has(d.type)) return d;
    const id = plantIdOf(d);
    return { ...d, plantName: (typeof id === "string" && names.get(id)) || null };
  });
}

/** The species a drafted new plant holds: it has no name of its own yet. */
const speciesIdOf = (draft: AiDraft) =>
  (draft.content as { speciesId?: unknown } | null)?.speciesId;

/** The drafted new plants with the name of their species, each species read once. */
async function withSpeciesNames(source: DraftNameSource, userId: string, drafts: Drafts) {
  const ids = new Set(drafts.filter((d) => d.type === CREATE_WRITE).map(speciesIdOf));
  const read = [...ids].map(async (id) => {
    const name = typeof id === "string" ? await source.speciesName(userId, id) : null;
    return [id, name] as const;
  });
  const names = new Map(await Promise.all(read));
  return drafts.map((d) =>
    d.type === CREATE_WRITE ? { ...d, speciesName: names.get(speciesIdOf(d)) ?? null } : d,
  );
}

/**
 * The drafts with the plant's name on a change of a plant and the species' name on a new plant. Only what the account
 * may see is read, so a foreign plant or species stays unnamed (P-04), and only if such a draft is in the list.
 */
export async function withDraftNames(source: DraftNameSource, userId: string, drafts: Drafts) {
  return withSpeciesNames(source, userId, await withPlantNames(source, userId, drafts));
}
