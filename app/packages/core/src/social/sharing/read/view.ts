import type {
  PrivacySwitch,
  SharedFacts,
  SharedSpecimen,
  SharingRow,
  SharingStore,
} from "../types";
import { sharingList } from "./list";

export interface FriendViewDependencies {
  readonly sharing: SharingStore;
  readonly privacy: PrivacySwitch;
  readonly facts: SharedFacts;
}

/**
 * The one projection of shared rows to what a friend sees (US-SOZ-04, P-05): the whitelisted facts of each shared specimen
 * and the photo flag of its row. The friend's view and the owner's preview both map their rows here, so the preview can
 * never show more than a friend gets. A specimen without facts (archived, deleted) is left out.
 */
async function sharedSpecimens(
  facts: SharedFacts,
  ownerId: string,
  rows: readonly SharingRow[],
): Promise<readonly SharedSpecimen[]> {
  const described = await facts.describe(
    ownerId,
    rows.map((r) => r.specimenId),
  );
  const photos = new Map(rows.map((r) => [r.specimenId, r.photos]));
  return described.map((f) => ({
    id: f.id,
    speciesLatin: f.speciesLatin,
    speciesGerman: f.speciesGerman,
    name: f.name,
    caughtAt: f.caughtAt,
    isCutting: f.isCutting,
    repottedAt: f.repottedAt ?? null,
    photoShared: photos.get(f.id) === true,
  }));
}

/**
 * What `ownerId` shows the caller (US-SOZ-04, FR-SOZ-01, P-05): the specimens the owner shared, with the whitelisted
 * facts only, and nothing at all when the two are no confirmed friends (the database decides, so ending a friendship
 * withdraws everything at once) or the owner switched "Everything private" on (suspends, never deletes). Archived
 * specimens are not shown (the facts leave them out). The photo flag follows `Share_Photos`. "Unknown" stays `null`
 * (P-08). A friend who shares nothing and one who is not a friend look the same: an empty list.
 */
export async function friendView(
  deps: FriendViewDependencies,
  viewerId: string,
  ownerId: string,
): Promise<{ specimens: readonly SharedSpecimen[] }> {
  const rows = await deps.sharing.sharedBy(viewerId, ownerId);
  if (rows.length === 0 || (await deps.privacy.everythingPrivate(ownerId)))
    return { specimens: [] };
  return { specimens: await sharedSpecimens(deps.facts, ownerId, rows) };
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
    specimens: await sharedSpecimens(deps.facts, ownerId, shared),
  };
}
