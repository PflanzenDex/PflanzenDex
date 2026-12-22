import type { Ref } from "react";
import { Button } from "@/shared/ui/button";
import { cn } from "@/shared/lib/utils";
import { overCardSurface } from "@/shared/patterns/elements/swipe-card/over-card/over-card";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../../../swap.de.json";

const t = texts(table);

/**
 * The result of a Yes in one line: "Angefragt · Rückgängig" while the undo window is open (US-TAU-02, US-TAU-03, SG-FEED-03).
 * While a card is shown the line lies over the top of the card (`over`, `OverCard`), where the answered card stood: it
 * reserves no room, so the result moves nothing (SG-FEED-05, SG-SHAPE-09), and neither the stack nor the decision row covers
 * "Rückgängig". After the last card it stands in the flow under the end card and keeps the room of one 44 px line
 * (`reserve`), so the lists below do not move when the window ends. The line has no live region of its own: the shared
 * announcer says the result once (SG-FEED-02, SG-FEED-04). After a new request the focus goes to the badge "Angefragt"
 * (`badge`, `tabIndex={-1}`: a target of the script, no stop of the keyboard), so the keeper finds the result where the
 * request was made (SG-BASE-01, owner decision 2026-12-16). The button never takes the focus by itself, and it is the next
 * stop of the keyboard after the badge.
 */
export function ResultLine(props: {
  /** The window is open: the text and the button show. */
  open: boolean;
  onUndo: () => void;
  /** The ref of the badge "Angefragt", which takes the focus after a new request (SG-BASE-01). */
  badge?: Ref<HTMLSpanElement>;
  /** The line lies over a card: it takes the card surface while it is open, and no room while it is not. */
  over?: boolean;
  /** In the flow: `false` (the end of the deck before any Yes) leaves the room out; the default reserves it. */
  reserve?: boolean;
}) {
  if (!props.open && props.reserve === false) return null;
  const over = props.over === true;
  return (
    <div
      data-result-line=""
      className={cn(
        "flex w-full items-center justify-center text-sm",
        over && props.open && overCardSurface,
        !over && props.reserve !== false && "min-h-11",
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
