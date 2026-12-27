import { useEffect, useRef, useState } from "react";
import { growthNoteText, growthSinceText, type GrowthMoments } from "@/achievements";
import { useAnnounce } from "@/shared/platform/announcer/context";
import type { Say } from "@/shared/platform/announcer/use-say";

/**
 * Says the result of each save once, with the growth note of that save (US-QS-08, issue 2323). The confirmation
 * ("Gesichert: …") and its growth note are one text, because the announcer has one polite region, and a second text
 * would replace the first. When the note of the save is known at the confirmation, the text with the note is said once.
 * When it is not, the confirmation is said alone, and the note is read once more (`readNote`): the text with the note follows
 * when it arrives, also when the sheet of the save has closed by then (issue 2838); a note that never comes leaves the
 * confirmation alone. A refused photo confirms nothing, so nothing is said. The note of a save is
 * read only from a current answer (`stale` is not set): the copy from before the save is never read (issue 1795). The
 * announcement is the only place that says the note: no card shows it over the form (SG-FEED-05, SG-FEED-02, issue 1877).
 * It returns what the line of the link "Verlauf ansehen" shows of the same answer: the plain growth of the save, "N cm gewachsen seit <Datum>" (`growthSince`,
 * US-QS-32, SG-FEED-01), under the same rule as the note (a save happened, the answer is the current one). It is `null`
 * for an unknown or no growth (P-08): then the line shows nothing extra, and the announcement still says the unknown.
 */
export function useSaveAnnouncement(props: {
  /** The save count of the view (`saves` of `useMeasureSend`): a new save starts a new announcement. */
  saves: number;
  /** The confirmed text of the current save (`confirmed` of `useMeasureSend`); `null` while it is pending or refused. */
  confirmed: string | null;
  moments: GrowthMoments | null;
  /** Says the confirmation to the shared live region (`useSay`, US-QS-32). */
  say: Say;
  /** Reads the note of the save without this view (`useReadGrowthNote`), for a note that is not there yet. */
  readNote: () => Promise<string | null>;
}): { growthSince: string | null } {
  const { saves, confirmed, moments, say, readNote } = props;
  const announce = useAnnounce()?.announce;
  // Without an announcer (stories, isolated tests) nothing is read: the result shows in place only (issue 2323, SG-FEED-01).
  const current = moments !== null && moments.stale !== true;
  // The read after a save may answer during a photo upload, and the view reads again after the photo is stored (its
  // refresh): that second read is in flight at the confirmation. An answer seen for this save stays the answer of it.
  const [latched, setLatched] = useState<number | null>(null);
  useEffect(() => {
    if (current) setLatched(saves);
  }, [current, saves]);
  const answered = current || latched === saves;
  const note =
    announce && answered && moments ? growthNoteText({ moments, justSaved: true }) : null;
  // Derived in the view, nothing stored: it shows from the first save of this view and leaves with the view (P-01).
  const growthSince = saves > 0 && answered ? growthSinceText(moments) : null;
  // The save whose text was said: one announcement per save.
  const told = useRef(0);
  useEffect(() => {
    if (confirmed === null || told.current === saves) return;
    told.current = saves;
    say(note ? `${confirmed} ${note}` : confirmed);
    if (answered || !announce) return;
    // The note is not there yet: the confirmation comes again, now with its note, once.
    void readNote().then((late) => {
      if (late) announce(`${confirmed} ${late}`);
    });
  }, [announce, answered, confirmed, note, readNote, say, saves]);
  return { growthSince };
}
