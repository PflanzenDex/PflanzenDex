// What a draft is about or adds beyond its own values, for the inbox (US-KI-09, KI-R3, issue 3410): the plant and the
// measurement a photo assessment judges, and the location a new plant gets when the draft names none.
import { isId } from "../../kernel";
import type { AiDraft } from "../drafts";
import { TASK_PHOTO_ASSESSMENT } from "../tasks/model";
import { CREATE_WRITE } from "./specs/specimen-write-specs";

/** The status `specimen.create` gives a plant when the draft names none. */
const NEW_STATUS = "plant";

type Drafts = readonly AiDraft[];
type StoredId = (value: unknown) => string | undefined;
type Named = readonly { readonly id: string; readonly name: string }[];

/** A drafted new plant without a location, with what decides the location it gets. */
export interface NewPlant {
  readonly speciesId: string;
  readonly status: string;
  readonly timeZone: string;
}

export interface AddedNameSource {
  /** The account's measurements among the ids; a foreign or unknown one is missing (P-04). */
  measurementsById(
    userId: string,
    ids: readonly string[],
  ): Promise<
    readonly {
      readonly id: string;
      readonly specimenId: string;
      readonly date: string;
      readonly value: number;
    }[]
  >;
  /** The id of the location `specimen.create` gives the plant today; `null` = unknown (US-BES-02, P-08). */
  newPlantLocation(userId: string, plant: NewPlant): Promise<string | null>;
}

const contentOf = (draft: AiDraft) => (draft.content ?? {}) as Readonly<Record<string, unknown>>;

/** The photo assessments with their plant and measurement: all measurements in one read (NFR-12), none without one. */
export async function withAssessed(
  source: AddedNameSource & { specimens(userId: string, timeZone: string): Promise<Named> },
  userId: string,
  drafts: Drafts,
  storedId: StoredId,
): Promise<Drafts> {
  const idOf = (d: AiDraft) => storedId(contentOf(d)["measurementId"]);
  const assessments = drafts.filter((d) => d.type === TASK_PHOTO_ASSESSMENT);
  if (assessments.length === 0) return drafts;
  const ids = [...new Set(assessments.flatMap((d) => idOf(d) ?? []))];
  const rows = ids.length > 0 ? await source.measurementsById(userId, ids) : [];
  // Only the names are read, so no date of the plants is derived from the time zone.
  const plants = rows.length > 0 ? await source.specimens(userId, "UTC") : [];
  const names = new Map(plants.map((p) => [p.id, p.name] as const));
  return drafts.map((d) => {
    if (d.type !== TASK_PHOTO_ASSESSMENT) return d;
    const m = rows.find((row) => row.id === idOf(d));
    return {
      ...d,
      plantName: names.get(m?.specimenId ?? "") || null,
      measurement: m ? { date: m.date, value: m.value } : null,
    };
  });
}

/** The plant of an open draft that names no location; a decided one stands where it stands, the draft does not say. */
function newPlantOf(d: AiDraft): NewPlant | undefined {
  const { speciesId, status, timeZone, locationId } = contentOf(d);
  if (d.type !== CREATE_WRITE || d.status !== "open" || (locationId ?? null) !== null)
    return undefined;
  if (!isId(speciesId) || typeof timeZone !== "string") return undefined;
  return { speciesId, timeZone, status: typeof status === "string" ? status : NEW_STATUS };
}

/** The open new plants without a location with the name of the one adopting gives them today (US-BES-02). */
export async function withAddedLocation(
  source: AddedNameSource & { locations(userId: string): Promise<Named> },
  userId: string,
  drafts: Drafts,
): Promise<Drafts> {
  const ids = await Promise.all(
    drafts.map(async (d) => {
      const plant = newPlantOf(d);
      return plant && source.newPlantLocation(userId, plant);
    }),
  );
  const places = ids.some((id) => typeof id === "string") ? await source.locations(userId) : [];
  const names = new Map(places.map((l) => [l.id, l.name] as const));
  return drafts.map((d, i) =>
    ids[i] === undefined ? d : { ...d, addedLocationName: names.get(ids[i] ?? "") ?? null },
  );
}
