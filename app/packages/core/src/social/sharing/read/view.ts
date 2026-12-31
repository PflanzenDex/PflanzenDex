import { photoVersion } from "../../../care";
import type {
  PrivacySwitch,
  SharedFacts,
  SharedPhotos,
  SharedSpecimen,
  SharedVariegation,
  SharedVariegationEvent,
  SharingRow,
  SharingStore,
} from "../types";
import { sharingList } from "./list";

export interface FriendViewDependencies {
  readonly sharing: SharingStore;
  readonly privacy: PrivacySwitch;
  readonly facts: SharedFacts;
  /**
   * The photos of the shared specimens (US-WAC-05). A view without it carries `photo: null` on every item: the feed, the
   * banner and the counts read `friendView` too and show no photo, so they do not pay for the extra read.
   */
  readonly photos?: SharedPhotos;
  /**
   * The variegation events of the shared specimens (US-VAR-07). Only the shared list and the preview read them; a view
   * without this port carries none.
   */
  readonly variegation?: SharedVariegation;
}

/** Type and date of each event and nothing else, whatever the port answered (P-05); none = no key. */
function eventsFact(events: readonly SharedVariegationEvent[] | undefined) {
  return events?.length
    ? { variegationEvents: events.map(({ type, date }) => ({ type, date })) }
    : {};
}

/**
 * The one projection of shared rows to what a friend sees (US-SOZ-04, P-05): the whitelisted facts of each shared specimen,
 * the photo flag of its row, only with `Share_Photos` the version of its photo, and the type and date of its variegation
 * events (US-VAR-07), these only while its entry is a cultivar. The friend's view and the owner's preview both map their
 * rows here, so the preview can never show more than a friend gets. A specimen without facts (archived, deleted) is left
 * out. The photos are asked in one read for the specimens whose row shares them; a private photo is never read.
 */
async function sharedSpecimens(
  deps: Pick<FriendViewDependencies, "facts" | "photos" | "variegation">,
  ownerId: string,
  rows: readonly SharingRow[],
): Promise<readonly SharedSpecimen[]> {
  const described = await deps.facts.describe(
    ownerId,
    rows.map((r) => r.specimenId),
  );
  const cultivars = described.filter((f) => f.variegated).map((f) => f.id);
  const events =
    deps.variegation && cultivars.length > 0
      ? await deps.variegation.of(ownerId, cultivars)
      : undefined;
  const photos = new Map(rows.map((r) => [r.specimenId, r.photos]));
  const sharedPhotoIds = described.filter((f) => photos.get(f.id) === true).map((f) => f.id);
  const names =
    deps.photos && sharedPhotoIds.length > 0
      ? await deps.photos.of(ownerId, sharedPhotoIds)
      : new Map<string, string>();
  return described.map((f) => {
    const photoShared = photos.get(f.id) === true;
    const name = photoShared ? names.get(f.id) : undefined;
    return {
      id: f.id,
      speciesLatin: f.speciesLatin,
      speciesGerman: f.speciesGerman,
      name: f.name,
      caughtAt: f.caughtAt,
      isCutting: f.isCutting,
      repottedAt: f.repottedAt ?? null,
      ...(f.speciesId === undefined ? {} : { speciesId: f.speciesId }),
      photoShared,
      photo: name === undefined ? null : photoVersion(name),
      ...eventsFact(f.variegated ? events?.get(f.id) : undefined),
    };
  });
}

/**
 * The rows a friend may read: what `ownerId` shares with the viewer, and nothing when the owner switched "Everything private"
 * on. The database proves the confirmed friendship, so a stranger and an ended friendship get no row (P-05).
 */
export async function visibleShares(
  deps: Pick<FriendViewDependencies, "sharing" | "privacy">,
  viewerId: string,
  ownerId: string,
): Promise<readonly SharingRow[]> {
  const rows = await deps.sharing.sharedBy(viewerId, ownerId);
  if (rows.length === 0 || (await deps.privacy.everythingPrivate(ownerId))) return [];
  return rows;
}

/**
 * What `ownerId` shows the caller (US-SOZ-04, FR-SOZ-01, P-05): the specimens the owner shared, with the whitelisted
 * facts only, and nothing at all when the two are no confirmed friends (the database decides, so ending a friendship
 * withdraws everything at once) or the owner switched "Everything private" on (suspends, never deletes). Archived
 * specimens are not shown (the facts leave them out). The photo flag and the photo follow `Share_Photos`. "Unknown" stays `null`
 * (P-08). A friend who shares nothing and one who is not a friend look the same: an empty list.
 */
export async function friendView(
  deps: FriendViewDependencies,
  viewerId: string,
  ownerId: string,
): Promise<{ specimens: readonly SharedSpecimen[] }> {
  const rows = await visibleShares(deps, viewerId, ownerId);
  if (rows.length === 0) return { specimens: [] };
  return { specimens: await sharedSpecimens(deps, ownerId, rows) };
}

/**
 * What the keeper's friends see of them (US-SOZ-04 PV-1 to PV-10, P-05): the keeper's own shares mapped by the same
 * projection as `friendView`, so there is no second one. It asks for no friendship and reads the account of `ownerId`
 * only. While "Everything private" is on, `everythingPrivate` is `true` and the list is empty, a state of its own that
 * differs from "nothing shared" (the shares stay, they are suspended). Archived specimens are left out by the facts.
 */
export async function sharingPreview(
  deps: FriendViewDependencies,
  ownerId: string,
): Promise<{ everythingPrivate: boolean; specimens: readonly SharedSpecimen[] }> {
  if (await deps.privacy.everythingPrivate(ownerId))
    return { everythingPrivate: true, specimens: [] };
  const { shared } = await sharingList(deps, ownerId);
  if (shared.length === 0) return { everythingPrivate: false, specimens: [] };
  return {
    everythingPrivate: false,
    specimens: await sharedSpecimens(deps, ownerId, shared),
  };
}
