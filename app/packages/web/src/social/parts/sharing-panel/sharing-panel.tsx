import type { ReactNode } from "react";
import { SPECIMEN_STATUS_ARCHIVED, type SharingRow } from "@pflanzendex/core";
import { GroupedList } from "@/shared/lists/grouped-list/grouped-list";
import { texts } from "@/shared/lib/text-rules/texts";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { EmptySection } from "@/shared/patterns/elements/empty-state/empty-section/empty-section";
import { ADD_PLANT_ADDRESS } from "@/shared/patterns/navigation/navigation/navigation";
import table from "../../social.de.json";
import { BulkActions } from "./sharing-panel.bulk";
import { PlantRows, type Photos, type Specimen } from "./sharing-panel.row";

const tx = texts(table);

/**
 * What the row "Was Freunde sehen" shows as the current choice: how many specimens are shared, "0 von 2" included.
 * "Alles privat" names only the switch in "Einstellungen" (SG-COPY-03, F-0249).
 */
export function sharingChoice(
  specimens: readonly Specimen[],
  shared: readonly SharingRow[],
): string {
  const active = specimens.filter((s) => s.status !== SPECIMEN_STATUS_ARCHIVED);
  if (active.length === 0) return tx("sharing.choice.none");
  const ids = new Set(shared.map((r) => r.specimenId));
  const count = active.filter((s) => ids.has(s.id)).length;
  return tx("sharing.choice.count", { count, total: active.length });
}

/** The active specimens grouped by species, in the order of the list (the species stays no heading, SG-LIST-03). */
function ordered(specimens: readonly Specimen[]): Specimen[] {
  const out = new Map<string, Specimen[]>();
  for (const s of specimens) {
    if (s.status === SPECIMEN_STATUS_ARCHIVED) continue;
    out.set(s.speciesId, [...(out.get(s.speciesId) ?? []), s]);
  }
  return [...out.values()].flat();
}

/** Whether the panel shows a switch at all: it shows none to a keeper without an active plant (US-SOZ-04, P-09). */
export function hasSwitches(specimens: readonly Specimen[]): boolean {
  return ordered(specimens).length > 0;
}

/** "Pflanzen" with how many of them are shared, in the muted weight of a count ("34 von 48"). */
function SectionTitle(props: { shared: number; total: number }) {
  return (
    <>
      {tx("sharing.section.plants")}{" "}
      <span className="font-normal text-muted-foreground">
        {tx("sharing.section.count", { shared: props.shared, total: props.total })}
      </span>
    </>
  );
}

/**
 * The plants of the page "Was Freunde sehen" (US-SOZ-04, US-QS-20, US-QS-32, Q-147): the section "Pflanzen" with how many of
 * them are shared ("34 von 48"), the two bulk actions on top and one row per plant with its switch (off by default:
 * everything is private, P-05). The page scrolls as one view, so the rows are not paged. The full explanation of what a
 * friend can see and what never leaves the account (FR-SOZ-01), and that withdrawing works from the next retrieval on
 * (P-10), is the help page; here one line stays.
 */
export function SharingPanel(props: {
  specimens: readonly Specimen[];
  shared: readonly SharingRow[];
  busy: boolean;
  /** "Alles privat" is on: the rows are dimmed, the choices stay stored (F-0373). */
  paused?: boolean;
  /** The keeper's own photos and facts for the rows; without them every row shows the placeholder and no second line. */
  photos?: Photos | undefined;
  /** A line under the bulk actions: the result of "Alle zurückziehen" with its undo. */
  note?: ReactNode;
  onSet: (specimenId: string, share: boolean) => void;
  /** The photo choice of one shared plant (US-SOZ-14); the share stays as it is. */
  onSetPhotos: (specimenId: string, photos: boolean) => void;
  onSetAll: (share: boolean) => void;
}) {
  const shared = new Map(props.shared.map((r) => [r.specimenId, r.photos]));
  const rows = ordered(props.specimens);
  const sharedCount = rows.filter((r) => shared.has(r.id)).length;
  return (
    <Stack>
      <p className="text-muted-foreground">{tx("sharing.intro")}</p>
      {rows.length === 0 ? (
        <EmptySection
          text={tx("sharing.none")}
          action={{ label: tx("sharing.addPlant"), href: ADD_PLANT_ADDRESS }}
        />
      ) : (
        <>
          <BulkActions
            count={rows.length}
            shared={sharedCount}
            busy={props.busy}
            onSetAll={props.onSetAll}
          />
          {props.note}
          <GroupedList level={2} label={<SectionTitle shared={sharedCount} total={rows.length} />}>
            {rows.map((r) => (
              <PlantRows
                key={r.id}
                row={r}
                shared={shared.has(r.id)}
                photoShared={shared.get(r.id) === true}
                busy={props.busy}
                paused={props.paused === true}
                photos={props.photos}
                onSet={props.onSet}
                onSetPhotos={props.onSetPhotos}
              />
            ))}
          </GroupedList>
        </>
      )}
    </Stack>
  );
}
