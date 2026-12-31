import type { ReactNode } from "react";
import type {
  ArchivedEntry,
  Distribution,
  LightLocation,
  SpecimenCard,
  SpecimenSummary,
} from "@pflanzendex/core";
import type { PhotoAccess } from "@/shared/platform/browser/use-stored-photo";
import type { ApiError } from "@/shared/data";
import type { Held } from "@/shared/feedback/undo-row/use-undo";
import type { ArchiveResult, Refusals } from "../../specimens/hooks/use-archive";
import type { MarkUndo } from "../../markers/marker/use-mark-undo";

/** The calm hints of one plant (US-ONB-07): the only active plant, and a plant none is measured yet. */
export type PlantHintOccasion = "first_plant_saved" | "first_measurement";

/** The note of one occasion for its place in the layer: the note while it is the due one, else nothing. */
export type PlantNote = (occasion: PlantHintOccasion) => ReactNode;

/**
 * The calm hint of the plant layer (US-ONB-07), wired by the app: it asks the server once which of the `applicable`
 * occasions is due, and `children` places its note ("Messen", the tab "Verlauf"). It renders the content at once.
 */
export type PlantHint = (props: {
  applicable: readonly PlantHintOccasion[];
  children: (note: PlantNote) => ReactNode;
}) => ReactNode;

/**
 * The occasions that apply to the layer of the plants (US-ONB-07), from the summary over all plants (FR-BES-23): the only
 * active plant has `first_plant_saved`; a plant while none is measured has `first_measurement`. Archived plants count nowhere.
 */
export function plantHintOccasionsOf(
  summary: Pick<SpecimenSummary, "total" | "anyMeasured">,
): PlantHintOccasion[] {
  return [
    ...(summary.total === 1 ? (["first_plant_saved"] as const) : []),
    ...(summary.total > 0 && !summary.anyMeasured ? (["first_measurement"] as const) : []),
  ];
}

/**
 * How the measure form opens (US-QS-15, owner decision 2026-11-22, issue 2424): `photo` starts the photo picker of its optional photo field,
 * which "Foto" of the quick actions asks for. The form is the same one, so the keeper still enters a value and saves.
 */
export type MeasureStart = { photo?: boolean };

export type Handlers = {
  onMeasure?: ((e: SpecimenCard, start?: MeasureStart) => void) | undefined;
  /**
   * Archives the plant at once (issue 2436, issue 1977); resolves with the refusal of the write, `"already_running"` when the plant is
   * being archived already (the page does nothing), or `null` when it worked: the page of the plant then returns to the list,
   * which holds the undo in the plant's place (SG-FEED-03).
   */
  onArchive?: ((e: SpecimenCard) => Promise<ArchiveResult>) | undefined;
  onRepot?: ((e: SpecimenCard) => void) | undefined;
  onMark?: ((e: SpecimenCard) => void) | undefined;
  onCatchDate?: ((e: SpecimenCard) => void) | undefined;
  onLightZone?: ((e: SpecimenCard) => void) | undefined;
  /** "Rückgängig" in the title row of the page after a marker save (US-BES-03). */
  markUndo?: MarkUndo | undefined;
};

/**
 * What a slot may ask the plant page for: measure (the sheet "Messen" opens above the page), and the place where a message of
 * its own may stand. `resultHost` is the place directly below the quick actions of the page (issue 2536); a slot draws what its
 * button cannot say into it (a portal) instead of adding a line to the row, so no button moves (SG-FEED-05, issues 2462, 2536,
 * 2734, 3069). It takes no height while it is empty (SG-SHAPE-09). It is `null` until the quick actions have mounted it and for
 * every part outside them. `lastHost` is the place in "Überblick" beside the photo, under the last measurement, for "Zuletzt
 * gegossen" (issue 3110): it is `null` while that tab is not shown, and then the line is nowhere to see.
 */
export type SlotContext = {
  measure: () => void;
  resultHost?: HTMLElement | null;
  lastHost?: HTMLElement | null;
};
export type SlotRender = (card: SpecimenCard, context: SlotContext) => ReactNode;
/**
 * The shape of a part while its chunk loads; it gets the layer's loading label, which the layer owns (`slot.loading`), and
 * the plant's card, so the shape can follow the state of the plant (US-QS-23).
 */
export type SlotFallback = (label: string, card: SpecimenCard) => ReactNode;

/**
 * Parts of the plant layer that belong to other modules (US-QS-23): the app wires them, because `collection` does not
 * know `care` or `monitoring`. A slot that is not wired leaves its part out.
 */
