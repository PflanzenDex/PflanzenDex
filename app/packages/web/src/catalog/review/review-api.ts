import type {
  ApprovalUse,
  DecidedList,
  MergeOutcome,
  MergePreview,
  ReviewCase,
  ReviewList,
} from "@pflanzendex/core";
import {
  call,
  createWrite,
  type ApiError,
  type Response,
  type WriteOptions,
} from "../../shared/data";

type FetchFn = typeof fetch;

/** The review list for operators and reviewers (US-BES-10); a plant keeper gets `access.denied`. */
export function loadReviewList(
  api: string,
  token: string,
  fetchFn: FetchFn = fetch,
): Promise<Response<ReviewList>> {
  return call<ReviewList>(fetchFn, `${api}/review`, token);
}

export type Decision = { caseId: string } & (
  { status: "reviewed" } | { status: "rejected"; reason: string }
);

/** Approve or reject (with the reason the creator will see); the repeat-guard key is the caller's (`options.key`, US-QS-03). */
export async function decideProposal(
  api: string,
  token: string,
  { caseId, ...decision }: Decision,
  options: WriteOptions,
): Promise<Response<ReviewCase>> {
  const r = await createWrite(api, token, options)("POST", `/review/${caseId}/decide`, decision);
  return r.ok ? { ok: true, value: r.value as ReviewCase } : r;
}

/** Folds a proposal into an existing species; the answer says what was moved (P-10). */
export async function mergeProposal(
  api: string,
  token: string,
  { caseId, targetSpeciesId }: { caseId: string; targetSpeciesId: string },
  options: WriteOptions,
): Promise<Response<MergeOutcome>> {
  const r = await createWrite(api, token, options)("POST", `/review/${caseId}/merge`, {
    targetSpeciesId,
  });
  return r.ok ? { ok: true, value: r.value as MergeOutcome } : r;
}

/** The two cultivar entries a merge would join and how much moves (US-VAR-03); reviewers and operators only. */
export function loadMergePreview(
  api: string,
  token: string,
  { fromId, intoId }: EntryPair,
  fetchFn: FetchFn = fetch,
): Promise<Response<MergePreview>> {
  const query = new URLSearchParams({ fromId, intoId }).toString();
  return call<MergePreview>(fetchFn, `${api}/review/merge-preview?${query}`, token);
}

/** The two entries of a merge: `fromId` goes, `intoId` stays. */
export type EntryPair = { fromId: string; intoId: string };

/** Merges the entry `fromId` into `intoId` for good (US-VAR-03): `confirm` says the reviewer saw both and what moves. */
export async function mergeEntries(
  api: string,
  token: string,
  pair: EntryPair,
  options: WriteOptions,
): Promise<Response<unknown>> {
  return createWrite(api, token, options)("POST", "/review/merge-entries", {
    ...pair,
    confirm: true,
  });
}

/** The decided cases for "Entschieden", newest decision first (US-BES-10, Q-160); reviewers and operators only. */
export function loadDecided(
  api: string,
  token: string,
  fetchFn: FetchFn = fetch,
): Promise<Response<DecidedList>> {
  return call<DecidedList>(fetchFn, `${api}/review/decided`, token);
}

/**
 * Takes an approval back with a reason (US-BES-10, Q-165); operators only. The refusals are the codes of the operation:
 * `review.approval_in_use` (with the counts of the other keepers' references), `review.take_back_unavailable` (503, the
 * host cannot count them), `review.reason_missing` and `review.status_invalid`.
 */
export async function takeBackApproval(
  api: string,
  token: string,
  { caseId, reason }: { caseId: string; reason: string },
  options: WriteOptions,
): Promise<Response<ReviewCase>> {
  const r = await createWrite(api, token, options)("POST", `/review/${caseId}/take-back`, {
    reason,
  });
  return r.ok ? { ok: true, value: r.value as ReviewCase } : r;
}

const count = (value: unknown): number =>
  typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;

/**
 * The references of other keepers that refused a take-back (`review.approval_in_use`, US-BES-10, Q-165). The server sends the
 * counts as one object; the client type of `ApiError.data` is a list, so both shapes are read (a list of one counts too).
 * Null when the error carries no counts: the case then says only that others use the species.
 */
export function approvalUse(error: ApiError): ApprovalUse | null {
  const first = refusalFacts(error);
  if (first === null) return null;
  return { specimens: count(first.specimens), careProfiles: count(first.careProfiles) };
}

/** The number of approved cultivars a refused take-back names (US-VAR-03); null when the error carries none. */
export function linkedCultivars(error: ApiError): number | null {
  const first = refusalFacts(error);
  return first === null || typeof first.cultivars !== "number" ? null : first.cultivars;
}

function refusalFacts(error: ApiError): Record<string, unknown> | null {
  const data: unknown = error.data;
  const first: unknown = Array.isArray(data) ? data[0] : data;
  return typeof first !== "object" || first === null ? null : (first as Record<string, unknown>);
}
