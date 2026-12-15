import { useMemo } from "react";
import { INVITATION_PAGE, type InvitationRecord } from "@pflanzendex/core";
import { useRequestPages, type ApiError } from "../../../shared/data";
import { loadInvitationPage } from "../../api/access-api";
import { OPERATOR_KEY, type Token } from "../operator-page/operator-actions";

/** One page of the invitation list as the loader hands it on: `next` is the offset of the following page, `null` on the last. */
type InvitationsPage = {
  invitations: readonly InvitationRecord[];
  total: number;
  next: string | null;
};

/** The invitations the operator has loaded so far (US-ACC-05, issue 1613): every page the list asked for, in order. */
export type InvitationPages = {
  status: "pending" | "error" | "ready";
  error: ApiError | undefined;
  invitations: readonly InvitationRecord[];
  /** All invitations on the server; `undefined` until the first page is there (P-08). */
  total: number | undefined;
  loadingMore: boolean;
  loadMore: () => void;
  retry: () => void;
};

/**
 * The invitations page by page, 20 at a time (`INVITATION_PAGE`, issue 1613): there is no cap, the list asks for the next
 * page when its end comes near. The key starts with `OPERATOR_KEY`, so a write of the operator reloads the loaded pages
 * together with the overview.
 */
export function useInvitationPages(api: string, token: Token): InvitationPages {
  const request = useRequestPages<InvitationsPage>({
    queryKey: [...OPERATOR_KEY, "invitations"],
    token,
    load: async (t, after) => {
      const r = await loadInvitationPage(api, t, {
        offset: after === undefined ? 0 : Number(after),
        limit: INVITATION_PAGE.size,
      });
      if (!r.ok) return r;
      const { invitations, total, offset } = r.value;
      const end = offset + invitations.length;
      const more = invitations.length > 0 && end < total;
      return { ok: true, value: { invitations, total, next: more ? String(end) : null } };
    },
  });
  const { pages } = request;
  const invitations = useMemo(() => pages.flatMap((p) => p.invitations), [pages]);
  return {
    status: request.status,
    error: request.error,
    invitations,
    total: pages.at(-1)?.total,
    loadingMore: request.loadingMore,
    loadMore: request.loadMore,
    retry: request.retry,
  };
}
