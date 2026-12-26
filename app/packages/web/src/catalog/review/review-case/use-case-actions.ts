import { useCallback } from "react";
import { useNavigate } from "react-router";
import { texts } from "@/shared/lib/text-rules/texts";
import { PATHS } from "@/shared/patterns/navigation/navigation/navigation";
import { useSay } from "@/shared/platform/announcer/use-say";
import {
  entityKey,
  useInvalidate,
  useWriteAction,
  type ApiError,
  type KeyScope,
  type WriteSend,
} from "../../../shared/data";
import { decideProposal, mergeProposal, takeBackApproval } from "../review-api";
import { movedText } from "../review-text";
import table from "./review-case.de.json";

const t = texts(table);
export const REVIEW_KEY = ["catalog", "review"] as const;

/** The state a case leaves on the list: the words of what happened, read once by the list (P-10, `notice`). */
export interface ReviewNotice {
  readonly notice: string;
}

/** The decisions of one case page; each one write at a time (US-QS-03). */
export interface CaseActions {
  readonly running: boolean;
  readonly error: ApiError | null;
  approve(caseId: string): void;
  reject(caseId: string, reason: string): void;
  merge(caseId: string, targetSpeciesId: string): void;
  takeBack(caseId: string, reason: string): void;
}

/**
 * The four writes of the review case: approve, reject, merge and take back. A success leads back to the list with the
 * words of the result in its state, because the case has left the open list (P-09, P-10); a merge adds what it moved and
 * kept. A refusal stays on the page, at the controls, in `error` (SG-FEED-01).
 */
export function useCaseActions(api: string, token: () => Promise<string | undefined>): CaseActions {
  const navigate = useNavigate();
  const reload = useInvalidate(REVIEW_KEY);
  const action = useWriteAction(token, reload, useSay());
  const leave = useCallback(
    (notice: string) => {
      void navigate(PATHS.review, { replace: true, state: { notice } satisfies ReviewNotice });
    },
    [navigate],
  );
  /** Runs a write; the page leaves for the list when it was accepted, with the text `done` makes of the answer. */
  const run = (
    send: WriteSend,
    scope: KeyScope,
    say: string,
    done: (value: unknown) => string = () => say,
  ) =>
    void action.run(
      async (tok, options) => {
        const r = await send(tok, options);
        if (r.ok) leave(done(r.value));
        return r;
      },
      say,
      scope,
    );
  return {
    running: action.running,
    error: action.error,
    approve: (caseId) =>
      run(
        (tok, options) => decideProposal(api, tok, { caseId, status: "reviewed" }, options),
        entityKey("case", caseId, "reviewed"),
        t("done.approved"),
      ),
    // Set-state with a typed reason (free text): the operation only, the reason is the body (US-QS-03).
    reject: (caseId, reason) =>
      run(
        (tok, options) => decideProposal(api, tok, { caseId, status: "rejected", reason }, options),
        entityKey("case", caseId, "rejected"),
        t("done.rejected"),
      ),
    merge: (caseId, targetSpeciesId) =>
      run(
        (tok, options) => mergeProposal(api, tok, { caseId, targetSpeciesId }, options),
        entityKey("case", caseId, `merge:${targetSpeciesId}`),
        t("done.merged"),
        (value) => `${t("done.merged")} ${movedText(value as Parameters<typeof movedText>[0])}`,
      ),
    takeBack: (caseId, reason) =>
      run(
        (tok, options) => takeBackApproval(api, tok, { caseId, reason }, options),
        entityKey("case", caseId, "take-back"),
        t("done.takenBack"),
      ),
  };
}
