import { SPECIMEN_STATUS_ARCHIVED, type SharingRow } from "@pflanzendex/core";
import type { useAnnounce } from "@/shared/platform/announcer/context";
import { texts } from "@/shared/lib/text-rules/texts";
import type { Response, WriteOptions } from "../../../../../shared/data";
import {
  setSpeciesSharing,
  setSpecimenSharing,
  type FriendsData,
} from "../../../../api/friends-api";
import table from "../../../../social.de.json";
import { partialText } from "./sharing-text";

const tx = texts(table);

type Token = () => Promise<string | undefined>;
type Announce = ReturnType<typeof useAnnounce>;
export type Species = readonly { speciesId: string; name: string }[];

/**
 * The key of one species write of a bulk action (US-QS-03): derived from the key of the action, so a repeat of the bulk after
 * a lost answer carries the same key per species (as the undo of a bulk move does, `restorePhaseLocations`).
 */
const speciesKey = (actionKey: string, speciesId: string): string => `${actionKey}:${speciesId}`;

/**
 * One bulk share over every species, online (US-SOZ-04): the species go one after the other, and the first refusal stops the
 * action and is reported with the count of the species that changed (P-10, US-QS-20). A species write has no buffer: a
 * connection lost in between is refused here, never queued under the bulk's own result.
 */
export async function shareAll(
  api: string,
  t: string,
  opts: WriteOptions,
  p: { species: Species; share: boolean; onPartial: (text: string) => void },
) {
  let last: Awaited<ReturnType<typeof setSpeciesSharing>> | undefined;
  let done = 0;
  for (const { speciesId } of p.species) {
    last = await setSpeciesSharing(
      api,
      t,
      { speciesId, share: p.share },
      { ...opts, key: speciesKey(opts.key, speciesId), buffer: undefined },
    );
    if (!last.ok) {
      p.onPartial(partialText(done, p.species.length));
      return last;
    }
    done += 1;
  }
  return last ?? { ok: true as const, value: { changed: 0 } };
}

/**
 * A bulk share while the device is offline (US-QS-03, US-QS-10): each species is its own buffered entry under its own key,
 * and each says its own result when it is delivered. Only the last entry reloads the page, so the bulk costs one reload. No
 * entry claims the bulk as a whole, so a refused species is never hidden behind a success (P-10).
 */
export function queueAll(p: {
  api: string;
  key: string;
  species: Species;
  share: boolean;
  announce: Announce;
  token: Token;
  after: () => void;
}) {
  const { api, key, species, share, announce, token, after } = p;
  return Promise.all(
    species.map(({ speciesId, name }, index) =>
      setSpeciesSharing(
        api,
        "",
        { speciesId, share },
        {
          key: speciesKey(key, speciesId),
          buffer: announce
            ? (request) =>
                announce.buffer({
                  token,
                  request,
                  success: tx(share ? "sharing.done.queuedShare" : "sharing.done.queuedWithdraw", {
                    name,
                  }),
                  after: index === species.length - 1 ? after : () => undefined,
                })
            : undefined,
        },
      ),
    ),
  );
}

/**
 * Takes a bulk withdrawal back (US-QS-32, Q-147): exactly the plants that were shared before are shared again, each with its
 * photo choice in the same write (US-SOZ-14 SP-2), one after the other; the first refusal stops it (P-10). Each write
 * carries a key of its own derived from the key of the action, so a repeat after a lost answer repeats nothing twice (US-QS-03).
 */
export async function restoreShares(
  api: string,
  t: string,
  opts: WriteOptions,
  before: readonly SharingRow[],
): Promise<Response<unknown>> {
  for (const row of before) {
    const r = await setSpecimenSharing(
      api,
      t,
      { specimenId: row.specimenId, share: true, photos: row.photos },
      { ...opts, key: `${opts.key}:${row.specimenId}`, buffer: undefined },
    );
    if (!r.ok) return r;
  }
  return { ok: true, value: null };
}

/** The species of the keeper's active plants, with the name of one of their plants (US-SOZ-04). */
export function activeSpecies(data: FriendsData) {
  const seen = new Map<string, string>();
  for (const s of data.specimens)
    if (s.status !== SPECIMEN_STATUS_ARCHIVED && !seen.has(s.speciesId))
      seen.set(s.speciesId, s.name);
  return [...seen].map(([speciesId, name]) => ({ speciesId, name }));
}
