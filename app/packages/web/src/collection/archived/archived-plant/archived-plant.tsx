import { useId, useRef, useState, type ReactNode } from "react";
import type { ArchivedEntry } from "@pflanzendex/core";
import type { ApiError } from "@/shared/data";
import { refusalText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import { plantNameText } from "@/shared/species-name/species-name";
import { Menu } from "@/shared/patterns/display/panels/menu/menu";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import type { PageActions } from "@/shared/patterns/navigation/page-header/page-header";
import { Banner } from "@/shared/patterns/states/banner/banner";
import type { PhotoAccess } from "@/shared/platform/browser/use-stored-photo";
import { Button } from "@/shared/ui/button.with-write";
import { NetworkSlot } from "@/shared/ui/button.network-gate";
import { Photo } from "../../specimens/cards/photo/photo";
import { dateText } from "../../specimens/model/text";
import { ArchiveReasonSelect } from "../archive-reason-select/archive-reason-select";
import { reasonText } from "../archive-reason-select/archive-reason-text";
import { speciesOf, titleIsSpecies, titleOf } from "../archived-name";
import table from "./archived-plant.de.json";

const t = texts(table);

/**
 * The photo of the plant at the top, beside the facts in plain lines: the species, the archive date, the reason and the catch
 * date, each "unbekannt" while it is not known (P-08). The photo is the one its card showed (US-QS-32, issue 1912); a plant
 * without one says so. A tap opens it in the viewer of the app. Without an access (a view that shows no photos) there is none.
 */
function Facts(props: { entry: ArchivedEntry; access?: PhotoAccess | undefined }) {
  const { entry, access } = props;
  return (
    <ControlRow nowrap align="top">
      {access ? (
        <Photo
          card={{ id: entry.id, name: entry.name, photo: entry.photo ?? null }}
          access={access}
          compact
        />
      ) : null}
      <div className="min-w-0 flex-1 text-sm">
        <TextPair>
          {titleIsSpecies(entry) ? null : <p>{speciesOf(entry) ?? t("speciesUnknown")}</p>}
          <p>{t("archivedOn", { date: dateText(entry.archivedAt) })}</p>
          <p>{reasonText(entry.archivedReason)}</p>
          <p>
            {entry.caughtAt
              ? t("caughtOn", { date: dateText(entry.caughtAt) })
              : t("caughtUnknown")}
          </p>
        </TextPair>
      </div>
    </ControlRow>
  );
}

/** The history of the plant under its action: the section "Verlauf" with the part the app wires, read-only (US-QS-32, issue 1912). */
function History({ children }: { children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="min-w-0">
      <Stack dense>
        <h2 id={id} className="text-base font-semibold">
          {t("history")}
        </h2>
        {children}
      </Stack>
    </section>
  );
}

/** The items of the bar: the steps to the neighbours, if any, then "Mehr", if any. */
function barItems(steps: ReactNode, more: ReactNode): PageActions | undefined {
  if (steps && more) return [steps, more];
  if (steps) return [steps];
  return more ? [more] : undefined;
}

/** The restore of the page: one write for any number of taps (P-03), which the button shows; a success leaves the page. */
function useRestore(onRestore: () => Promise<boolean>, onBack: () => void) {
  const running = useRef(false);
  const [restoring, setRestoring] = useState(false);
  const restore = async () => {
    // A second tap while the write runs sends no second write, not even before the button shows it.
    if (running.current) return;
    running.current = true;
    setRestoring(true);
    try {
      if (await onRestore()) onBack();
    } finally {
      running.current = false;
      setRestoring(false);
    }
  };
  return { restoring, restore };
}

/**
 * The page of an archived plant (US-QS-32, F-0128, SG-NAV-04, owner answer Q-85): the row of the Archiv layer opens it at
 * `/collection/plant/<id>`. It is read-only except for what an archived plant can still do. The own name is its one heading
 * (Q-68), the chevron leads back to the archive (SG-NAV-05), and the facts follow in plain lines: the species, the archive
 * date, the reason and the catch date, each "unbekannt" while it is not known (P-08). The reason is set with "Grund angeben"
 * (US-BES-07, issue 1977), the rarer "Fangdatum ändern" (US-BES-11) is in the menu "Mehr", and "Pflanze wiederherstellen" is the
 * one tinted action (SG-BTN-01). The plant's photo stands at the top and its history under the action, read-only (issue 1912,
 * owner decision 2026-12-17). A restore that worked leaves the page for the archive, where the row says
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
  /** Where the photo of the plant is read from; without it the page shows none. */
  access?: PhotoAccess | undefined;
  /** The history of the plant, read-only (the section "Verlauf"); without it the page has no such section. */
  history?: ReactNode;
  /** The steps to the neighbour plants (US-QS-34), before "Mehr" in the bar. */
  steps?: ReactNode;
}) {
  const { entry, onBack, refusal, onCatchDate, onReason } = props;
  const actions = barItems(
    props.steps,
    onCatchDate ? (
      <Menu
        key="more"
        label={t("menu")}
        items={[{ label: t("catchDate"), onSelect: onCatchDate }]}
      />
    ) : null,
  );
  const { restoring, restore } = useRestore(props.onRestore, onBack);
  return (
    <FullView
      title={plantNameText(titleOf(entry), entry.speciesLatinName)}
      back={{ label: t("back"), onBack }}
      {...(actions ? { actions } : {})}
      metaLine={props.steps && !titleIsSpecies(entry) ? titleOf(entry) : undefined}
    >
      <Facts entry={entry} access={props.access} />
      {onReason && <ArchiveReasonSelect value={entry.archivedReason} onChange={onReason} />}
      {refusal ? <Banner variant="error">{refusalText(refusal)}</Banner> : null}
      <NetworkSlot visible={false}>
        <Button
          type="button"
          variant="tinted"
          size="touch"
          needsNetwork
          writing={restoring}
          onClick={() => void restore()}
        >
          {t("restore")}
        </Button>
      </NetworkSlot>
      {props.history ? <History>{props.history}</History> : null}
    </FullView>
  );
}
