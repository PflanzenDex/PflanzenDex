import { useState } from "react";
import { zoneLabel, type Candidate, type ZoneStock } from "@pflanzendex/core";
import { HAIRLINE } from "@/shared/lists/grouped-list/group-classes";
import { ROW } from "@/shared/lists/grouped-list/row-classes";
import { cn } from "@/shared/lib/utils";
import { texts } from "@/shared/lib/text-rules/texts";
import { Select } from "@/shared/ui/select";
import table from "../../wishlist.de.json";

const t = texts(table);

/** The value of the choice "unbekannt": the zone is cleared on purpose (P-03). */
const UNKNOWN = "";
/** The value that shows a zone outside 2 to 4; it is no choice, only the true state (P-10). */
const OUTSIDE = "outside";

const plants = (n: number) =>
  n === 1 ? t("wish.zonePlants.one") : t("wish.zonePlants.other", { n });

/** What the wish stores now: its zone 2 to 4, a zone that does not count, or none (P-08). */
const storedValue = (c: Candidate): string =>
  c.zone?.id ?? (c.priority.kind === "zone_outside" ? OUTSIDE : UNKNOWN);

/**
 * The row "Ziel-Lichtzone" of the wish page (US-WUN-01, US-QS-32): the name beside a native select (SG-CTRL-04; the OS picker,
 * ADR 0007) with "unbekannt" and the zones 2 to 4 with their stock, as the form of a wish names them. A pick goes to the
 * page at once (`onPick` resolves with whether the write worked); the select shows it until the reload brings the stored
 * zone, and a refusal puts the stored zone back (P-10, the text stands above the page). While another write runs the
 * select is inactive (`aria-disabled`), not disabled, so the keyboard focus stays on it.
 */
export function ZoneRow(props: {
  c: Candidate;
  zones: readonly ZoneStock[];
  busy: boolean;
  onPick: (c: Candidate, zoneId: string | null) => Promise<boolean>;
}) {
  const { c, zones, busy, onPick } = props;
  const stored = storedValue(c);
  // The pick counts only while the stored value is the one it was made against: the reload ends it.
  const [picked, setPicked] = useState<{ from: string; to: string } | null>(null);
  const shown = picked && picked.from === stored ? picked.to : stored;
  const pick = async (to: string) => {
    if (busy || to === shown) return;
    setPicked({ from: stored, to });
    if (!(await onPick(c, to === UNKNOWN ? null : to))) setPicked(null);
  };
  return (
    <li className={HAIRLINE}>
      <label className={cn(ROW, "flex-wrap justify-between gap-y-1")}>
        <span>{t("wish.zone")}</span>
        <Select
          className="w-auto max-w-full aria-disabled:opacity-50"
          value={shown}
          aria-disabled={busy || undefined}
          onChange={(e) => void pick(e.target.value)}
        >
          <option value={UNKNOWN}>{t("wish.zoneUnknown")}</option>
          {stored === OUTSIDE && (
            <option value={OUTSIDE} disabled>
              {t("wish.zoneOutside")}
            </option>
          )}
          {zones.map((z) => (
            <option key={z.zoneId} value={z.zoneId}>
              {zoneLabel(z.name)} — {plants(z.count)}
            </option>
          ))}
        </Select>
      </label>
    </li>
  );
}
