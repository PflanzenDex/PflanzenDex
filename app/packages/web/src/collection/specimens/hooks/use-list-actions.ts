import type { Say } from "@/shared/platform/announcer/use-say";
import type {
  CatchDateTarget,
  useCatchDate,
} from "../../markers/catch-date/catch-date-field/catch-date-field";
import type { useLightZone } from "../../markers/locate/light-zone-form/light-zone-form";
import type { MarkTarget, useMarker } from "../../markers/marker/use-marker";
import type { ArchivedEntry, SpecimenCard } from "@pflanzendex/core";
import type { FormKind } from "../../plants-screen/plant-layers/plant-forms/address/form-address";
import type { useArchive } from "./use-archive";
import type { Token } from "./use-collection";
import { useLocate } from "./use-locate";
import type { RepotTarget, useRepot } from "./use-repot";

export type ListActions = {
  archived: ReturnType<typeof useArchive>;
  potted: ReturnType<typeof useRepot>;
  marked: ReturnType<typeof useMarker>;
  caught: ReturnType<typeof useCatchDate>;
  zoned: ReturnType<typeof useLightZone>;
  /** Says the result of a write to the live region (US-QS-32). */
  say: Say;
  /** Opens the address of a form of a plant, so Back and a reload reach it (US-QS-15). */
  open: (kind: FormKind, plantId: string) => void;
};

/**
 * What the plants screen calls when a plant's layer asks for an action (US-BES-03, US-BES-04, US-BES-07, US-BES-11,
 * US-LIC-02, US-PHA-03): each opens its flow or writes through its operation (P-03); the archive writes at once. The
 * result of a write is said to the live region and shows in place, so the list keeps its place (DS-54, US-QS-32). The
 * archive leaves the row with its undo in the place of the plant (`cards` tells where that was, issue 1977), and a restore
 * from the archive leaves its row with its undo in the archive. A location that is refused is handed back to
 * the control that asked (`onLocate` resolves with the refusal, which the layer shows under the button, P-10).
 */
export function useListActions(
  api: string,
  token: Token,
  a: ListActions,
  cards: readonly SpecimenCard[] = [],
) {
  const { archived, potted, marked, caught, zoned, say, open } = a;
  const locate = useLocate(api, token, say);
  const openCatchDate = (e: CatchDateTarget) => {
    caught.setOpen(e);
    open("catch-date", e.id);
  };
  return {
    handlers: {
      onLocate: locate,
      // Archives at once: no form, no question (US-BES-07, issue 2436); the list holds the undo in the plant's place (issue 1977).
      onArchive: (e: SpecimenCard) =>
        archived.archive(
          e,
          Math.max(
            0,
            cards.findIndex((c) => c.id === e.id),
          ),
        ),
      onRepot: (e: RepotTarget) => {
        potted.setOpen(e);
        open("repot", e.id);
      },
      onMark: (e: MarkTarget) => {
        marked.setOpen(e);
        open("marker", e.id);
      },
      onCatchDate: openCatchDate,
      onLightZone: (e: SpecimenCard) => {
        zoned.setOpen(e);
        open("light-zone", e.id);
      },
      // Restores from the archive: the entry stays in its place in the archive with its undo (US-QS-32, SG-FEED-03).
      onRestore: (e: ArchivedEntry, index: number) => {
        void archived.restore(e, index);
      },
      onUndoRestore: (e: ArchivedEntry) => {
        void archived.undoRestore(e);
      },
      onArchivedCatchDate: openCatchDate,
      // "Grund angeben" in the archive (US-BES-07, issue 1977): the reason is set after the archive, at once.
      onArchiveReason: archived.setReason,
    },
  };
}
