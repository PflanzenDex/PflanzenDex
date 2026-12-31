import {
  SPECIMEN_STATUS_ARCHIVED,
  SPECIMEN_STATUS_CUTTING,
  appError,
  friendAccount,
  isApprovedSpecies,
  sharedSpecimenName,
  speciesDisplayName,
  type OwnSpeciesNames,
  type PrivacySwitch,
  type SharedFacts,
  type SharedPhotos,
  type SharedSpeciesPictures,
  type SharedVariegation,
  type SpecimenLookup,
} from "@pflanzendex/core";
import {
  MeasurementsPostgres,
  ProfilePostgres,
  SpeciesPostgres,
  SpecimenPostgres,
  TaxonomyPostgres,
  VariegationPostgres,
  type FriendsPostgres,
  type SpecimenRow,
} from "@pflanzendex/db";
import type { Context } from "hono";
import type { Pool } from "pg";
import { errorBody, statusFor, type AuthEnv } from "../../kernel";

/** The catalog pictures by Latin name in one read; a name without a picture is missing from the answer (P-08). */
function catalogPictures(pool: Pool): SharedSpeciesPictures {
  const taxonomy = new TaxonomyPostgres(pool);
  return {
    async of(latinNames) {
      const found = await taxonomy.picturesOf(latinNames);
      return new Map(
        [...found].flatMap(([latin, p]) =>
          p.imageUrl === null ? [] : [[latin, p.imageUrl] as const],
        ),
      );
    },
  };
}

/** The type and date of the variegation events of shared specimens, never the note or the photo (US-VAR-07). */
function variegationEvents(pool: Pool): SharedVariegation {
  const events = new VariegationPostgres(pool);
  return { of: (ownerId, ids) => events.sharedOf(ownerId, ids) };
}

/** The catalog entries of the owner's specimens by id, read in ONE statement (NFR-12, #1238). */
async function entriesById(species: SpeciesPostgres, ownerId: string, ids: readonly string[]) {
  const found = await species.findMany(ownerId, ids);
  return new Map(found.flatMap((s) => (s ? [[s.id, s] as const] : [])));
}

/**
 * Wiring in the app root (ADR 0003): `social` defines the ports, `collection`, `catalog` and `account` answer them; the
 * modules do not know each other, only the app root does. The facts of a friend's specimen are read as the owner, but
 * only after `friend_shares()` proved the confirmed friendship and the sharing row, and only these fields leave
 * this function (US-SOZ-04: species, name, caught date, cutting yes/no; never location, markers, measurements,
 * treatments, prices, wishlist). A marker is part of the stored specimen name (DM-BES-03), so the name shown to a
 * friend is the species name alone when the specimen has a marker (assumption, decided by the PO). While the species is
 * a private proposal the name is the fixed text `UNKNOWN_SPECIES_NAME`, never the stored name (FR-BES-11, issue 2714); `sharedSpecimenName` is the one rule, shared with the exchange of offers.
 *
 * The photo of a shared specimen is the latest measurement photo, the one the keeper's own plant card shows (US-WAC-05;
 * assumption, to confirm). It is read as the owner too, and only for the specimens whose row shares photos: core asks for
 * no other (US-SOZ-04). Only the object name leaves this function, to core, which hands friends the version alone.
 *
 * The catalog picture of a species (US-SOZ-07, SG-PHOTO-03) is public data of the shared taxonomy, no user data: one read by
 * Latin name for all species of the collection; a name without a picture is missing from the answer.
 *
 * The variegation events of a shared specimen (US-VAR-07, US-SOZ-04, owner decision 2026-12-31) are read the same way, as the
 * owner and only for the specimens core asks for: the type and the date alone, never the leaf note or the event photo.
 */
export function sharingPorts(pool: Pool) {
  const specimens = new SpecimenPostgres(pool);
  const species = new SpeciesPostgres(pool);
  const profiles = new ProfilePostgres(pool);
  const measurements = new MeasurementsPostgres(pool);
  const lookup: SpecimenLookup = {
    find: async (userId, id) => specimens.find(userId, id),
    list: async (userId) => specimens.list(userId),
  };
  const privacy: PrivacySwitch = {
    everythingPrivate: async (userId) => (await profiles.find(userId))?.everythingPrivate ?? false,
  };
  const facts: SharedFacts = {
    async describe(ownerId, ids) {
      // Two statements for any number of shared specimens (NFR-12, #1238): the rows, then their species.
      const rows = await specimens.findMany(ownerId, ids);
      const live = rows.filter(
        (row): row is SpecimenRow => row !== null && row.status !== SPECIMEN_STATUS_ARCHIVED,
      );
      const entries = await entriesById(
        species,
        ownerId,
        live.map((row) => row.speciesId),
      );
      const out = [];
      for (const row of live) {
        // Only approved names are shared: a private proposal of the owner stays unknown to friends (P-05).
        const entry = entries.get(row.speciesId);
        const s = entry && isApprovedSpecies(entry) ? entry : null;
        out.push({
          id: row.id,
          // The id of an approved species only: the row of the friend's collection links to the keeper's own page of it.
          speciesId: s?.id ?? null,
          speciesLatin: s?.latinName ?? null,
          speciesGerman: s?.germanName ?? null,
          name: sharedSpecimenName(s ? speciesDisplayName(s) : null),
          caughtAt: row.caughtAt,
          isCutting: row.status === SPECIMEN_STATUS_CUTTING,
          repottedAt: row.repottedAt ?? null,
          // A cultivar proposal of the keeper counts too: its events share no name (US-VAR-07).
          ...(entry?.cultivar ? { variegated: true as const } : {}),
        });
      }
      return out;
    },
  };
  const photos: SharedPhotos = {
    async of(ownerId, ids) {
      const latest = await measurements.lastPhotoFor(ownerId, ids);
      return new Map([...latest].map(([id, m]) => [id, m.photo]));
    },
  };
  // The account's own collection (NFR-12, #1238): the species of its active specimens (collection port), their names
  // in one statement (catalog port), not one read per specimen or species.
  const mine: OwnSpeciesNames = {
    async latinNamesOf(userId) {
      const active = (await specimens.list(userId)).filter(
        (s) => s.status !== SPECIMEN_STATUS_ARCHIVED,
      );
      return species.latinNamesOf(userId, [...new Set(active.map((s) => s.speciesId))]);
    },
  };
  const variegation = variegationEvents(pool);
  return { lookup, privacy, facts, photos, pictures: catalogPictures(pool), mine, variegation };
}

/**
 * Runs `answer` for the account behind the friendship id `:id` (US-SOZ-04); an id that is none of my friends is 404
 * `friend.not_found` (P-04).
 */
export async function forFriend(
  c: Context<AuthEnv>,
  friends: FriendsPostgres,
  answer: (me: string, owner: string) => Promise<Response>,
): Promise<Response> {
  const me = c.get("account").id;
  const owner = await friendAccount({ friends }, me, c.req.param("id") ?? "");
  if (owner !== null) return answer(me, owner);
  const error = appError("friend.not_found");
  return c.json(errorBody(error), statusFor(error));
}
