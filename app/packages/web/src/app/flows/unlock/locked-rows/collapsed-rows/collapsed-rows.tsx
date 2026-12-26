import type { ReactNode } from "react";
import { useNavigate } from "react-router";
import { EmptySection } from "@/shared/patterns/elements/empty-state/empty-section/empty-section";
import { PATHS } from "@/shared/patterns/navigation/navigation/navigation";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../../flows.de.json";
import { isShownLocked } from "../../model/unlock-texts";
import { useUnlocks } from "../../model/unlocks/unlocks";
import { LockedRows } from "../locked-rows";

const t = texts(table);
/** The list of "Heute" that the tile opens: its page is `/today/locked`. */
const SECTION = "locked";

/**
 * The locked functions as a tile of "Heute" (US-QS-18, issue 1156): `tile` gets the count, the name and the page, the area
 * draws it like its other tiles. The name is the short "Noch gesperrt", so the tile keeps one line at 360 px (issue 1854); the
 * page is "Weitere Funktionen". Nothing while nothing is locked. It lives in the shell's chunk, not the area's (QG-U6).
 */
export function LockedTile(props: {
  tile: (count: number, label: string, section: typeof SECTION) => ReactNode;
}) {
  const n = useUnlocks().entries.filter(isShownLocked).length;
  return n === 0 ? null : <>{props.tile(n, t("locked.tile"), SECTION)}</>;
}

/**
 * The page behind the tile (`/today/locked`, US-ONB-05, US-QS-18, DS-58) with the rows of the locked functions. An address with
 * nothing locked (an old link, or the last function was opened meanwhile) shows the page with its empty line and the way back
 * to "Heute" (F-0103, SG-NAV-09): nothing is left out silently, and nothing is shown empty without a word. Nothing is said while
 * the lock states are loading or failing, because then nothing is known to be open.
 */
export function LockedPage() {
  const { status, entries } = useUnlocks();
  const navigate = useNavigate();
  if (entries.some(isShownLocked)) return <LockedRows />;
  if (status !== "ready") return null;
  return (
    <EmptySection
      text={t("locked.none")}
      action={{ label: t("locked.toToday"), onClick: () => void navigate(PATHS.today) }}
    />
  );
}
