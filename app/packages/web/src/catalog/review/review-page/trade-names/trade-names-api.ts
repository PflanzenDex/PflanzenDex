import type { CorrectionReviewList } from "@pflanzendex/core";
import { call, createWrite, type Response, type WriteOptions } from "../../../../shared/data";

type FetchFn = typeof fetch;

/** The open corrections for reviewers and operators (US-BES-16); the Prüfliste shows the trade names among them. */
export function loadOpenCorrections(
  api: string,
  token: string,
  fetchFn: FetchFn = fetch,
): Promise<Response<CorrectionReviewList>> {
  return call<CorrectionReviewList>(fetchFn, `${api}/catalog/corrections`, token);
}

/** Approve a proposal, or reject it with the reason its creator will see (US-VAR-01). */
export function decideCorrection(
  api: string,
  token: string,
  { id, reason }: { id: string; reason?: string },
  options: WriteOptions,
): Promise<Response<unknown>> {
  const write = createWrite(api, token, options);
  const path = `/catalog/corrections/${encodeURIComponent(id)}`;
  return reason === undefined
    ? write("POST", `${path}/accept`)
    : write("POST", `${path}/reject`, { reason });
}
