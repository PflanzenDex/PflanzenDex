import { pushedState } from "@/shared/patterns/navigation/pushed-page/pushed-page";

/** The history state a row of the archive gives the page it opens: the Archiv layer below it holds the undo of a restore in place. */
const OPENED_FROM_ARCHIVE = "openedFromArchive";
export const fromArchiveState = (): Record<string, unknown> =>
  pushedState({ [OPENED_FROM_ARCHIVE]: true });

/** Whether the page was opened from a row of the Archiv layer (`fromArchiveState`): one step back then shows that layer as it was. */
export const openedFromArchive = (state: unknown): boolean =>
  (state as Record<string, unknown> | null)?.[OPENED_FROM_ARCHIVE] === true;
