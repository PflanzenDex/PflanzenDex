// The names the inbox shows for a drafted write of the collection (US-KI-09, US-KI-14): a draft holds ids, not names.
import { idField, isId } from "../../kernel";
import type { AiDraft } from "../drafts";
import type { CollectionReadSource } from "../reads/types";
import { withAddedLocation, withAssessed, type AddedNameSource } from "./added-draft-names";
import {
  draftedTreatments,
  withCorrected,
  withMoveTargets,
  type CareNameSource,
} from "./care-draft-names";
import type { TreatmentItem } from "./refs/treatment-ref";
import { CARE_WRITES, COMPLETE_WRITE, MOVE_WRITE, PLAN_WRITE } from "./specs/care-write-specs";
import { LIGHT_WRITES } from "./specs/light-write-specs";
import {
  CREATE_WRITE,
  REPOT_WRITE,
  SPECIMEN_WRITES,
  WATERING_WRITE,
} from "./specs/specimen-write-specs";

export interface DraftNameSource
  extends
    Pick<CollectionReadSource, "specimens" | "speciesNames" | "locations" | "zones">,
    CareNameSource,
    AddedNameSource {
  /** The account's pots; the app wires them, because the module `ai` does not import the equipment (AB-7). */
  pots(userId: string): Promise<readonly { readonly id: string; readonly name: string }[]>;
}
type Drafts = readonly AiDraft[];

const checkId = idField("id");
/** The id as the operation reads it on adoption (`idField`: lowercase), so the inbox names the entry that is written. */
const storedId = (value: unknown) => {
  const id = checkId(value);
  return typeof id === "string" ? id : undefined;
};

/** The writes that change a plant the account has already; a new plant (`create_specimen`) has none yet. */
const PLANT_CHANGES: ReadonlySet<string> = new Set([
  ...SPECIMEN_WRITES.filter((write) => write !== CREATE_WRITE),
  ...CARE_WRITES,
]);

/** The writes that take a list of plants. */
const LIST_WRITES: ReadonlySet<string> = new Set([WATERING_WRITE, PLAN_WRITE, MOVE_WRITE]);

/** The id of the plant a draft of a change names: the one it changes, or the first one of its list. */
function plantIdOf(draft: AiDraft): unknown {
  const content = (draft.content ?? {}) as { specimenId?: unknown; specimenIds?: unknown };
  if (!LIST_WRITES.has(draft.type)) return content.specimenId;
  return Array.isArray(content.specimenIds) ? content.specimenIds[0] : undefined;
}

/**
 * The ids of the plants a draft lists: every watered, treated or moved one once, or the existing plants that get a marker together with a new
 * one (US-BES-03), in the order of the content. `undefined` = the draft lists none.
 */
function listedIdsOf(draft: AiDraft): readonly unknown[] | undefined {
  const content = (draft.content ?? {}) as { specimenIds?: unknown; markers?: unknown };
  if (LIST_WRITES.has(draft.type))
    return Array.isArray(content.specimenIds) ? [...new Set(content.specimenIds)] : undefined;
  if (draft.type !== CREATE_WRITE || !Array.isArray(content.markers)) return undefined;
  const ids = content.markers.map((m) => (m as { specimenId?: unknown } | null)?.specimenId);
  return ids.length > 0 ? ids : undefined;
}

const shownTreatment = ({ reason, agent, dueAt, doneAt }: TreatmentItem) => ({
  reason,
  agent,
  dueAt,
  doneAt,
});

