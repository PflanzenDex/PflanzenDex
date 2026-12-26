import { lazyPage } from "@/shared/platform/routing/lazy-page/lazy-page";

/** The note code is a chunk of its own (DS-08); it loads with the question for a note, not with the app. */
export const HintNote = lazyPage(() =>
  import("./hint-note/hint-note").then((m) => ({ default: m.HintNote })),
);

/** Asks for the note's code alongside its answer (US-ONB-07, issue 3275); a failed load is asked for again by the next call. */
export const requestNoteCode = () => HintNote.load().catch(() => undefined);
