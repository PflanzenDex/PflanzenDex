import { Suspense, useLayoutEffect, useState, type ComponentProps } from "react";
import type { HintNote as Note } from "../hint-note/hint-note";
import { HintNote } from "..";

type Props = Omit<ComponentProps<typeof Note>, "occasion"> & {
  occasion: string;
  /** The occasion the answer names, null while no answer is there or none is due. */
  due: ComponentProps<typeof Note>["occasion"] | null;
  /** The decisions of the view's places, held by the view, so a tab that comes back does not decide again. */
  drawn: Map<string, boolean>;
};

/**
 * The place of one note. It shows only if its answer and its code are there when the place is first drawn, otherwise from the
 * next time it is drawn: it never pops in and moves what the keeper already reads (US-ONB-07, SG-STATE-02, issue 3275). A card
 * of a deck decided all the same (`decided`) mounts the note, which then shows nothing and stores the dismissal.
 */
export function HintPlace({ occasion, due, drawn, ...note }: Props) {
  const [first] = useState(() => due === occasion && !!HintNote.loaded());
  const shows = drawn.get(occasion) ?? first;
  useLayoutEffect(() => void drawn.set(occasion, shows));
  if (due !== occasion || (!shows && !note.decided)) return null;
  return (
    <Suspense fallback={null}>
      <HintNote occasion={due} {...note} />
    </Suspense>
  );
}
