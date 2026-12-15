import { useEffect, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router";
import { dropPageParts, PAGE_PARAM } from "@/shared/patterns/responsive/entry-list/paging/address";
import type { ReviewNotice } from "../review-case/use-case-actions";

export type Show = "open" | "decided";
const SHOW_PARAM = "show";

/**
 * The "Offen" or "Entschieden" choice, in the address (`?show=decided`); a changed choice starts at the first entry
 * (US-QS-15). The address of the earlier "Freigegeben" choice (`?show=approved`) leads to "Entschieden", which holds
 * every approved case now.
 */
export function useShow(): [Show, (show: Show) => void] {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const named = params.get(SHOW_PARAM);
  const show: Show = named === "decided" || named === "approved" ? "decided" : "open";
  const choose = (next: Show) => {
    const address = new URLSearchParams(params);
    if (next === "open") address.delete(SHOW_PARAM);
    else address.set(SHOW_PARAM, next);
    dropPageParts(address, PAGE_PARAM);
    address.delete("sheet");
    setParams(address, { replace: true, state: { ...location.state, keepFocus: true } });
  };
  return [show, choose];
}

const noticeOf = (state: unknown): string | null => {
  const notice = (state as Partial<ReviewNotice> | null)?.notice;
  return typeof notice === "string" && notice !== "" ? notice : null;
};

/**
 * The words of what a case page just did (a decision, a merge with what it moved, a take-back): it leaves them in the
 * state of the address it leads back to. The list reads them once, keeps them while it is open and drops them from the
 * history entry, so a reload does not show them again (P-10).
 */
export function useNotice(): string | null {
  const location = useLocation();
  const navigate = useNavigate();
  const incoming = noticeOf(location.state);
  const [notice, setNotice] = useState<string | null>(incoming);
  useEffect(() => {
    if (incoming === null) return;
    setNotice(incoming);
    const rest = Object.fromEntries(
      Object.entries(location.state as Record<string, unknown>).filter(([key]) => key !== "notice"),
    );
    void navigate(
      { pathname: location.pathname, search: location.search },
      { replace: true, state: rest },
    );
  }, [incoming, location.state, location.pathname, location.search, navigate]);
  return notice;
}