/** The drafts with the current names of the plants they change; the plants are read only if a draft names one. */
async function withPlantNames(source: DraftNameSource, userId: string, drafts: Drafts) {
  if (!drafts.some((d) => PLANT_CHANGES.has(d.type) || listedIdsOf(d))) return drafts;
  // Only the names are read, so no date of the plants is derived from the time zone.
  const [plants, treatments] = await Promise.all([
    source.specimens(userId, "UTC"),
    draftedTreatments(source, userId, drafts, storedId),
  ]);
  const names = new Map<unknown, string>(plants.map((p) => [p.id, p.name]));
  const nameOf = (id: unknown) => names.get(storedId(id)) || null;
  return drafts.map((d) => {
    const listed = listedIdsOf(d);
    // A tick-off names its treatment, and the treatment names the plant.
    const ticked =
      d.type === COMPLETE_WRITE ? treatments.get(storedId(contentOf(d).id) ?? "") : null;
    return {
      ...d,
      ...(d.type === COMPLETE_WRITE ? { treatment: ticked ? shownTreatment(ticked) : null } : {}),
      ...(PLANT_CHANGES.has(d.type)
        ? { plantName: nameOf(ticked?.specimenId ?? plantIdOf(d)) }
        : {}),
      ...(listed ? { plantNames: listed.map(nameOf) } : {}),
    };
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

type PlaceList = "locations" | "zones" | "pots";
/** The list that names the entry a drafted change of a location or light zone changes (US-KI-15). */
const PLACE_CHANGES: Readonly<Record<string, PlaceList>> = {
  update_location: "locations",
  update_light_zone: "zones",
};

type SetId = "locationId" | "lightZoneId" | "targetZoneId" | "potId";
const contentOf = (draft: AiDraft) =>
  (draft.content ?? {}) as Readonly<Partial<Record<SetId | "id", unknown>>>;

/** What a draft sets by id, the list that names it and the writes that set it (issue 3407). */
const SET_NAMES: readonly {
  readonly name: "locationName" | "lightZoneName" | "potName";
  readonly id: SetId;
  readonly list: PlaceList;
  readonly writes: ReadonlySet<string>;
}[] = [
  { name: "locationName", id: "locationId", list: "locations", writes: new Set(SPECIMEN_WRITES) },
  {
    name: "lightZoneName",
    id: "lightZoneId",
    list: "zones",
    writes: new Set([...LIGHT_WRITES, ...SPECIMEN_WRITES]),
  },
  // The zone a wish is meant for (US-WUN-04).
  { name: "lightZoneName", id: "targetZoneId", list: "zones", writes: new Set(["wish"]) },
  { name: "potName", id: "potId", list: "pots", writes: new Set([REPOT_WRITE]) },
];
/** The names to read for a draft: without an id, or with `null` for "none", there is none. */
const setNamesOf = (draft: AiDraft) =>
  SET_NAMES.filter((n) => n.writes.has(draft.type) && (contentOf(draft)[n.id] ?? null) !== null);

/**
 * The drafts with the current name of a changed location or light zone and the names of the location, light zone and pot
 * a draft sets, so the keeper reads every value before adopting it (KI-R3); each list is read once and only if needed.
 */
async function withPlaceNames(source: DraftNameSource, userId: string, drafts: Drafts) {
  const lists = new Set(
    drafts.flatMap((d) => [PLACE_CHANGES[d.type] ?? [], setNamesOf(d).map((n) => n.list)].flat()),
  );
  const read = await Promise.all([...lists].map((list) => source[list](userId)));
  const names = new Map<unknown, string>(read.flat().map((p) => [p.id, p.name]));
  return drafts.map((d) => ({
    ...d,
    ...(PLACE_CHANGES[d.type] ? { placeName: names.get(storedId(contentOf(d).id)) ?? null } : {}),
    ...Object.fromEntries(
      setNamesOf(d).map((n) => [n.name, names.get(storedId(contentOf(d)[n.id])) ?? null]),
    ),
  }));
}

/**
 * The drafts with the names of what they change, set and add: plants, the species of a new plant, locations, light zones,
 * pots and the measurement of a photo assessment or a correction. Only what the account may see is read, so a foreign one stays unnamed (P-04), and only if such a draft is in the
 * list.
 */
export async function withDraftNames(source: DraftNameSource, userId: string, drafts: Drafts) {
  const plants = await withPlantNames(source, userId, drafts);
  const species = await withSpeciesNames(source, userId, plants);
  const placed = await withPlaceNames(source, userId, species);
  const moved = await withMoveTargets(source, userId, placed, storedId);
  const corrected = await withCorrected(source, userId, moved, storedId);
  const assessed = await withAssessed(source, userId, corrected, storedId);
  return withAddedLocation(source, userId, assessed);
}
