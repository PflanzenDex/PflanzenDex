import type {
  CreatedInvitation,
  IntroductionFigures,
  InvitationListPage,
  InvitationState,
  OperatorCostFigure,
  OperatorOverview,
} from "@pflanzendex/core";
import {
  call,
  createWrite,
  currentTimeZone,
  type Response,
  type WriteOptions,
} from "../../shared/data";

type FetchFn = typeof fetch;

/** Counts and invitation states for the operator (US-ACC-05); a plant keeper gets `access.denied`. */
export const loadOverview = (
  api: string,
  token: string,
  fetchFn: FetchFn = fetch,
): Promise<Response<OperatorOverview>> =>
  call<OperatorOverview>(fetchFn, `${api}/operator/overview`, token);

/** The figures of the introduction against the targets for the operator (US-ONB-08); counts, never an account. */
export const loadIntroduction = (
  api: string,
  token: string,
  fetchFn: FetchFn = fetch,
): Promise<Response<IntroductionFigures>> =>
  call<IntroductionFigures>(fetchFn, `${api}/operator/introduction`, token);

/** One open deletion as the API sends it (US-ACC-04): UTC instants as ISO strings; no account. */
export interface DeletionEntry {
  readonly kind: "request" | "identity";
  /** The deletion log entry of an identity removal; `null` for a request. */
  readonly entryId: string | null;
  readonly requestedAt: string;
  readonly deadline: string;
  /** The sign-in subject of an identity removal; `null` for a request. */
  readonly subject: string | null;
  readonly completedAt: string | null;
}

/** The topic "Löschfristen" (US-ACC-04, issue 1673): near and passed deadlines, and the open identity removals. */
export interface DeletionsView {
  readonly warningDays: number;
  readonly near: readonly DeletionEntry[];
  readonly past: readonly DeletionEntry[];
  readonly identityRemovals: readonly DeletionEntry[];
}

/** The open deletions for the operator; a plant keeper gets `access.denied`. */
export const loadDeletions = (
  api: string,
  token: string,
  fetchFn: FetchFn = fetch,
): Promise<Response<DeletionsView>> =>
  call<DeletionsView>(fetchFn, `${api}/operator/deletions`, token);

/** Marks an identity removal done by hand (US-ACC-04); repeating it answers success with `already`. */
export async function markIdentityRemoved(
  api: string,
  token: string,
  entryId: string,
  options: WriteOptions,
): Promise<Response<{ entryId: string; outcome: "marked" | "already" }>> {
  const r = await createWrite(api, token, options)(
    "POST",
    `/operator/deletion-log/${entryId}/identity-removed`,
    {},
  );
  return r.ok
    ? { ok: true, value: r.value as { entryId: string; outcome: "marked" | "already" } }
    : r;
}

/** Registration with or without invitation code; the repeat-guard key is the caller's (`options.key`, US-QS-03). */
export async function setRegistrationMode(
  api: string,
  token: string,
  invitationOnly: boolean,
  options: WriteOptions,
): Promise<Response<{ invitationOnly: boolean }>> {
  const r = await createWrite(api, token, options)("PUT", "/operator/registration", {
    invitationOnly,
  });
  return r.ok ? { ok: true, value: r.value as { invitationOnly: boolean } } : r;
}

/** The real hosting cost of one month (US-ACC-05, NFR-16); replaces the figure entered before. */
export async function setOperatorCost(
  api: string,
  token: string,
  figure: OperatorCostFigure,
  options: WriteOptions,
): Promise<Response<OperatorCostFigure>> {
  const r = await createWrite(api, token, options)("PUT", "/operator/cost", figure);
  return r.ok ? { ok: true, value: r.value as OperatorCostFigure } : r;
}

/**
 * Takes the monthly figure away (US-ACC-05, issue 2066); the answer is the removed figure, so the screen can put it back
 * within the undo time with `setOperatorCost`.
 */
export async function clearOperatorCost(
  api: string,
  token: string,
  options: WriteOptions,
): Promise<Response<OperatorCostFigure>> {
  const r = await createWrite(api, token, options)("POST", "/operator/cost/clear", {});
  return r.ok ? { ok: true, value: r.value as OperatorCostFigure } : r;
}

/** The answer carries the code exactly once. */
export async function createInvitation(
  api: string,
  token: string,
  validForDays: number,
  options: WriteOptions,
): Promise<Response<CreatedInvitation>> {
  const r = await createWrite(api, token, options)("POST", "/operator/invitations", {
    validForDays,
  });
  return r.ok ? { ok: true, value: r.value as CreatedInvitation } : r;
}

/** One page of the invitations, newest first (US-ACC-05, issue 1613): `offset` counts the entries before it. */
export const loadInvitationPage = (
  api: string,
  token: string,
  page: { offset: number; limit: number },
  fetchFn: FetchFn = fetch,
): Promise<Response<InvitationListPage>> =>
  call<InvitationListPage>(
    fetchFn,
    `${api}/operator/invitations?offset=${page.offset}&limit=${page.limit}`,
    token,
  );

/** Withdraws an open invitation code (US-ACC-05, issue 2080); `restoreInvitation` takes it back within 8 seconds. */
export async function withdrawInvitation(
  api: string,
  token: string,
  id: string,
  options: WriteOptions,
): Promise<Response<InvitationState>> {
  const r = await createWrite(api, token, options)(
    "POST",
    `/operator/invitations/${encodeURIComponent(id)}/withdraw`,
    {},
  );
  return r.ok ? { ok: true, value: r.value as InvitationState } : r;
}

/** Takes a withdrawal back (US-ACC-05, issue 2080); after the undo time the server refuses (`invitation.undo_expired`). */
export async function restoreInvitation(
  api: string,
  token: string,
  id: string,
  options: WriteOptions,
): Promise<Response<InvitationState>> {
  const r = await createWrite(api, token, options)(
    "POST",
    `/operator/invitations/${encodeURIComponent(id)}/restore`,
    {},
  );
  return r.ok ? { ok: true, value: r.value as InvitationState } : r;
}

/** Registers the signed-in identity with an invitation code; there is no account yet, so no repeat-guard key. */
export const redeemInvitation = (
  api: string,
  token: string,
  code: string,
  fetchFn: FetchFn = fetch,
): Promise<Response<{ registered: boolean }>> =>
  call<{ registered: boolean }>(fetchFn, `${api}/registration/invitation`, token, {
    method: "POST",
    body: { code },
  });

/** A UTC instant of the API as date and time in the time zone of the profile (NFR-08). */
export const instantText = (iso: string): string =>
  new Intl.DateTimeFormat("de-DE", {
    timeZone: currentTimeZone(),
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
