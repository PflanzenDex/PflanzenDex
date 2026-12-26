import { useEffect, useId, useMemo } from "react";
import { Link } from "react-router";
import type { Replenishment, ReplenishZone } from "@pflanzendex/core";
import { Button } from "@/shared/ui/button";
import { texts } from "@/shared/lib/text-rules/texts";
import { useAccountId, useFeature } from "@/shared/data";
import table from "../../../wishlist.de.json";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { rememberRestock } from "@/shared/platform/browser/restock-lines/remember-restock-lines";

const t = texts(table);

/** "Zone 4", "Zone 2 und 3", "Zone 2, 3 und 4": the zone numbers of one line, as the owner's wording has them (Q-110). */
export function zonesText(numbers: readonly number[]): string {
  const last = numbers[numbers.length - 1];
  const list =
    numbers.length > 1
      ? t("nachschub.and", { head: numbers.slice(0, -1).join(", "), last: String(last) })
      : String(last);
  return t("nachschub.zones", { list });
}

/** The zones with the same count of open wishes, thinnest group first: one line says them together. */
export function groupsOf(
  zones: readonly ReplenishZone[],
): { open: number; zones: ReplenishZone[] }[] {
  const groups: { open: number; zones: ReplenishZone[] }[] = [];
  for (const z of zones) {
    const group = groups.find((g) => g.open === z.open);
    if (group) group.zones.push(z);
    else groups.push({ open: z.open, zones: [z] });
  }
  return groups.sort((a, b) => a.open - b.open);
}

/** The zone a new wish starts with while the row stands: the first one of its first line, the thinnest (Q-110). */
export const restockZoneOf = (zones: readonly ReplenishZone[]): string | null =>
  groupsOf(zones)[0]?.zones[0]?.zoneId ?? null;

function lineOf(open: number, zones: readonly ReplenishZone[]): string {
  const where = zonesText(zones.map((z) => z.zoneNumber));
  if (open === 0) return t("nachschub.none", { zones: where });
  if (open === 1) return t("nachschub.one", { zones: where });
  return t("nachschub.other", { zones: where, count: String(open) });
}

/** The lines of the card, one per count, kept on this device for the next loading picture (issue 3139). */
function useKeptLines(zones: readonly ReplenishZone[]) {
  const account = useAccountId();
  const lines = useMemo(
    () => groupsOf(zones).map((g) => ({ ...g, text: lineOf(g.open, g.zones) })),
    [zones],
  );
  // Only when the lines change, also to an empty list: a render during a sign-out writes nothing back (P-04, P-05).
  useEffect(
    () =>
      rememberRestock(
        account,
        lines.map((line) => line.text),
      ),
    [account, lines],
  );
  return lines;
}

/**
 * The restock row above the wishes (F-0162, Q-110): what the hints about zones below the buffer said, as one short card.
 * One line per count ("Für Zone 4 ist nur 1 Wunsch da.") and "Entdecken" for the first warned zone that has an undecided
 * catalog species (`discoverZone`, US-ENT-07), which is not always the emptiest zone. "Entdecken" goes while the function
 * "discover" is switched off (US-ONB-09, P-12). A wish is added with the "+" of the top bar and never with a button here
 * (SG-LIST-02, finding J0-37); while the row stands, that form starts with the zone of its first line (`restockZoneOf`).
 * Without a shortage the row does not exist (P-09). It keeps its lines on the device for this account, so its loading picture
 * has as many lines the next time (issue 3139).
 */
export function Nachschub({ replenishment }: { replenishment: Replenishment }) {
  const heading = useId();
  const discover = useFeature("discover");
  const discoverZone = discover ? replenishment.discoverZone : null;
  const lines = useKeptLines(replenishment.zones);
  if (lines.length === 0) return null;
  return (
    <section
      aria-labelledby={heading}
      className="rounded-card bg-card p-3 text-card-foreground forced-colors:border forced-colors:border-[CanvasText]"
    >
      <Stack dense>
        <h2 id={heading} className="m-0 text-base font-semibold">
          {t("nachschub.label")}
        </h2>
        {lines.map((line) => (
          <p key={line.open} className="m-0">
            {line.text}
          </p>
        ))}
        {discoverZone !== null ? (
          <Button asChild variant="tinted" size="touch" className="w-full sm:w-auto sm:self-start">
            <Link
              to={`/discover?view=suggestions&zone=${discoverZone}`}
              aria-label={t("nachschub.discoverLabel", { zones: zonesText([discoverZone]) })}
            >
              {t("nachschub.discover")}
            </Link>
          </Button>
        ) : null}
      </Stack>
    </section>
  );
}
