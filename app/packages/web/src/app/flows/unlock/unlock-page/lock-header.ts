import { useLocation, useNavigate } from "react-router";
import { texts } from "@/shared/lib/text-rules/texts";
import { lockOrigin } from "@/shared/patterns/navigation/lock-origin";
import { destinationHeading } from "@/shared/patterns/navigation/nav-item";
import { PATHS } from "@/shared/patterns/navigation/navigation/navigation";
import type { PageHeaderProps } from "@/shared/patterns/navigation/page-header/page-header";
import { functionName } from "../model/unlock-texts";
import table from "./unlock-page.de.json";

const ui = texts(table);

/** The functions whose page is titled otherwise than the function is named. */
const PAGE_TITLES = new Map([["pot_labels", ui("labelsTitle")]]);

const DESTINATIONS = ["today", "collection", "discover", "friends", "account"] as const;

/** The destination a path lies in, with the words of the way back to it; null outside the five destinations. */
function destinationOf(path: string) {
  const view = DESTINATIONS.find((v) => path === PATHS[v] || path.startsWith(`${PATHS[v]}/`));
  return view ? { label: ui(`back.${view}`), to: PATHS[view] } : null;
}

type LockHeader = PageHeaderProps extends infer P
  ? P extends unknown
    ? Omit<P, "headingId" | "className">
    : never
  : never;

/**
 * The header of a lock view (SG-HEAD-03, SG-HEAD-04, SG-NAV-06): the title of the page it locks and the way back. A lock view
 * at `/unlock/<id>` is pushed in the stack of the page it was opened from; a direct link leads to "Heute" (owner answer
 * Q-161). The lock view of a destination is its start page and has no way back.
 */
export function useLockHeader(id: string, unknown: boolean): LockHeader {
  const { pathname, state } = useLocation();
  const navigate = useNavigate();
  const known = PAGE_TITLES.get(id) ?? functionName(id);
  const title = unknown ? ui("notFoundTitle") : known;
  if (pathname.startsWith("/unlock/")) {
    const origin = lockOrigin(state);
    const from = origin ? destinationOf(origin.split("?")[0] ?? origin) : null;
    if (origin && from) return { title, back: { label: from.label, to: origin } };
    const toToday = () => void navigate(PATHS.today, { replace: true });
    return { title, back: { label: ui("back.today"), onBack: toToday } };
  }
  if (destinationHeading(pathname) !== null) return { title, large: true };
  const parent = destinationOf(pathname);
  return parent ? { title, back: parent } : { title };
}
