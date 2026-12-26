import { placeholderPhoto } from "../../access/photo.ts";
import { daysAgo, TZ, type Ctx, type Id } from "./shared.ts";

// Placeholder photos of the demo plants (US-ACC-07, #2977): a generated picture on the latest measurement, so the photo views
// of the demo show something. Everything goes through the API (P-03, P-04), like the rest of the seed.

type Latest = { date: string; photo: string | null };

/** The value (cm, in 0.5 steps) of the one measurement a plant without any measurement gets: 8 to 20 cm, varied by seed. */
const firstValue = (seed: number): number => 8 + (seed % 9) * 1.5;

/**
 * Gives a plant a placeholder photo on its latest measurement (US-ACC-07, #2977). A plant without any measurement gets one
 * dated today first. The photo goes on the date of that latest measurement (the route needs a measurement on that day), and a
 * plant with a photo already is left alone, so a second run changes nothing. Returns true when a photo was uploaded now.
 */
export async function ensurePlaceholderPhoto(
  ctx: Ctx,
  specimenId: Id,
  seed: number,
): Promise<boolean> {
  const { api, sub } = ctx;
  const read = `/specimens/${specimenId}/measurements?timeZone=${TZ}`;
  let latest = (await api.ok(sub, "GET", read))["last"] as Latest | null;
  if (!latest) {
    await api.ok(sub, "POST", `/specimens/${specimenId}/measurements`, {
      timeZone: TZ,
      date: daysAgo(0),
      value: firstValue(seed),
    });
    latest = { date: daysAgo(0), photo: null };
  }
  if (latest.photo) return false;
  const reply = await api.photo(sub, specimenId, latest.date, await placeholderPhoto(seed));
  if (reply.status >= 300)
    throw new Error(`photo upload -> ${reply.status} ${JSON.stringify(reply.body)}`);
  return true;
}

/** The ids of a list in a GET answer, `key` being the list and `idKey` the field that holds the plant's id. */
const idsOf = (body: Record<string, unknown>, key: string, idKey = "id"): Id[] =>
  ((body[key] as Record<string, unknown>[] | undefined) ?? []).map((row) => row[idKey] as Id);

/**
 * Turns the photo choice of a plant Clara shares on (US-SOZ-14): a new share starts with the photo off, so friends would see
 * no photo. The route is idempotent: the same choice again changes nothing.
 */
async function showPhotos(ctx: Ctx, specimenId: Id): Promise<void> {
  await ctx.api.ok(ctx.sub, "PUT", `/sharing/specimens/${specimenId}/photos`, { photos: true });
}

/**
 * The plants friends see and Anna's plants get a placeholder photo (US-ACC-07, #2977): every active plant of Anna and every
 * active plant Clara shares with friends, the cutting she handed over to Anna included, with the photo choice on for Clara's
 * shares. The ids come from the API. Called last in the seed, so the swap history is in place. Returns the counts for the log.
 */
export async function seedPlantPhotos(
  anna: Ctx,
  clara: Ctx,
): Promise<{ anna: number; clara: number; uploaded: number }> {
  const annaPlants = idsOf(await anna.api.ok(anna.sub, "GET", "/specimens"), "specimens");
  const shared = idsOf(await clara.api.ok(clara.sub, "GET", "/sharing"), "shared", "specimenId");
  const active = new Set(idsOf(await clara.api.ok(clara.sub, "GET", "/specimens"), "specimens"));
  const claraPlants = shared.filter((id) => active.has(id));
  let uploaded = 0;
  let seed = 0;
  for (const id of annaPlants) if (await ensurePlaceholderPhoto(anna, id, seed++)) uploaded += 1;
  for (const id of claraPlants) {
    await showPhotos(clara, id);
    if (await ensurePlaceholderPhoto(clara, id, seed++)) uploaded += 1;
  }
  return { anna: annaPlants.length, clara: claraPlants.length, uploaded };
}
