import { loadBanner } from "../../../api/feed-api";
import { loadFriends, loadSharingPreview, type FriendsData } from "../../../api/friends-api";
import { loadMatchingCount, loadOpenOffersCount } from "../../../api/offer-counts-api";
import type { Response } from "../../../../shared/data";

/** A count that is known, or "unknown" when its read failed (P-08, P-10): an unknown count is never shown as 0. */
export type Count = number | "unknown";

/** The counts of the rows; `undefined` means the row shows none: calm mode or a locked exchange (US-ACH-08, US-ONB-05). */
export interface FriendCounts {
  readonly news?: Count;
  readonly offers?: Count;
  readonly matching?: Count;
}

/** What the page asks for: calm mode shows no counts, a locked exchange has none (US-ACH-08, US-ONB-05). */
export interface CountScope {
  readonly news: boolean;
  readonly exchange: boolean;
}

export interface FriendsPageData extends FriendsData {
  readonly counts: FriendCounts;
  /** Whether the switch "Alles privat" is on; `undefined` when it could not be read: the row then names no state (P-08). */
  readonly everythingPrivate: boolean | undefined;
}

const known = (r: Response<number>): Count => (r.ok ? r.value : "unknown");

/** The three counts of the page, read together with the data: one failing read is "unknown", the others still show. */
async function loadCounts(api: string, token: string, scope: CountScope): Promise<FriendCounts> {
  const [news, offers, matching] = await Promise.all([
    scope.news ? loadBanner(api, token) : undefined,
    scope.exchange ? loadOpenOffersCount(api, token) : undefined,
    scope.exchange ? loadMatchingCount(api, token) : undefined,
  ]);
  const counts: { -readonly [K in keyof FriendCounts]: FriendCounts[K] } = {};
  if (news) counts.news = news.ok ? (news.value.firstVisit ? 0 : news.value.count) : "unknown";
  if (offers) counts.offers = known(offers);
  if (matching) counts.matching = known(matching);
  return counts;
}

/**
 * The data of the page "Freunde" in one read (US-QS-32, F-0247): the friends, the requests, the sharing, whether "Alles privat" is on and
 * the counts of the news and the exchange, so the page arrives in one piece and no row moves when a count comes in (SG-FEED-05). The first
 * refusal of the friends' own reads wins; a count that fails is "unknown" and shows so.
 */
export async function loadFriendsPage(
  api: string,
  token: string,
  scope: CountScope,
): Promise<Response<FriendsPageData>> {
  const [data, counts, preview] = await Promise.all([
    loadFriends(api, token),
    loadCounts(api, token, scope),
    loadSharingPreview(api, token),
  ]);
  const everythingPrivate = preview.ok ? preview.value.everythingPrivate : undefined;
  return data.ok ? { ok: true, value: { ...data.value, counts, everythingPrivate } } : data;
}
