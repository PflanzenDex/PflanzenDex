import type {
  CreatedFriendCode,
  Friend,
  FriendCard,
  FriendRequest,
  OpenRequests,
  SharedDevice,
  SharedSpecimen,
  SharingRow,
  SpecimenRow,
} from "@pflanzendex/core";
import { call, createWrite, type Response, type WriteOptions } from "../../shared/data";

type FetchFn = typeof fetch;

/** What the page shows: the open requests of both directions and the confirmed friends, loaded together (P-10). */
export interface FriendsData {
  readonly requests: OpenRequests;
  readonly friends: readonly Friend[];
  /** The keeper's own specimens and what is shared of them (US-SOZ-04). */
  readonly specimens: readonly Pick<SpecimenRow, "id" | "speciesId" | "name" | "status">[];
  readonly shared: readonly SharingRow[];
}

/** Loads requests, friends, own specimens and sharing in parallel; the first refusal wins, nothing is shown half. */
export async function loadFriends(
  api: string,
  token: string,
  fetchFn: FetchFn = fetch,
): Promise<Response<FriendsData>> {
  const [requests, friends, specimens, sharing] = await Promise.all([
    call<OpenRequests>(fetchFn, `${api}/friends/requests`, token),
    call<{ friends: readonly Friend[] }>(fetchFn, `${api}/friends`, token),
    call<{ specimens: FriendsData["specimens"] }>(fetchFn, `${api}/specimens`, token),
    call<{ shared: readonly SharingRow[] }>(fetchFn, `${api}/sharing`, token),
  ]);
  if (!requests.ok) return requests;
  if (!friends.ok) return friends;
  if (!specimens.ok) return specimens;
  if (!sharing.ok) return sharing;
  return {
    ok: true,
    value: {
      requests: requests.value,
      friends: friends.value.friends,
      specimens: specimens.value.specimens,
      shared: sharing.value.shared,
    },
  };
}

/**
 * A new friend code (US-SOZ-01); the answer carries it exactly once. A buffered write would lose that answer, so the creation
 * is never kept on the device: without a connection it is refused at once (US-QS-30).
 */
export async function createFriendCode(
  api: string,
  token: string,
  options: WriteOptions,
): Promise<Response<CreatedFriendCode>> {
  const write = createWrite(api, token, { ...options, buffer: undefined });
  const r = await write("POST", "/friends/invitations", {});
  return r.ok ? { ok: true, value: r.value as CreatedFriendCode } : r;
}

/** Redeems a friend code of someone else and sends the request (US-SOZ-01). */
export async function sendFriendRequest(
  api: string,
  token: string,
  code: string,
  options: WriteOptions,
): Promise<Response<FriendRequest>> {
  const r = await createWrite(api, token, options)("POST", "/friends/requests", { code });
  return r.ok ? { ok: true, value: r.value as FriendRequest } : r;
}

/** Accepts or declines a request someone sent to me (US-SOZ-02). */
export async function answerFriendRequest(
  api: string,
  token: string,
  target: { requestId: string; decision: "accept" | "decline" },
  options: WriteOptions,
): Promise<Response<{ status: "confirmed" | "declined" }>> {
  const r = await createWrite(api, token, options)(
    "POST",
    `/friends/requests/${encodeURIComponent(target.requestId)}/answer`,
    { decision: target.decision },
  );
  return r.ok ? { ok: true, value: r.value as { status: "confirmed" | "declined" } } : r;
}

/** Takes back a request I sent while it is open, on both sides (US-SOZ-02 SR-1); the receiver sees nothing of it. */
export async function withdrawFriendRequest(
  api: string,
  token: string,
  requestId: string,
  options: WriteOptions,
): Promise<Response<{ status: "withdrawn" }>> {
  const r = await createWrite(api, token, options)(
    "POST",
    `/friends/requests/${encodeURIComponent(requestId)}/withdraw`,
    {},
  );
  return r.ok ? { ok: true, value: r.value as { status: "withdrawn" } } : r;
}

/** Ends a friendship on both sides at once (US-SOZ-03). */
export async function endFriendship(
  api: string,
  token: string,
  friendId: string,
  options: WriteOptions,
): Promise<Response<{ status: "ended" }>> {
  const r = await createWrite(api, token, options)(
    "POST",
    `/friends/${encodeURIComponent(friendId)}/end`,
    {},
  );
  return r.ok ? { ok: true, value: r.value as { status: "ended" } } : r;
}

// The sharing writes live in `sharing-api.ts`; the re-export keeps the import path of the page (US-SOZ-04, US-SOZ-14).
export { setSpecimenPhotos, setSpecimenSharing, setSpeciesSharing } from "./sharing-api";

/**
 * What a friend sees of a shared specimen; the repot day reaches friends as a feed event, not here (US-SOZ-04 PV-2), and the
 * id of the species belongs to the card of the collection only (US-SOZ-07).
 */
export type PreviewSpecimen = Omit<SharedSpecimen, "repottedAt" | "speciesId">;

/** "So sehen Freunde dich" (US-SOZ-04 PV-1 to PV-10): what friends see of the keeper; `everythingPrivate` suspends all of it. */
export interface SharingPreview {
  readonly everythingPrivate: boolean;
  readonly specimens: readonly PreviewSpecimen[];
}

/** The preview of the caller's own account; it takes no account id (PV-10). */
export function loadSharingPreview(
  api: string,
  token: string,
  fetchFn: FetchFn = fetch,
): Promise<Response<SharingPreview>> {
  return call(fetchFn, `${api}/sharing/preview`, token);
}

/**
 * The shared plants of one friend with their facts (US-SOZ-04), the one projection the preview shows too. The collection page
 * reads it for the variegation history of the shared plants (US-VAR-07).
 */
export function loadFriendShared(
  api: string,
  token: string,
  friendId: string,
  fetchFn: FetchFn = fetch,
): Promise<Response<{ specimens: readonly PreviewSpecimen[] }>> {
  return call(fetchFn, `${api}/friends/${encodeURIComponent(friendId)}/shared`, token);
}

/** The shared collection of one friend as cards, with "you have it" (US-SOZ-07); `friendId` is the friendship id. */
export function loadFriendCollection(
  api: string,
  token: string,
  friendId: string,
  fetchFn: FetchFn = fetch,
): Promise<Response<{ friend: { name: string | null }; cards: readonly FriendCard[] }>> {
  return call(fetchFn, `${api}/friends/${encodeURIComponent(friendId)}/collection`, token);
}

/** "Auf die Wunschliste" for a species a friend has and I lack (US-SOZ-07): records a wish by the Latin name; the wishlist checks duplicates. */
export async function addToWishlist(
  api: string,
  token: string,
  latinName: string,
  options: WriteOptions,
): Promise<Response<unknown>> {
  return createWrite(api, token, options)("POST", "/wishes", { name: latinName });
}

/** The devices of one friend (US-EQU-12); `friendId` is the friendship id. Only the whitelist, only what the friend shares. */
export function loadFriendEquipment(
  api: string,
  token: string,
  friendId: string,
  fetchFn: FetchFn = fetch,
): Promise<Response<{ friend: { name: string | null }; devices: readonly SharedDevice[] }>> {
  return call(fetchFn, `${api}/equipment/friends/${encodeURIComponent(friendId)}`, token);
}
