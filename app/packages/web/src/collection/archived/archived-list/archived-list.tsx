import type { ArchivedEntry } from "@pflanzendex/core";
import { NetworkSlot } from "@/shared/ui/button.network-gate";
import { Card } from "@/shared/patterns/display/card/card";
import { Button } from "@/shared/ui/button";
import { Actions, GRID, Quiet, SUBTITLE } from "../../specimens/cards/parts/parts";
import { texts } from "@/shared/lib/text-rules/texts";
import { UNKNOWN, dateText } from "../../specimens/model/text";
import table from "./archived-list.de.json";

const t = texts(table);

/**
 * The archive (US-BES-07): archived specimens with species, date and reason, each with "Restore". Without archived
 * specimens the section does not exist.
 */
export function ArchivedList(props: {
  entries: readonly ArchivedEntry[];
  onRestore: (e: { id: string; name: string }) => void;
  /** Opens the catch date correction (US-BES-11); archived specimens still count for the Pokédex date. */
  onCatchDate?: (e: { id: string; name: string; caughtAt: string | null }) => void;
}) {
  if (props.entries.length === 0) return null;
  return (
    <section aria-labelledby="archived-title" className="mt-6">
      <h2 id="archived-title" className={SUBTITLE}>
        {t("title")}
      </h2>
      <Quiet className="mb-3">{t("intro")}</Quiet>
      <ul className={GRID}>
        {props.entries.map((e) => (
          <li key={e.id}>
            <Card nested className="grid gap-1 break-words">
              <h3 className="text-base font-semibold">{e.name}</h3>
              <Quiet>{t("species", { value: e.speciesName ?? UNKNOWN })}</Quiet>
              <Quiet>{t("caught", { value: e.caughtAt ? dateText(e.caughtAt) : UNKNOWN })}</Quiet>
              <Quiet>{t("archivedOn", { date: dateText(e.archivedAt) })}</Quiet>
              {/* An archive without a reason (one tap, issue 1977) says so, also a reason of blanks only: the app invents none (P-08). */}
              <Quiet>
                {e.archivedReason.trim() === ""
                  ? t("reasonUnknown")
                  : t("reason", { reason: e.archivedReason })}
              </Quiet>
              <Actions>
                {props.onCatchDate && (
                  <Button
                    type="button"
                    variant="plain"
                    size="sm"
                    aria-label={t("catchDateLabel", { name: e.name })}
                    onClick={() => props.onCatchDate?.(e)}
                  >
                    {t("catchDate")}
                  </Button>
                )}
                <NetworkSlot visible={false}>
                  <Button
                    type="button"
                    variant="tinted"
                    size="sm"
                    needsNetwork
                    aria-label={t("restoreLabel", { name: e.name })}
                    onClick={() => props.onRestore(e)}
                  >
                    {t("restore")}
                  </Button>
                </NetworkSlot>
              </Actions>
            </Card>
          </li>
        ))}
      </ul>
    </section>
  );
}
