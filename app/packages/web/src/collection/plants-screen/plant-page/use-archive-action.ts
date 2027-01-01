import { useState } from "react";
import type { ApiError } from "@/shared/data";
import type { PlantPageProps } from "./plant-tabs/plant-tabs";
import { useLeaveArchived } from "./use-leave-archived";

/**
 * "Archivieren" of the menu: it archives at once and returns to the list, where the plant's place holds the undo (US-BES-07,
 * SG-FEED-03, issue 1977; `useLeaveArchived`). A refused archive stays on the page and says so as an alert (P-10, SG-FEED-02),
 * and `onRefused` runs. A second call while the write runs does nothing, so the page is left once.
 */
export function useArchiveAction(props: PlantPageProps, onRefused: () => void) {
  const { card, onArchive } = props;
  const [refusal, setRefusal] = useState<ApiError | null>(null);
  const leave = useLeaveArchived();
  const run = onArchive
    ? async () => {
        const result = await onArchive(card);
        if (result === "already_running") return;
        setRefusal(result);
        if (result === null) leave();
        else onRefused();
      }
    : undefined;
  return { refusal, run: run ? () => void run() : undefined };
}
