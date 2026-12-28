// The names the inbox shows for a drafted write of the collection (US-KI-09, US-KI-14): a draft holds ids, not names.
import { isId } from "../../kernel";
import type { AiDraft } from "../drafts";
import type { CollectionReadSource } from "../reads/types";
import { LIGHT_WRITES } from "./specs/light-write-specs";
import { CREATE_WRITE, SPECIMEN_WRITES, WATERING_WRITE } from "./specs/specimen-write-specs";

export type DraftNameSource = Pick<
  CollectionReadSource,
  "specimens" | "speciesNames" | "locations" | "zones"
>;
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

/** The drafted new plants with the name of their species: all species in one read, each id once (NFR-12). */
async function withSpeciesNames(source: DraftNameSource, userId: string, drafts: Drafts) {
  const held = drafts.filter((d) => d.type === CREATE_WRITE).map(speciesIdOf);
  // Stored content is not trusted: only ids reach the database.
  const ids = [...new Set(held.filter(isId))];
  const read = ids.length ? await source.speciesNames(userId, ids) : [];
  const names = new Map<unknown, (typeof read)[number]>(ids.map((id, i) => [id, read[i] ?? null]));
  return drafts.map((d) => {
    if (d.type !== CREATE_WRITE) return d;
    const species = names.get(speciesIdOf(d));
    return {
      ...d,
      speciesName: species?.name ?? null,
      speciesLatinName: species?.latinName ?? null,
    };
  });
}

/** The list that names the entry a drafted change of a location or light zone changes (US-KI-15). */
const PLACE_CHANGES: Readonly<Record<string, "locations" | "zones">> = {
  update_location: "locations",
  update_light_zone: "zones",
};

const PLACE_WRITES: ReadonlySet<string> = new Set(LIGHT_WRITES);
const contentOf = (draft: AiDraft) =>
  (draft.content ?? {}) as { id?: unknown; lightZoneId?: unknown };
/** The light zone a drafted location gets; without one, or with `null` for "none", there is no name to read. */
const zoneIdOf = (draft: AiDraft) =>
  PLACE_WRITES.has(draft.type) ? (contentOf(draft).lightZoneId ?? undefined) : undefined;

/**
 * The drafts of locations and light zones with the current name of the changed one and the name of the light zone a
 * location gets, so the keeper reads every value before adopting it (KI-R3); each list is read once and only if needed.
 */
async function withPlaceNames(source: DraftNameSource, userId: string, drafts: Drafts) {
  const lists = new Set(drafts.flatMap((d) => PLACE_CHANGES[d.type] ?? []));
  if (drafts.some((d) => zoneIdOf(d) !== undefined)) lists.add("zones");
  const read = await Promise.all([...lists].map((list) => source[list](userId)));
  const names = new Map<unknown, string>(read.flat().map((p) => [p.id, p.name]));
  return drafts.map((d) => ({
    ...d,
    ...(PLACE_CHANGES[d.type] ? { placeName: names.get(contentOf(d).id) ?? null } : {}),
    ...(zoneIdOf(d) === undefined ? {} : { lightZoneName: names.get(zoneIdOf(d)) ?? null }),
  }));
}

/**
 * The drafts with the plant's name on a change of a plant, the species' name on a new plant and the name of a changed
 * location or light zone. Only what the account may see is read, so a foreign one stays unnamed (P-04), and only if such
 * a draft is in the list.
 */
export async function withDraftNames(source: DraftNameSource, userId: string, drafts: Drafts) {
  const plants = await withPlantNames(source, userId, drafts);
  return withPlaceNames(source, userId, await withSpeciesNames(source, userId, plants));
}