export type PlantSlots = {
  /** The growth trend from the own history (`care`). */
  growth?: SlotRender | undefined;
  /**
   * "N cm gewachsen seit <Datum>" under the last measurement of the overview (`achievements`, US-ACH-05), from the card
   * itself; it takes no room while there is nothing to say.
   */
  growthSince?: SlotRender | undefined;
  /**
   * The shape of the growth trend while its chunk loads (`care`, US-QS-32): the frame of the loaded line, so the overview
   * keeps its height. Without it the layer draws its one-line shape.
   */
  growthFallback?: SlotFallback | undefined;
  /** The measurements and photos, paged (`care`). */
  history?: SlotRender | undefined;
  /**
   * The warnings of a variegated plant above the given part of its page (`care`, US-VAR-08). "Überblick" and "Verlauf" wait
   * for them, so no warning appears above what is already read (DS-54). Only a variegated plant asks for them.
   */
  warning?: ((card: SpecimenCard, content: ReactNode) => ReactNode) | undefined;
  /**
   * The page "Verlauf" of the plant (`?page=verlauf`, `care`, US-QS-32): the growth line, the curve and the readings. The
   * tab "Verlauf" and the growth line of "Überblick" open it; without the slot they open nothing.
   */
  course?: SlotRender | undefined;
  /**
   * The history of an archived plant on its page (`care`, US-QS-32, issue 1912): its measurements and photos, read-only, with
   * no action. An archived plant takes no new measurement, so the part offers none. Without the slot the page has no
   * section "Verlauf".
   */
  archivedHistory?: ((entry: ArchivedEntry) => ReactNode) | undefined;
  /** Open and done treatments and the care phase (`care`). */
  care?: SlotRender | undefined;
  /**
   * The shape of the care part while its chunk loads (`care`, US-QS-14, DS-52): the boxes of the part's own sections, so what
   * stands below them does not move. Without it the layer draws its general shape.
   */
  careFallback?: SlotFallback | undefined;
  /** The button "Gießen" (`monitoring`). */
  water?: SlotRender | undefined;
  /** The calm hint of the layer (US-ONB-07, `today-intro`): its note stands under "Messen" or first in "Verlauf". */
  hint?: PlantHint | undefined;
  /**
   * Starts the request of the calm hint before a layer opens (US-ONB-07, US-QS-23): the plants screen calls it with the
   * occasions that apply when it shows, so the layer finds the answer and its note is there on its first render. The app
   * wires it (`today-intro`).
   */
  hintPrefetch?: ((applicable: readonly PlantHintOccasion[]) => void) | undefined;
};

export type LayerProps = Handlers & {
  slots?: PlantSlots | undefined;
  /** The occasions of the calm hint that apply to the plants (US-ONB-07); see `plantHintOccasionsOf`. */
  hintOccasions?: readonly PlantHintOccasion[] | undefined;
  /** The own locations and the write that sets one (US-PHA-03, US-LIC); without them the layer offers no location change. */
  locations?: readonly LightLocation[] | undefined;
  /** Sets the location of a plant; resolves with the refusal of the write, or `null` when it was saved or waits offline (P-10). */
  onLocate?:
    | ((specimenId: string, locationId: string, success: string) => Promise<ApiError | null>)
    | undefined;
  cards: readonly SpecimenCard[];
  distribution: Distribution;
  archived: readonly ArchivedEntry[];
  photoAccess: PhotoAccess;
  /**
   * The plants that left the list by an archive and stay in their place for the undo window (SG-FEED-03, issue 1977); the
   * rows of the list show "„Name“ archiviert · Rückgängig" in their place.
   */
  held?: readonly Held<SpecimenCard>[] | undefined;
  /** Takes the archive back: the plant returns through the restore operation (P-03). */
  onUndoArchive?: ((card: SpecimenCard) => void) | undefined;
  /**
   * The archived plants that were restored and keep their place in the archive for the undo window (SG-FEED-03, US-QS-32):
   * the archive shows "„Name“ wiederhergestellt · Rückgängig" in their place.
   */
  restoredHeld?: readonly Held<ArchivedEntry>[] | undefined;
  /** Takes a restore back: the plant is archived again (P-03). */
  onUndoRestore?: ((e: ArchivedEntry) => void) | undefined;
  /** The refusal of the latest write on a plant, by its id: the row of the plant shows it as an alert, no toast (SG-FEED-01, P-10). */
  refusals?: Refusals | undefined;
  onManage: () => void;
  /**
   * Restores an archived plant from its page; `index` is the place of its row in the archive, where its undo row stands
   * (US-QS-32). Resolves with `true` once the plant is restored, `false` for a refusal (`refusals` holds it, P-10).
   */
  onRestore: (e: ArchivedEntry, index: number) => Promise<boolean>;
  onArchivedCatchDate: (e: { id: string; name: string; caughtAt: string | null }) => void;
  /**
   * Sets, changes or clears (`null`) the reason of an archived plant (US-BES-07, issue 1977): "Grund angeben" on its page. Resolves with
   * `true` when it was saved; a refusal shows as an alert on the page (`refusals`). Without it the page offers no control.
   */
  onArchiveReason?:
    ((e: { id: string; name: string }, reason: string | null) => Promise<boolean>) | undefined;
};
