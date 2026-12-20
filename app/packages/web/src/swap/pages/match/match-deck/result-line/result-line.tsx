import type { Ref } from "react";
import { Button } from "@/shared/ui/button";
import { cn } from "@/shared/lib/utils";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../../../swap.de.json";

const t = texts(table);

/**
 * The result of a Yes in one line: "Angefragt · Rückgängig" while the undo window is open (US-TAU-02, US-TAU-03, SG-FEED-03).
 * It stands in the decision row, between the card and the buttons, so the pinned row of a tall window carries it and neither
 * the card stack nor the row covers "Rückgängig" (SG-FEED-05, SG-LIST-02). The room of one 44 px line is reserved from the
 * first card on (`reserve`), so the result moves nothing; the line is a flex row, so the 44 px button does not grow it. The
 * line has no live region of its own: the shared announcer says the result once (SG-FEED-02, SG-FEED-04). After a new request
 * the focus goes to the badge "Angefragt" (`badge`, `tabIndex={-1}`: a target of the script, no stop of the keyboard), so the
 * keeper finds the result where the request was made (SG-BASE-01, owner decision 2026-12-16). The button never takes the focus
 * by itself, and it is the next stop of the keyboard after the badge.
 */
export function ResultLine(props: {
  /** The window is open: the text and the button show. */
  open: boolean;
  onUndo: () => void;
  /** The ref of the badge "Angefragt", which takes the focus after a new request (SG-BASE-01). */
  badge?: Ref<HTMLSpanElement>;
  /** `false` (the end of the deck before any Yes) leaves the room out; the default reserves it. */
  reserve?: boolean;
}) {
  if (!props.open && props.reserve === false) return null;
  return (
    <div
      data-result-line=""
      className={cn(
        "flex w-full items-center justify-center text-sm",
        props.reserve !== false && "min-h-11",
      )}
    >
      {props.open && (
        <>
          <span ref={props.badge} tabIndex={-1} className="font-semibold">
            {t("match.result.requested")}
          </span>
          <span aria-hidden="true" className="whitespace-pre">
            {" · "}
          </span>
          <Button
            type="button"
            variant="plain"
            size="sm"
            needsNetwork
            className="px-2 font-semibold"
            onClick={props.onUndo}
          >
            {t("match.undo")}
          </Button>
        </>
      )}
    </div>
  );
}
