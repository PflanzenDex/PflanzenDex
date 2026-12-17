import { useRef } from "react";
import type { ArchivedEntry } from "@pflanzendex/core";
import type { ApiError } from "@/shared/data";
import { refusalText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import { Menu } from "@/shared/patterns/display/panels/menu/menu";
import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { Button } from "@/shared/ui/button";
import { NetworkSlot } from "@/shared/ui/button.network-gate";
import { dateText } from "../../specimens/model/text";
import { ArchiveReasonSelect } from "../archive-reason-select/archive-reason-select";
import { reasonText } from "../archive-reason-select/archive-reason-text";
import { titleIsSpecies, titleOf } from "../archived-name";
import table from "./archived-plant.de.json";

const t = texts(table);

/**
 * The page of an archived plant (US-QS-32, F-0128, SG-NAV-04, owner answer Q-85): the row of the Archiv layer opens it at
 * `/collection/plant/<id>`. It is read-only except for what an archived plant can still do. The own name is its one heading
 * (Q-68), the chevron leads back to the archive (SG-NAV-05), and the facts follow in plain lines: the species, the archive
 * date, the reason and the catch date, each "unbekannt" while it is not known (P-08). The reason is set with "Grund angeben"
 * (US-BES-07, issue 1977), the rarer "Fangdatum ändern" (US-BES-11) is in the menu "Mehr", and "Pflanze wiederherstellen" is the
 * one tinted action (SG-BTN-01). A restore that worked leaves the page for the archive, where the row says
 * "wiederhergestellt · Rückgängig" in its place (SG-FEED-03); a refusal shows as an alert here and the page stays (P-10).
 */
export function ArchivedPlantPage(props: {
  entry: ArchivedEntry;
  onBack: () => void;
  /** The latest refusal of a write on this plant (the restore or the reason): an alert on the page, no toast (SG-FEED-01). */
  refusal?: ApiError | undefined;
  /** Restores the plant; resolves with `true` once it is restored, `false` for a refusal. */
  onRestore: () => Promise<boolean>;
  /** Opens the catch date correction (US-BES-11); without it the menu is not there. */
  onCatchDate?: (() => void) | undefined;
  /** Sets, changes or clears the reason (issue 1977); resolves with `true` when it was saved. Without it the page offers no control. */
  onReason?: ((reason: string | null) => Promise<boolean>) | undefined;
}) {
  const { entry, onBack, refusal, onCatchDate, onReason } = props;
  const running = useRef(false);
  const restore = async () => {
    // A second tap while the write runs sends no second write (P-03).
    if (running.current) return;
    running.current = true;
    try {
      if (await props.onRestore()) onBack();
    } finally {
      running.current = false;
    }
  };
  return (
    <FullView
      title={titleOf(entry)}
      back={{ label: t("back"), onBack }}
      {...(onCatchDate
        ? {
            actions: [
              <Menu
                key="more"
                label={t("menu")}
                items={[{ label: t("catchDate"), onSelect: onCatchDate }]}
              />,
            ] as const,
          }
        : {})}
    >
      <div className="flex min-w-0 flex-col gap-1 text-sm">
        {titleIsSpecies(entry) ? null : <p>{entry.speciesName ?? t("speciesUnknown")}</p>}
        <p>{t("archivedOn", { date: dateText(entry.archivedAt) })}</p>
        <p>{reasonText(entry.archivedReason)}</p>
        <p>
          {entry.caughtAt ? t("caughtOn", { date: dateText(entry.caughtAt) }) : t("caughtUnknown")}
        </p>
      </div>
      {onReason && <ArchiveReasonSelect value={entry.archivedReason} onChange={onReason} />}
      {refusal ? <Banner variant="error">{refusalText(refusal)}</Banner> : null}
      <NetworkSlot visible={false}>
        <Button
          type="button"
          variant="tinted"
          size="touch"
          needsNetwork
          onClick={() => void restore()}
        >
          {t("restore")}
        </Button>
      </NetworkSlot>
    </FullView>
  );
}
