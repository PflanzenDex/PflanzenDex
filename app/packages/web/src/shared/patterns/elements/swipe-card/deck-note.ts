import type { ReactNode } from "react";

/**
 * What a deck gets from the host of its calm gesture note (US-ENT-01, US-TAU-02, US-ONB-07): the note, which stands above the
 * card stack and draws nothing while none is due (fails open, P-10), and the call that tells the host a card was decided,
 * which counts as the dismissal of the note.
 */
export interface DeckNote {
  readonly note: ReactNode;
  readonly decided: () => void;
}

/**
 * The host of the gesture note of a deck, handed to the deck by the app (the modules do not know the onboarding flows). It
 * asks the server whether the note is due and gives `children` the result; a deck without a host has no note.
 */
export type DeckNoteHost = (children: (deck: DeckNote) => ReactNode) => ReactNode;

/** The deck without a host: no note, and a decided card is told to nobody. */
export const NO_NOTE: DeckNoteHost = (children) =>
  children({ note: null, decided: () => undefined });
