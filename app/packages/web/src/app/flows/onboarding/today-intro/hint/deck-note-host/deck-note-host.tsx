import { useCallback, useState, type ReactNode } from "react";
import type { DeckNote } from "@/shared/patterns/elements/swipe-card/deck-note";
import type { GestureOccasion } from "../hint-api";
import { ContextHint } from "../context-hint/context-hint";

type Token = () => Promise<string | undefined>;

/**
 * The host of the gesture note of one deck (US-ENT-01, US-TAU-02, US-ONB-07), the app's wiring for a deck that does not know
 * the onboarding flows. It is `ContextHint` with one occasion, the occasion of that deck: the request starts when the deck's
 * page shows, in step with the deck's own request, and the server decides whether the note is due (none in calm mode or
 * under style `many`, none after a dismissal or after 7 days). A failed request leaves the deck without a note (P-10). The
 * first card the deck decides counts as the dismissal: `decided` flips the note to dismissed, which stores it per account.
 */
export function DeckNoteHost(props: {
  api: string;
  token: Token;
  occasion: GestureOccasion;
  children: (deck: DeckNote) => ReactNode;
}) {
  const { api, token, occasion, children } = props;
  const [decided, setDecided] = useState(false);
  const onDecided = useCallback(() => setDecided(true), []);
  return (
    <ContextHint api={api} token={token} applicable={[occasion]}>
      {(note) => children({ note: note(occasion, { decided }), decided: onDecided })}
    </ContextHint>
  );
}
